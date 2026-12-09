"""A patient can see, reschedule and cancel only their own upcoming bookings."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.repositories import booking_repository
from app.services import booking_service
from app.services.booking_service import _manila_now


@pytest.fixture
def client():
    return TestClient(app)


def login(client, id_number, password, role):
    response = client.post("/api/login", json={"idNumber": id_number, "password": password, "role": role})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


def patient(client):
    return login(client, "CTU-2026-0001", "Patient123!", "user")


def weekday(days_ahead=1):
    day = _manila_now().date() + timedelta(days=days_ahead)
    while day.weekday() >= 5:  # Monday to Friday, inside the default hours
        day += timedelta(days=1)
    return day.isoformat()


def book(client, headers=None, day=None, time="09:00"):
    response = client.post("/api/bookings", headers=headers or {}, json={
        "service": "consultation", "date": day or weekday(), "time": time,
        "name": "Demo Patient", "phone": "09123456789", "notes": "",
    })
    assert response.status_code == 201, response.json()
    return response.json()


def test_patient_sees_only_own_upcoming_bookings(client):
    headers = patient(client)
    mine = book(client, headers)
    book(client, None, time="10:00")  # booked without signing in: not linked to the account
    listed = client.get("/api/me/bookings", headers=headers).json()["bookings"]
    assert [b["reference"] for b in listed] == [mine["reference"]]
    assert listed[0]["canChange"] is True


def test_patient_reschedules_own_booking(client):
    headers = patient(client)
    mine = book(client, headers)
    new_day = weekday(3)
    response = client.patch(f"/api/me/bookings/{mine['reference']}", headers=headers, json={"date": new_day, "time": "10:30"})
    assert response.status_code == 200
    assert (response.json()["date"], response.json()["time"]) == (new_day, "10:30")
    bell = client.get("/api/notifications", headers=headers).json()
    assert any("moved to" in n["message"] for n in bell["notifications"])


def test_reschedule_into_a_taken_slot_is_refused(client):
    headers = patient(client)
    mine = book(client, headers, time="09:00")
    book(client, None, day=mine["date"], time="11:00")
    response = client.patch(f"/api/me/bookings/{mine['reference']}", headers=headers, json={"time": "11:00"})
    assert response.status_code == 409


def test_service_cannot_be_changed_by_rescheduling(client):
    headers = patient(client)
    mine = book(client, headers)
    response = client.patch(f"/api/me/bookings/{mine['reference']}", headers=headers, json={"service": "referral"})
    assert response.status_code == 400


def test_patient_cancels_own_booking_and_the_slot_opens(client):
    headers = patient(client)
    mine = book(client, headers)
    response = client.delete(f"/api/me/bookings/{mine['reference']}", headers=headers)
    assert response.status_code == 200
    assert client.get("/api/me/bookings", headers=headers).json()["bookings"] == []
    slots = client.get("/api/availability", params={"date": mine["date"]}).json()["slots"]
    assert next(s for s in slots if s["time"] == mine["time"])["status"] == "open"


def test_someone_elses_booking_looks_missing(client):
    headers = patient(client)
    other = book(client, None)
    assert client.delete(f"/api/me/bookings/{other['reference']}", headers=headers).status_code == 404
    assert client.patch(f"/api/me/bookings/{other['reference']}", headers=headers, json={"time": "10:00"}).status_code == 404


def test_checked_in_or_started_booking_cannot_change(client, monkeypatch):
    headers = patient(client)
    mine = book(client, headers)
    real_get = booking_repository.get_booking
    monkeypatch.setattr(booking_repository, "get_booking", lambda ref: {**real_get(ref), "status": "checked_in"})
    assert client.delete(f"/api/me/bookings/{mine['reference']}", headers=headers).status_code == 409
    monkeypatch.setattr(booking_repository, "get_booking", real_get)
    later = _manila_now() + timedelta(days=30)
    monkeypatch.setattr(booking_service, "_manila_now", lambda: later)
    assert client.delete(f"/api/me/bookings/{mine['reference']}", headers=headers).status_code == 409


def test_staff_and_guests_cannot_use_patient_routes(client):
    staff = login(client, "SC-SECRETARY-001", "Staff123!", "secretary")
    assert client.get("/api/me/bookings", headers=staff).status_code == 403
    assert client.get("/api/me/bookings").status_code == 401
