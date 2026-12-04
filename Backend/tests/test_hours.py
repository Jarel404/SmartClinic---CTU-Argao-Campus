"""Step 4: clinic hours live in dbo.clinic_hours and the booking rules follow them."""

from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import login

WEEKDAY_EVENING = {"label": "Weekday evenings", "days": [1, 2, 3, 4, 5], "open": "18:00", "close": "21:00"}


def next_weekday(weekday: int) -> date:
    """The next date (at least 3 days away) that falls on weekday (0 = Sunday)."""
    day = datetime.now(timezone(timedelta(hours=8))).date() + timedelta(days=3)
    while (day.weekday() + 1) % 7 != weekday:
        day += timedelta(days=1)
    return day


def new_hours(**changes):
    morning = {"label": "Weekdays", "days": [1, 2, 3, 4, 5], "open": "08:00", "close": "17:00", **changes}
    return {"sessions": [morning, WEEKDAY_EVENING]}


def slot(client, day, time):
    slots = client.get(f"/api/availability?date={day.isoformat()}").json()["slots"]
    return next((s["status"] for s in slots if s["time"] == time), None)


def test_hours_are_public_and_grouped(sql_db):
    sessions = TestClient(app).get("/api/hours").json()["sessions"]
    assert [(s["label"], s["days"], s["open"], s["close"]) for s in sessions] == [
        ("Weekdays", [1, 2, 3, 4, 5], "08:00", "17:00"),
        ("Weekday evenings", [1, 2, 3, 4, 5], "18:00", "21:00"),
        ("Saturday morning", [6], "08:00", "12:00"),
        ("Saturday afternoon", [6], "13:00", "17:00"),
    ]


def test_admin_changes_hours_and_the_booking_page_follows(sql_db):
    client = TestClient(app)
    monday = next_weekday(1)
    assert slot(client, monday, "08:00") == "open"

    saved = client.put("/api/hours", json=new_hours(open="09:30", close="12:00"), headers=login(client, "admin"))
    assert saved.status_code == 200, saved.text
    assert client.get("/api/hours").json()["sessions"][0]["open"] == "09:30"

    assert slot(client, monday, "08:00") in (None, "closed")  # no longer offered
    assert slot(client, monday, "09:30") == "open"
    assert slot(client, monday, "12:00") in (None, "closed")
    assert "9:30 AM to 12:00 PM" in client.get(f"/api/availability?date={monday.isoformat()}").json()["hours"]

    closed = client.post("/api/bookings", json={
        "service": "consultation", "date": monday.isoformat(), "time": "08:00",
        "name": "Late Lola", "phone": "09171230000"})
    assert closed.status_code == 409
    opened = client.post("/api/bookings", json={
        "service": "consultation", "date": monday.isoformat(), "time": "09:30",
        "name": "Early Ella", "phone": "09171230001"})
    assert opened.status_code == 201


def test_a_day_with_no_session_is_closed_in_the_calendar(sql_db):
    client = TestClient(app)
    saturday = next_weekday(6)
    only_weekdays = {"sessions": [{"label": "Weekdays", "days": [1, 2, 3, 4, 5], "open": "08:00", "close": "17:00"}]}
    assert client.put("/api/hours", json=only_weekdays, headers=login(client, "secretary")).status_code == 200
    calendar = client.get(f"/api/calendar?month={saturday.strftime('%Y-%m')}").json()["days"]
    assert calendar[saturday.isoformat()]["state"] == "closed"


def test_only_admin_and_secretary_can_change_hours(sql_db):
    client = TestClient(app)
    for role in ("nurse", "doctor", "user"):
        assert client.put("/api/hours", json=new_hours(), headers=login(client, role)).status_code == 403
    assert client.put("/api/hours", json=new_hours()).status_code == 401


def test_bad_hours_are_rejected_and_nothing_is_lost(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")
    bad = [
        new_hours(open="17:00", close="08:00"),
        new_hours(open="25:00", close="26:00"),
        new_hours(days=[1, 1]),
        new_hours(days=[7]),
        {"sessions": [
            {"label": "A", "days": [1], "open": "08:00", "close": "12:00"},
            {"label": "B", "days": [1], "open": "11:00", "close": "14:00"},
        ]},
    ]
    for body in bad:
        assert client.put("/api/hours", json=body, headers=admin).status_code == 400, body
    assert client.put("/api/hours", json={"sessions": []}, headers=admin).status_code == 422
    # The failed saves changed nothing.
    assert len(client.get("/api/hours").json()["sessions"]) == 4
