from datetime import timedelta

from fastapi.testclient import TestClient

from app.main import app
from app.services.booking_service import _manila_now


def _login(client: TestClient, id_number: str, password: str, role: str) -> dict:
    response = client.post(
        "/api/login",
        json={"idNumber": id_number, "password": password, "role": role},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


def _staff_headers(client: TestClient) -> dict:
    return _login(client, "SC-SECRETARY-001", "Staff123!", "secretary")


def _future_weekday() -> str:
    appointment_date = _manila_now().date() + timedelta(days=1)
    while appointment_date.weekday() == 6:
        appointment_date += timedelta(days=1)
    return appointment_date.isoformat()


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


def test_booking_rejects_unknown_service():
    client = TestClient(app)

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


def test_booking_is_saved_and_marks_the_slot_taken():
    client = TestClient(app)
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


def test_bookings_can_be_filtered_and_read_by_reference():
    client = TestClient(app)
    date_value = _future_weekday()

    created = client.post(
        "/api/bookings",
        json={
            "service": "consultation",
            "date": date_value,
            "time": "08:00",
            "name": "Query Patient",
            "phone": "+639123456789",
            "notes": "",
        },
    )
    reference = created.json()["reference"]

    staff = _staff_headers(client)
    all_bookings = client.get("/api/bookings", headers=staff)
    filtered = client.get(
        "/api/bookings",
        params={"date": date_value, "service": "consultation"},
        headers=staff,
    )
    other_service = client.get(
        "/api/bookings", params={"service": "referral"}, headers=staff
    )
    found = client.get(f"/api/bookings/{reference}", headers=staff)
    missing = client.get("/api/bookings/UNKNOWN", headers=staff)
    invalid_date = client.get(
        "/api/bookings", params={"date": "2026-02-30"}, headers=staff
    )

    assert all_bookings.status_code == 200
    assert all_bookings.json()["count"] == 1
    assert filtered.json()["bookings"][0]["reference"] == reference
    assert other_service.json()["count"] == 0
    assert found.status_code == 200
    assert found.json()["phone"] == "+639123456789"
    assert missing.status_code == 404
    assert invalid_date.status_code == 400


def test_booking_can_be_rescheduled_and_cancelled():
    client = TestClient(app)
    date_value = _future_weekday()

    created = client.post(
        "/api/bookings",
        json={
            "service": "consultation",
            "date": date_value,
            "time": "08:00",
            "name": "Reschedule Patient",
            "phone": "+639123456789",
            "notes": "",
        },
    )
    reference = created.json()["reference"]

    staff = _staff_headers(client)
    updated = client.patch(
        f"/api/bookings/{reference}",
        json={"date": date_value, "time": "09:00", "notes": "Updated"},
        headers=staff,
    )
    assert updated.status_code == 200
    assert updated.json()["time"] == "09:00"
    assert updated.json()["endTime"] == "09:30"
    assert updated.json()["notes"] == "Updated"

    availability = client.get("/api/availability", params={"date": date_value})
    slots = {slot["time"]: slot["status"] for slot in availability.json()["slots"]}
    assert slots["08:00"] == "open"
    assert slots["09:00"] == "booked"

    cancelled = client.delete(f"/api/bookings/{reference}", headers=staff)
    assert cancelled.status_code == 200
    assert cancelled.json()["message"] == "Booking cancelled."
    assert (
        client.get(f"/api/bookings/{reference}", headers=staff).status_code == 404
    )

    availability = client.get("/api/availability", params={"date": date_value})
    slots = {slot["time"]: slot["status"] for slot in availability.json()["slots"]}
    assert slots["09:00"] == "open"


def test_services_route_lists_bookable_services():
    response = TestClient(app).get("/api/services")

    assert response.status_code == 200
    assert response.json()["slotMinutes"] == 30
    assert {item["id"] for item in response.json()["services"]} == {
        "consultation",
        "referral",
        "physical",
    }


def test_booking_management_routes_require_staff_login():
    client = TestClient(app)

    # No token at all.
    assert client.get("/api/bookings").status_code == 401
    assert client.get("/api/bookings/SC-12345678").status_code == 401
    assert client.patch("/api/bookings/SC-12345678", json={"notes": "x"}).status_code == 401
    assert client.delete("/api/bookings/SC-12345678").status_code == 401

    # A patient account is signed in but is not staff.
    patient = _login(client, "CTU-2026-0001", "Patient123!", "user")
    assert client.get("/api/bookings", headers=patient).status_code == 403
    assert client.delete("/api/bookings/SC-12345678", headers=patient).status_code == 403

    # Creating a booking and viewing the calendar stay public for visitors.
    assert client.get("/api/calendar", params={"month": "2026-12"}).status_code == 200
