from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app
from app.services import clinic_service

PASSWORDS = {"user": "Patient123!", "admin": "Staff123!", "secretary": "Staff123!",
             "nurse": "Staff123!", "doctor": "Staff123!"}
IDS = {"user": "CTU-2026-0001", "admin": "SC-ADMIN-001", "secretary": "SC-SECRETARY-001",
       "nurse": "SC-NURSE-001", "doctor": "SC-DOCTOR-001"}


def login(client, role):
    response = client.post("/api/login", json={"idNumber": IDS[role], "password": PASSWORDS[role], "role": role})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


def add_patient(client, secretary, **fields):
    body = {"name": "Maria Santos", "type": "Student", "idNumber": "CTU-2026-0001",
            "phone": "09171234567", "reason": "Headache", **fields}
    response = client.post("/api/clinic/visits", json=body, headers=secretary)
    assert response.status_code == 201, response.text
    return response.json()["visitId"]


def test_queue_is_shared_between_roles_and_secretary_sees_no_records():
    client = TestClient(app)
    secretary, nurse = login(client, "secretary"), login(client, "nurse")
    visit_id = add_patient(client, secretary)

    for headers in (secretary, nurse):
        queue = client.get("/api/clinic/queue", headers=headers).json()
        assert [p["name"] for p in queue["patients"]] == ["Maria Santos"]
        assert queue["patients"][0]["assigned"] == "Check-In"
        assert queue["patients"][0]["id"] == str(visit_id)
        assert queue["activity"][0]["text"] == "Maria Santos was added to the queue"

    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary)
    client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"bloodPressure": "120/80", "temperature": "36.6"}, headers=nurse)
    assert client.get("/api/clinic/queue", headers=secretary).json()["documents"] == []
    nurse_docs = client.get("/api/clinic/queue", headers=nurse).json()["documents"]
    assert nurse_docs[0]["type"] == "Initial checkup"
    assert nurse_docs[0]["vitals"] == {"bloodPressure": "120/80", "temperature": "36.6"}


def test_full_visit_follows_the_path_and_roles_are_enforced():
    client = TestClient(app)
    secretary, nurse, doctor = login(client, "secretary"), login(client, "nurse"), login(client, "doctor")
    visit_id = add_patient(client, secretary)
    stage = lambda headers, to: client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": to}, headers=headers)

    assert stage(nurse, "With Doctor").status_code == 409          # still at check-in
    assert stage(secretary, "With Nurse").status_code == 200
    assert stage(nurse, "With Doctor").status_code == 409          # vitals not recorded yet
    assert client.post(f"/api/clinic/visits/{visit_id}/vitals", json={}, headers=nurse).status_code == 400
    assert client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"temperature": "99"}, headers=nurse).status_code == 400
    assert client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"pulseRate": "72"}, headers=doctor).status_code == 403
    assert client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"pulseRate": "72", "notes": "Calm"}, headers=nurse).status_code == 201
    assert stage(nurse, "With Doctor").status_code == 200
    assert stage(doctor, "Done").status_code == 409                # consultation not written yet
    consult = {"diagnosis": "Tension headache", "medications": ["Paracetamol 500 mg", "  "], "followUp": "1 week"}
    assert client.post(f"/api/clinic/visits/{visit_id}/consultation", json=consult, headers=nurse).status_code == 403
    assert client.post(f"/api/clinic/visits/{visit_id}/consultation", json=consult, headers=doctor).status_code == 201
    assert client.post(f"/api/clinic/visits/{visit_id}/consultation", json=consult, headers=doctor).status_code == 409
    assert stage(doctor, "Done").status_code == 200

    docs = client.get("/api/clinic/queue", headers=doctor).json()["documents"]
    consultation = next(d for d in docs if d["type"] == "Consultation")
    assert consultation["medications"] == ["Paracetamol 500 mg"]
    assert client.get("/api/clinic/queue", headers=doctor).json()["patients"][0]["assigned"] == "Done"


def test_only_the_right_roles_can_use_the_queue():
    client = TestClient(app)
    secretary, nurse, patient = login(client, "secretary"), login(client, "nurse"), login(client, "user")
    body = {"name": "Walk In"}
    assert client.get("/api/clinic/queue").status_code == 401
    assert client.get("/api/clinic/queue", headers=patient).status_code == 403
    assert client.post("/api/clinic/visits", json=body, headers=nurse).status_code == 403
    assert client.post("/api/clinic/visits", json=body, headers=secretary).status_code == 201
    assert client.get("/api/me/visits").status_code == 401
    assert client.get("/api/me/visits", headers=nurse).status_code == 403


def test_same_patient_cannot_be_queued_twice_and_details_can_be_edited():
    client = TestClient(app)
    secretary = login(client, "secretary")
    visit_id = add_patient(client, secretary)
    duplicate = client.post("/api/clinic/visits", json={"name": "Maria Santos", "idNumber": "CTU-2026-0001"}, headers=secretary)
    assert duplicate.status_code == 409

    edited = client.patch(f"/api/clinic/visits/{visit_id}", json={"phone": "09999999999", "time": "09:30", "type": "Teacher"}, headers=secretary)
    assert edited.status_code == 200
    entry = client.get("/api/clinic/queue", headers=secretary).json()["patients"][0]
    assert (entry["phone"], entry["time"], entry["type"]) == ("09999999999", "9:30 AM", "Teacher")


def test_booking_check_in_links_patient_updates_booking_and_shows_results(monkeypatch):
    client = TestClient(app)
    secretary, nurse, doctor, patient = (login(client, r) for r in ("secretary", "nurse", "doctor", "user"))

    booking_day = date.today() + timedelta(days=7)
    while booking_day.weekday() >= 5:                                 # a weekday the clinic is open
        booking_day += timedelta(days=1)
    created = client.post("/api/bookings", json={
        "service": "consultation", "date": booking_day.isoformat(), "time": "09:00",
        "name": "Maria Santos", "phone": "09171234567", "notes": "Fever"})
    assert created.status_code == 201, created.text
    reference = created.json()["reference"]

    monkeypatch.setattr(clinic_service, "_today", lambda: (booking_day - timedelta(days=1)).isoformat())
    early = client.post("/api/clinic/check-in", json={"reference": reference}, headers=secretary)
    assert early.status_code == 409                                   # not the booking day yet

    monkeypatch.setattr(clinic_service, "_today", lambda: booking_day.isoformat())
    assert client.post("/api/clinic/check-in", json={"reference": "SC-NOPE0000"}, headers=secretary).status_code == 404
    done = client.post("/api/clinic/check-in", json={"reference": reference, "idNumber": "CTU-2026-0001", "type": "Student"}, headers=secretary)
    assert done.status_code == 201, done.text
    assert client.post("/api/clinic/check-in", json={"reference": reference}, headers=secretary).status_code == 409

    entry = client.get("/api/clinic/queue", headers=nurse).json()["patients"][0]
    assert entry["idNumber"] == "CTU-2026-0001"                       # the real ID, not the booking reference
    assert entry["type"] == "Student"
    assert entry["appointmentReference"] == reference
    assert entry["reason"] == "Consultation and Treatment: Fever"

    booking = client.get(f"/api/bookings/{reference}", headers=secretary).json()
    assert booking["status"] == "checked_in"
    assert client.delete(f"/api/bookings/{reference}", headers=secretary).status_code == 409
    assert client.patch(f"/api/bookings/{reference}", json={"notes": "x"}, headers=secretary).status_code == 409

    assert client.get("/api/me/visits", headers=patient).json()["visits"] == []   # not finished yet
    visit_id = entry["visitId"]
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary)
    client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"temperature": "38.4", "weight": "55"}, headers=nurse)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Doctor"}, headers=nurse)
    client.post(f"/api/clinic/visits/{visit_id}/consultation", json={"diagnosis": "Viral fever", "medications": ["Paracetamol"], "selfCare": "Rest"}, headers=doctor)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "Done"}, headers=doctor)

    visits = client.get("/api/me/visits", headers=patient).json()["visits"]
    assert len(visits) == 1
    result = visits[0]
    assert result["diagnosis"] == "Viral fever"
    assert result["provider"] == "Demo Doctor"
    assert result["service"] == "Consultation and Treatment"
    assert result["vitals"] == {"temperature": "38.4", "weight": "55.0"}
    assert result["medications"] == ["Paracetamol"] and result["selfCare"] == "Rest"

def test_check_in_without_typed_id_uses_the_id_saved_on_the_booking(monkeypatch):
    client = TestClient(app)
    secretary, nurse, doctor, patient = (login(client, r) for r in ("secretary", "nurse", "doctor", "user"))

    booking_day = date.today() + timedelta(days=7)
    while booking_day.weekday() >= 5:
        booking_day += timedelta(days=1)
    created = client.post("/api/bookings", headers=patient, json={
        "service": "consultation", "date": booking_day.isoformat(), "time": "09:00",
        "name": "Demo Patient", "phone": "09171234567", "notes": "Eye"})
    assert created.status_code == 201, created.text
    reference = created.json()["reference"]

    monkeypatch.setattr(clinic_service, "_today", lambda: booking_day.isoformat())
    # The secretary leaves the ID field empty.
    done = client.post("/api/clinic/check-in", json={"reference": reference}, headers=secretary)
    assert done.status_code == 201, done.text

    entry = client.get("/api/clinic/queue", headers=nurse).json()["patients"][0]
    assert entry["idNumber"] == "CTU-2026-0001"                       # taken from the booking

    visit_id = entry["visitId"]
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary)
    client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"temperature": "37"}, headers=nurse)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Doctor"}, headers=nurse)
    client.post(f"/api/clinic/visits/{visit_id}/consultation", json={"diagnosis": "Minor eye injury"}, headers=doctor)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "Done"}, headers=doctor)

    visits = client.get("/api/me/visits", headers=patient).json()["visits"]
    assert len(visits) == 1 and visits[0]["diagnosis"] == "Minor eye injury"


PHOTO = "data:image/png;base64,iVBORw0KGgo="
PROFILE_WITH_PHOTO = {
    "fullName": "Demo Patient", "email": "patient@smartclinic.local", "phone": "09123456789",
    "patientType": "Student", "photoUrl": PHOTO,
}


def test_queue_photos_belong_to_the_waiting_patients_and_are_staff_only():
    client = TestClient(app)
    secretary, nurse, patient = login(client, "secretary"), login(client, "nurse"), login(client, "user")
    assert client.patch("/api/me/profile", json=PROFILE_WITH_PHOTO, headers=patient).status_code == 200

    with_photo = add_patient(client, secretary, name="Demo Patient", idNumber="CTU-2026-0001")
    walk_in = client.post("/api/clinic/visits", json={"name": "Walk In Person"}, headers=secretary).json()["visitId"]
    entries = {p["visitId"]: p for p in client.get("/api/clinic/queue", headers=nurse).json()["patients"]}

    assert entries[with_photo]["hasPhoto"] is True and entries[with_photo]["photoVersion"]
    assert entries[walk_in]["hasPhoto"] is False                        # the app shows the default picture
    assert "photoUrl" not in entries[with_photo]                         # the queue itself carries no image data

    owner = entries[with_photo]["patientId"]
    assert client.get(f"/api/clinic/patients/{owner}/photo", headers=nurse).json() == {"photoUrl": PHOTO}
    assert client.get(f"/api/clinic/patients/{entries[walk_in]['patientId']}/photo", headers=nurse).status_code == 404
    assert client.get("/api/clinic/patients/9999/photo", headers=nurse).status_code == 404
    assert client.get(f"/api/clinic/patients/{owner}/photo").status_code == 401
    assert client.get(f"/api/clinic/patients/{owner}/photo", headers=patient).status_code == 403


def _with_nurse(client, secretary, nurse, **fields):
    visit_id = add_patient(client, secretary, **fields)
    assert client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary).status_code == 200
    return visit_id


def test_nurse_can_complete_a_visit_without_a_doctor():
    client = TestClient(app)
    secretary, nurse, doctor, patient = login(client, "secretary"), login(client, "nurse"), login(client, "doctor"), login(client, "user")
    visit_id = _with_nurse(client, secretary, nurse)
    url = f"/api/clinic/visits/{visit_id}/complete"
    body = {"outcome": "Advice given", "note": "Rest and fluids"}

    assert client.post(url, json=body, headers=nurse).status_code == 409                       # vitals first
    client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"bloodPressure": "120/80", "temperature": "36.6"}, headers=nurse)
    assert client.post(url, json=body, headers=secretary).status_code == 403                   # only the nurse
    assert client.post(url, json=body, headers=doctor).status_code == 403
    assert client.post(url, json={"outcome": "Advice given", "note": " "}, headers=nurse).status_code == 422
    assert client.post(url, json={"outcome": "Made up", "note": "xxx"}, headers=nurse).status_code == 422

    done = client.post(url, json=body, headers=nurse)
    assert done.status_code == 200, done.text
    entry = next(p for p in client.get("/api/clinic/queue", headers=nurse).json()["patients"] if p["visitId"] == visit_id)
    assert entry["assigned"] == "Done" and entry["outcome"] == "Advice given" and entry["outcomeNote"] == "Rest and fluids"
    assert client.post(url, json=body, headers=nurse).status_code == 409                       # cannot be completed twice
    assert any("completed by the nurse" in a["text"] for a in client.get("/api/clinic/queue", headers=nurse).json()["activity"])
    messages = [n["message"] for n in client.get("/api/notifications", headers=patient).json().get("notifications", [])]
    assert any("visit is complete" in m for m in messages)


def test_a_visit_not_with_the_nurse_cannot_be_completed_by_the_nurse():
    client = TestClient(app)
    secretary, nurse = login(client, "secretary"), login(client, "nurse")
    visit_id = add_patient(client, secretary)                                                  # still at check-in
    response = client.post(f"/api/clinic/visits/{visit_id}/complete", json={"outcome": "Treated by nurse", "note": "done"}, headers=nurse)
    assert response.status_code == 409
