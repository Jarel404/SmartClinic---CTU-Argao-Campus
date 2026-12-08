"""Delete buttons: rows are hidden, never erased, and only when it is safe."""

from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import add_patient, login
from tests.test_inventory import add_medicine


@pytest.fixture(params=["fakes", "sql"])
def db(request):
    # Same checks against the in-memory fakes and against the real SQL.
    if request.param == "sql":
        request.getfixturevalue("sql_db")
    return TestClient(app)


def test_secretary_removes_a_patient_who_has_not_been_seen(db):
    secretary, nurse = login(db, "secretary"), login(db, "nurse")
    visit_id = add_patient(db, secretary, name="Maria Santos", idNumber="CTU-2026-0001")
    assert db.delete(f"/api/clinic/visits/{visit_id}", headers=nurse).status_code == 403
    assert db.delete(f"/api/clinic/visits/{visit_id}", headers=secretary).status_code == 200
    assert db.get("/api/clinic/queue", headers=secretary).json()["patients"] == []
    assert db.delete(f"/api/clinic/visits/{visit_id}", headers=secretary).status_code == 404
    # The same person can be added again.
    assert add_patient(db, secretary, name="Maria Santos", idNumber="CTU-2026-0001")


def test_a_patient_already_with_the_nurse_cannot_be_removed(db):
    secretary = login(db, "secretary")
    visit_id = add_patient(db, secretary, name="Maria Santos", idNumber="CTU-2026-0001")
    db.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary)
    response = db.delete(f"/api/clinic/visits/{visit_id}", headers=secretary)
    assert response.status_code == 409
    assert len(db.get("/api/clinic/queue", headers=secretary).json()["patients"]) == 1


def test_admin_removes_a_medicine_and_its_name_can_be_used_again(sql_db):
    db = TestClient(app)
    admin, doctor = login(db, "admin"), login(db, "doctor")
    first = add_medicine(db, admin)
    assert db.delete(f"/api/medicines/{first}", headers=doctor).status_code == 403
    assert db.delete(f"/api/medicines/{first}", headers=admin).status_code == 200
    assert db.get("/api/medicines", headers=admin).json()["medicines"] == []
    assert db.delete(f"/api/medicines/{first}", headers=admin).status_code == 404
    assert db.post(f"/api/medicines/{first}/restock", json={"quantity": 5}, headers=admin).status_code == 404
    assert add_medicine(db, admin) != first


def _declined_request(db):
    patient, doctor = login(db, "user"), login(db, "doctor")
    today = date.today().isoformat()
    made = db.post("/api/me/document-requests", headers=patient,
                   json={"type": "excuse", "reason": "I had a fever and could not attend.", "absentFrom": today, "absentTo": today})
    assert made.status_code == 201, made.text
    return patient, doctor, made.json()["id"]


def test_patient_deletes_only_finished_requests_of_their_own(db):
    patient, doctor, request_id = _declined_request(db)
    assert db.delete(f"/api/me/document-requests/{request_id}", headers=patient).status_code == 409  # still pending
    db.post(f"/api/document-requests/{request_id}/decline", json={"message": "Please come in."}, headers=doctor)
    assert db.delete(f"/api/me/document-requests/{request_id}", headers=doctor).status_code == 403
    assert db.delete(f"/api/me/document-requests/{request_id}", headers=patient).status_code == 200
    assert db.get("/api/me/document-requests", headers=patient).json()["requests"] == []
    # The clinic still has it.
    assert len(db.get("/api/document-requests", headers=doctor).json()["requests"]) == 1


def test_staff_delete_hides_from_staff_only_never_a_pending_request(db):
    patient, doctor, declined_id = _declined_request(db)
    today = date.today().isoformat()
    second = db.post("/api/me/document-requests", headers=patient,
                     json={"type": "referral", "reason": "Cough for two weeks"}).json()["id"]
    assert db.delete(f"/api/document-requests/{declined_id}", headers=doctor).status_code == 409  # pending
    db.post(f"/api/document-requests/{declined_id}/decline", json={"message": "Please come in."}, headers=doctor)
    db.post(f"/api/document-requests/{second}/issue", json={"referredTo": "City Hospital"}, headers=doctor)
    assert db.delete(f"/api/document-requests/{declined_id}", headers=login(db, "nurse")).status_code == 200
    assert [r["id"] for r in db.get("/api/document-requests", headers=doctor).json()["requests"]] == [second]  # issued stays listed
    assert db.delete(f"/api/document-requests/{second}", headers=doctor).status_code == 200  # until staff clear it
    assert db.get("/api/document-requests", headers=doctor).json()["requests"] == []
    assert len(db.get("/api/me/document-requests", headers=patient).json()["requests"]) == 2
