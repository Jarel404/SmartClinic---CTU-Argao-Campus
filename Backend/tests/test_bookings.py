from datetime import timedelta

from fastapi.testclient import TestClient

from app.main import app
from app.repositories import booking_repository
from app.services.booking_service import _manila_now


def test_calendar_returns_all_dates_for_month():
    client = TestClient(app)

    response = client.get("/api/calendar", params={"month": "2026-11"})

    assert response.status_code == 200
    assert len(response.json()["days"]) == 30


def test_invalid_availability_date_returns_message():
    client = TestClient(app)

    response = client.get(
        "/api/availability", params={"date": "2026-02-30"}
    )

    assert response.status_code == 400
    assert response.json()["message"] == "Invalid date."


def test_booking_rejects_unknown_service(monkeypatch, tmp_path):
    client = TestClient(app)
    monkeypatch.setattr(booking_repository, "BOOKING_FILE", tmp_path / "bookings.json")

    response = client.post(
        "/api/bookings",
        json={
            "service": "emergency",
            "date": "2026-12-01",
            "time": "08:00",
            "name": "Test User",
            "phone": "123456789",
            "notes": "",
        },
    )

    assert response.status_code == 400
    assert response.json()["message"] == "This service can't be booked online."


def test_booking_is_saved_and_marks_the_slot_taken(monkeypatch, tmp_path):
    client = TestClient(app)
    booking_file = tmp_path / "bookings.json"
    monkeypatch.setattr(booking_repository, "BOOKING_FILE", booking_file)
    appointment_date = _manila_now().date() + timedelta(days=1)
    while appointment_date.weekday() == 6:
        appointment_date += timedelta(days=1)
    date_value = appointment_date.isoformat()

    response = client.post(
        "/api/bookings",
        json={
            "service": "consultation",
            "date": date_value,
            "time": "08:00",
            "name": "Test Patient",
            "phone": "+639123456789",
            "notes": "",
        },
    )

    assert response.status_code == 201
    assert response.json()["endTime"] == "08:30"
    assert booking_file.exists()

    availability = client.get("/api/availability", params={"date": date_value})
    first_slot = next(
        slot for slot in availability.json()["slots"] if slot["time"] == "08:00"
    )
    assert first_slot["status"] == "booked"

    duplicate = client.post(
        "/api/bookings",
        json={
            "service": "consultation",
            "date": date_value,
            "time": "08:00",
            "name": "Another Patient",
            "phone": "+639987654321",
            "notes": "",
        },
    )
    assert duplicate.status_code == 409
