"""The doctor is rarely on campus: the secretary posts the days, everyone can read them."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import login


def day(offset: int) -> str:
    return (date.today() + timedelta(days=offset + 1)).isoformat()


def body(offset=3, start="09:00", end="15:00", note="Physical examination day"):
    return {"date": day(offset), "startTime": start, "endTime": end, "note": note}


def test_anyone_can_read_without_logging_in():
    client = TestClient(app)
    assert client.get("/api/doctor-schedule").json()["schedules"] == []


def test_only_secretary_and_admin_can_change_it():
    client = TestClient(app)
    for role in ("user", "nurse", "doctor"):
        assert client.post("/api/doctor-schedule", json=body(), headers=login(client, role)).status_code == 403
    assert client.post("/api/doctor-schedule", json=body()).status_code == 401
    assert client.post("/api/doctor-schedule", json=body(), headers=login(client, "admin")).status_code == 201


def test_secretary_adds_edits_and_removes_a_day():
    client = TestClient(app)
    secretary = login(client, "secretary")
    created = client.post("/api/doctor-schedule", json=body(5), headers=secretary)
    assert created.status_code == 201, created.text
    client.post("/api/doctor-schedule", json=body(2, "8:30", "12:00"), headers=secretary)
    listed = client.get("/api/doctor-schedule").json()["schedules"]
    assert [x["date"] for x in listed] == [day(2), day(5)]          # soonest first
    assert listed[0]["startTime"] == "08:30"                          # normalised
    item_id = created.json()["id"]
    edited = client.put(f"/api/doctor-schedule/{item_id}", json=body(5, "10:00", "14:00", "Moved"), headers=secretary)
    assert edited.status_code == 200 and edited.json()["note"] == "Moved"
    assert client.delete(f"/api/doctor-schedule/{item_id}", headers=secretary).status_code == 200
    assert len(client.get("/api/doctor-schedule").json()["schedules"]) == 1
    assert client.delete(f"/api/doctor-schedule/{item_id}", headers=secretary).status_code == 404


def test_rejects_bad_input_and_a_second_entry_for_the_same_day():
    client = TestClient(app)
    secretary = login(client, "secretary")
    assert client.post("/api/doctor-schedule", json=body(), headers=secretary).status_code == 201
    assert client.post("/api/doctor-schedule", json=body(note="again"), headers=secretary).status_code == 409
    for bad in (body(5, "15:00", "09:00"), body(5, "9am", "15:00"), body(5, "09:00", "25:00"),
                {**body(5), "date": "2026-02-30"}, {**body(5), "date": "2020-01-01"}):
        assert client.post("/api/doctor-schedule", json=bad, headers=secretary).status_code == 400, bad


def test_doctor_is_told_when_the_secretary_schedules_them():
    client = TestClient(app)
    client.post("/api/doctor-schedule", json=body(), headers=login(client, "secretary"))
    doctor = client.get("/api/notifications", headers=login(client, "doctor")).json()
    assert doctor["unread"] == 1 and doctor["notifications"][0]["kind"] == "schedule"


def test_doctor_schedule_on_real_sql(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    created = client.post("/api/doctor-schedule", json=body(4), headers=secretary)
    assert created.status_code == 201, created.text
    assert client.get("/api/doctor-schedule").json()["schedules"][0]["endTime"] == "15:00"
    assert client.post("/api/doctor-schedule", json=body(4), headers=secretary).status_code in (409, 500)
