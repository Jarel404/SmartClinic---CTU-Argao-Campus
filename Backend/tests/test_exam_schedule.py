"""Physical examination schedule: staff post a date per course, everyone can read it."""

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import login

IT = {"examDate": "2026-06-30", "course": "BS-Information Technology 1", "note": "Kahimsug Center"}


def test_students_see_no_schedule_until_staff_post_one():
    client = TestClient(app)
    assert client.get("/api/exam-schedules").json() == {"schedules": []}


def test_secretary_posts_and_anyone_can_read_it():
    client = TestClient(app)
    secretary = login(client, "secretary")
    created = client.post("/api/exam-schedules", json=IT, headers=secretary)
    assert created.status_code == 201, created.text
    assert created.json()["course"] == "BS-Information Technology 1"
    client.post("/api/exam-schedules", json={"examDate": "2026-06-10", "course": "BEEd 1"}, headers=secretary)

    listed = client.get("/api/exam-schedules").json()["schedules"]  # no login needed
    assert [s["course"] for s in listed] == ["BEEd 1", "BS-Information Technology 1"]  # soonest first


def test_admin_can_edit_and_remove_but_other_staff_cannot():
    client = TestClient(app)
    secretary, admin = login(client, "secretary"), login(client, "admin")
    schedule_id = client.post("/api/exam-schedules", json=IT, headers=secretary).json()["id"]

    for role in ("nurse", "doctor"):
        headers = login(client, role)
        assert client.post("/api/exam-schedules", json=IT, headers=headers).status_code == 403
        assert client.delete(f"/api/exam-schedules/{schedule_id}", headers=headers).status_code == 403
    assert client.post("/api/exam-schedules", json=IT).status_code == 401

    moved = client.put(f"/api/exam-schedules/{schedule_id}", json={**IT, "examDate": "2026-07-01"}, headers=admin)
    assert moved.json()["examDate"] == "2026-07-01"
    assert client.delete(f"/api/exam-schedules/{schedule_id}", headers=admin).status_code == 200
    assert client.get("/api/exam-schedules").json()["schedules"] == []
    assert client.delete(f"/api/exam-schedules/{schedule_id}", headers=admin).status_code == 404


def test_bad_input_and_duplicates_are_refused():
    client = TestClient(app)
    secretary = login(client, "secretary")
    assert client.post("/api/exam-schedules", json={**IT, "examDate": "30/06/2026"}, headers=secretary).status_code == 400
    assert client.post("/api/exam-schedules", json={**IT, "examDate": "2026-02-31"}, headers=secretary).status_code == 400
    assert client.post("/api/exam-schedules", json={**IT, "course": "   "}, headers=secretary).status_code == 400
    assert client.post("/api/exam-schedules", json=IT, headers=secretary).status_code == 201
    assert client.post("/api/exam-schedules", json=IT, headers=secretary).status_code == 409


def test_physical_exam_cannot_be_booked_online():
    client = TestClient(app)
    response = client.post(
        "/api/bookings",
        json={"service": "physical", "date": "2030-01-07", "time": "09:00", "name": "Maria Santos", "phone": "09171234567"},
    )
    assert response.status_code == 400
    assert "not booked online" in response.json()["message"]
