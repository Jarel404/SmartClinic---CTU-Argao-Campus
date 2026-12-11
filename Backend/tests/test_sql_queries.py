"""The queue, vitals and consultation SQL, run for real (on SQLite) through the API."""

from datetime import date

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import add_patient, login


def test_whole_visit_runs_on_real_sql(sql_db):
    client = TestClient(app)
    secretary, nurse, doctor = login(client, "secretary"), login(client, "nurse"), login(client, "doctor")

    visit_id = add_patient(client, secretary)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary)
    vitals = client.post(
        f"/api/clinic/visits/{visit_id}/vitals",
        json={"bloodPressure": "120/80", "temperature": "36.6", "pulseRate": "72"},
        headers=nurse,
    )
    assert vitals.status_code == 201, vitals.text
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Doctor"}, headers=nurse)
    consult = client.post(
        f"/api/clinic/visits/{visit_id}/consultation",
        json={"diagnosis": "Tension headache", "medications": ["Paracetamol 500 mg"]},
        headers=doctor,
    )
    assert consult.status_code == 201, consult.text
    done = client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "Done"}, headers=doctor)
    assert done.status_code == 200, done.text

    queue = client.get("/api/clinic/queue", headers=nurse).json()
    assert queue["patients"][0]["assigned"] == "Done"
    assert {d["type"] for d in queue["documents"]} == {"Initial checkup", "Consultation"}

    patient = login(client, "user")
    mine = client.get("/api/me/visits", headers=patient).json()["visits"]
    assert mine[0]["diagnosis"] == "Tension headache"
    assert mine[0]["vitals"]["bloodPressure"] == "120/80"


PROFILE = {
    "fullName": "Demo Patient", "email": "patient@smartclinic.local", "phone": "09123456789",
    "patientType": "Student", "sex": "Female", "birthdate": "2004-05-10", "course": "BSIT",
    "bloodType": "O+", "allergies": "Seafood", "photoUrl": "",
}


def test_profile_is_saved_in_the_database(sql_db):
    client = TestClient(app)
    headers = login(client, "user")
    saved = client.patch("/api/me/profile", json={**PROFILE, "fullName": "Demo Patient Updated"}, headers=headers)
    assert saved.status_code == 200, saved.text
    profile = client.get("/api/me/profile", headers=headers).json()
    assert (profile["fullName"], profile["course"], profile["bloodType"], profile["birthdate"]) == (
        "Demo Patient Updated", "BSIT", "O+", "2004-05-10")
    assert sql_db.execute("SELECT full_name FROM accounts WHERE account_role = 'user'").fetchone()[0] == "Demo Patient Updated"
    assert sql_db.execute("SELECT COUNT(*) FROM patients").fetchone()[0] == 1


def test_profile_works_when_the_secretary_registered_the_patient_first(sql_db):
    """A walk-in with an ID number is checked in before the person edits their profile."""
    client = TestClient(app)
    secretary = login(client, "secretary")
    add_patient(client, secretary, name="Demo Patient", idNumber="CTU-2026-0001")
    sql_db.execute("UPDATE patients SET account_id = NULL")  # registered before the website account existed
    sql_db.commit()

    saved = client.patch("/api/me/profile", json=PROFILE, headers=login(client, "user"))
    assert saved.status_code == 200, saved.text
    assert sql_db.execute("SELECT COUNT(*) FROM patients").fetchone()[0] == 1


def test_exam_schedule_runs_on_real_sql(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    entry = {"examDate": "2026-06-30", "course": "BS-Information Technology 1", "note": "Kahimsug Center"}
    created = client.post("/api/exam-schedules", json=entry, headers=secretary)
    assert created.status_code == 201, created.text
    assert client.post("/api/exam-schedules", json=entry, headers=secretary).status_code == 409
    listed = client.get("/api/exam-schedules").json()["schedules"]
    assert listed == [{"id": created.json()["id"], **entry}]
    moved = client.put(f"/api/exam-schedules/{listed[0]['id']}", json={**entry, "examDate": "2026-07-02"}, headers=secretary)
    assert moved.json()["examDate"] == "2026-07-02"
    assert client.delete(f"/api/exam-schedules/{listed[0]['id']}", headers=secretary).status_code == 200
    assert client.get("/api/exam-schedules").json() == {"schedules": []}


def test_document_requests_run_on_real_sql(sql_db):
    client = TestClient(app)
    patient, nurse, doctor = login(client, "user"), login(client, "nurse"), login(client, "doctor")
    today = date.today().isoformat()
    excuse = {"type": "excuse", "reason": "I had a fever and could not attend class.", "absentFrom": today, "absentTo": today}
    first = client.post("/api/me/document-requests", json=excuse, headers=patient)
    assert first.status_code == 201, first.text
    assert client.post("/api/me/document-requests", json=excuse, headers=patient).status_code == 409
    referral = client.post("/api/me/document-requests", json={"type": "referral", "reason": "Cough for two weeks"}, headers=patient)
    assert referral.status_code == 201, referral.text

    assert [r["type"] for r in client.get("/api/document-requests", headers=nurse).json()["requests"]] == ["excuse"]
    queue = client.get("/api/document-requests", headers=doctor).json()["requests"]
    assert len(queue) == 2 and all(r["hasVisit"] is False for r in queue)

    issued = client.post(f"/api/document-requests/{first.json()['id']}/issue", json={"remarks": "Rest"}, headers=nurse)
    assert issued.status_code == 200, issued.text
    assert issued.json()["issueFrom"] == today and issued.json()["handledBy"] == "Demo Nurse"
    assert client.post(f"/api/document-requests/{first.json()['id']}/decline", json={"message": "late"}, headers=doctor).status_code == 409
    declined = client.post(f"/api/document-requests/{referral.json()['id']}/decline", json={"message": "Please come in first."}, headers=doctor)
    assert declined.json()["status"] == "declined"

    secretary = login(client, "secretary")
    printable = client.get("/api/document-requests/issued", headers=secretary).json()["requests"]
    assert [r["reference"] for r in printable] == [issued.json()["reference"]] and "reason" not in printable[0]
    mine = client.get("/api/me/document-requests", headers=patient).json()["requests"]
    assert sorted(r["status"] for r in mine) == ["declined", "issued"]


def test_pdf_attachment_round_trips_through_real_sql(sql_db):
    import base64
    client = TestClient(app)
    patient, nurse = login(client, "user"), login(client, "nurse")
    today = date.today().isoformat()
    body = {"type": "excuse", "reason": "I had a fever and could not attend class.", "absentFrom": today, "absentTo": today}
    request_id = client.post("/api/me/document-requests", json=body, headers=patient).json()["id"]
    pdf = b"%PDF-1.4\n" + bytes(range(256)) * 40 + b"\n%%EOF\n"          # binary content, over 8000 bytes
    issued = client.post(f"/api/document-requests/{request_id}/issue",
                         json={"attachment": {"name": "slip.pdf", "data": base64.b64encode(pdf).decode()}}, headers=nurse)
    assert issued.status_code == 200, issued.text
    assert issued.json()["hasFile"] is True and issued.json()["fileSize"] == len(pdf)
    got = client.get(f"/api/me/document-requests/{request_id}/file", headers=patient)
    assert got.status_code == 200 and got.content == pdf


def test_queue_photo_flag_and_photo_route_run_on_real_sql(sql_db):
    client = TestClient(app)
    secretary, nurse, patient = login(client, "secretary"), login(client, "nurse"), login(client, "user")
    photo = "data:image/png;base64,iVBORw0KGgo="
    saved = client.patch("/api/me/profile", json={**PROFILE, "photoUrl": photo}, headers=patient)
    assert saved.status_code == 200, saved.text

    add_patient(client, secretary, name="Demo Patient", idNumber="CTU-2026-0001")
    client.post("/api/clinic/visits", json={"name": "Walk In Person"}, headers=secretary)
    entries = {p["name"]: p for p in client.get("/api/clinic/queue", headers=nurse).json()["patients"]}

    assert entries["Demo Patient"]["hasPhoto"] is True and entries["Demo Patient"]["photoVersion"]
    assert entries["Walk In Person"]["hasPhoto"] is False
    got = client.get(f"/api/clinic/patients/{entries['Demo Patient']['patientId']}/photo", headers=nurse)
    assert got.status_code == 200 and got.json() == {"photoUrl": photo}
    assert client.get(f"/api/clinic/patients/{entries['Walk In Person']['patientId']}/photo", headers=nurse).status_code == 404


def test_photo_by_id_number_for_document_requests_and_clearances(sql_db):
    """Staff lists show the patient's photo, found by ID number, but only for people with a request or clearance."""
    client = TestClient(app)
    nurse, secretary, patient = login(client, "nurse"), login(client, "secretary"), login(client, "user")
    admin = login(client, "admin")
    url = "/api/clinic/people/CTU-2026-0001/photo"
    photo = "data:image/png;base64,iVBORw0KGgo="
    assert client.patch("/api/me/profile", json={**PROFILE, "photoUrl": photo}, headers=patient).status_code == 200

    # No request, clearance or visit yet: the photo stays private.
    assert client.get(url, headers=nurse).status_code == 404

    today = date.today().isoformat()
    body = {"type": "excuse", "reason": "I had a fever and could not attend.", "absentFrom": today, "absentTo": today}
    assert client.post("/api/me/document-requests", json=body, headers=patient).status_code == 201
    got = client.get(url, headers=nurse)
    assert got.status_code == 200 and got.json() == {"photoUrl": photo}
    assert client.get(url.replace("CTU-2026-0001", "ctu-2026-0001"), headers=secretary).status_code == 200  # any letter case
    assert client.get(url, headers=admin).status_code == 403   # admin sees no patient data
    assert client.get(url).status_code == 401
    assert client.get("/api/clinic/people/CTU-NOBODY/photo", headers=nurse).status_code == 404

    # A person with a request but no photo gets a 404 (the page then shows the default avatar).
    client.patch("/api/me/profile", json={**PROFILE, "photoUrl": ""}, headers=patient)
    assert client.get(url, headers=nurse).status_code == 404


def test_text_columns_come_back_as_text_and_login_works(sql_db):
    """On PostgreSQL the CITEXT columns once came back as raw bytes, which broke every login."""
    import bcrypt

    from app.repositories import account_repository

    account = account_repository.get_account_by_id("ctu-2026-0001")  # any letter case finds the account
    assert isinstance(account["password_hash"], str) and isinstance(account["full_name"], str)
    assert bcrypt.checkpw(b"Patient123!", account["password_hash"].encode())


def test_queue_avatar_falls_back_to_the_profile_photo_of_the_same_account(sql_db):
    """A visit on a patient row without a photo still shows the photo saved on the same account's profile row."""
    from contextlib import closing
    from app.repositories.clinic_repository import get_connection

    client = TestClient(app)
    nurse, patient = login(client, "nurse"), login(client, "user")
    photo = "data:image/png;base64,iVBORw0KGgo="
    assert client.patch("/api/me/profile", json={**PROFILE, "photoUrl": photo}, headers=patient).status_code == 200

    with closing(get_connection()) as connection, connection:
        cursor = connection.cursor()
        cursor.execute(
            "INSERT INTO dbo.patients (id_number, account_id, full_name, patient_type) "
            "SELECT NULL, account_id, 'Bare Row', 'Student' FROM dbo.accounts WHERE LOWER(id_number) = LOWER('CTU-2026-0001')"
        )
        cursor.execute("SELECT patient_id FROM dbo.patients WHERE full_name = 'Bare Row'")
        bare_id = cursor.fetchone()[0]
    from app.repositories import clinic_repository as repo
    repo.create_visit(bare_id, date.today().isoformat(), None, "Checkup", "Check-In", None)

    entry = next(p for p in client.get("/api/clinic/queue", headers=nurse).json()["patients"] if p["patientId"] == bare_id)
    assert entry["hasPhoto"] is True
    got = client.get(f"/api/clinic/patients/{bare_id}/photo", headers=nurse)
    assert got.status_code == 200 and got.json() == {"photoUrl": photo}


def test_nurse_completes_a_visit_on_real_sql(sql_db):
    client = TestClient(app)
    secretary, nurse = login(client, "secretary"), login(client, "nurse")
    visit_id = add_patient(client, secretary)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary)
    client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"temperature": "36.6"}, headers=nurse)

    body = {"outcome": "Medicine given", "note": "Paracetamol for fever"}
    assert client.post(f"/api/clinic/visits/{visit_id}/complete", json=body, headers=nurse).status_code == 200
    entry = next(p for p in client.get("/api/clinic/queue", headers=nurse).json()["patients"] if p["visitId"] == visit_id)
    assert (entry["assigned"], entry["outcome"], entry["outcomeNote"]) == ("Done", "Medicine given", "Paracetamol for fever")
    assert client.post(f"/api/clinic/visits/{visit_id}/complete", json=body, headers=nurse).status_code == 409
