from datetime import timedelta

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.services import booking_service
from app.services.booking_service import _manila_now


@pytest.fixture(autouse=True)
def fake_booking_database(monkeypatch):
    bookings = []

    def list_bookings():
        return list(bookings)

    def create_booking(booking):
        if any(
            existing["date"] == booking["date"]
            and existing["time"] == booking["time"]
            for existing in bookings
        ):
            raise HTTPException(
                status_code=409,
                detail="Sorry, that time was just booked. Choose another.",
            )
        bookings.append(booking)

    monkeypatch.setattr(booking_service.booking_repository, "list_bookings", list_bookings)
    monkeypatch.setattr(booking_service.booking_repository, "create_booking", create_booking)
    return bookings


def test_calendar_returns_all_dates_for_month():
    response = TestClient(app).get("/api/calendar", params={"month": "2026-11"})

    assert response.status_code == 200
    assert len(response.json()["days"]) == 30


def test_invalid_availability_date_returns_message():
    response = TestClient(app).get(
        "/api/availability", params={"date": "2026-02-30"}
    )

    assert response.status_code == 400
    assert response.json()["message"] == "Invalid date."


def test_booking_rejects_unknown_service():
    response = TestClient(app).post(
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


def test_booking_is_saved_and_marks_the_slot_taken(fake_booking_database):
    appointment_date = _manila_now().date() + timedelta(days=1)
    while appointment_date.weekday() == 6:
        appointment_date += timedelta(days=1)
    date_value = appointment_date.isoformat()

    response = TestClient(app).post(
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
    assert fake_booking_database[0]["reference"] == response.json()["reference"]

    availability = TestClient(app).get(
        "/api/availability", params={"date": date_value}
    )
    first_slot = next(
        slot for slot in availability.json()["slots"] if slot["time"] == "08:00"
    )
    assert first_slot["status"] == "booked"

    duplicate = TestClient(app).post(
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


def test_booking_rejects_invalid_time():
    response = TestClient(app).post(
        "/api/bookings",
        json={
            "service": "consultation",
            "date": "2026-12-01",
            "time": "not-a-time",
            "name": "Test Patient",
            "phone": "09123456789",
            "notes": "",
        },
    )

    assert response.status_code == 400
    assert response.json()["message"] == "Invalid time."
