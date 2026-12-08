"""Predictive wait-time estimate for the queue, learned from how long finished visits took."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import app
from app.repositories import clinic_repository
from app.services import clinic_service
from tests.test_clinic import add_patient, login


def _pairs(*minutes, ago_days=0):
    start = datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0) - timedelta(days=ago_days, minutes=1)
    return [(start, start + timedelta(minutes=m)) for m in minutes]


def test_uses_a_typical_time_until_enough_visits_are_finished(monkeypatch):
    monkeypatch.setattr(clinic_repository, "visit_durations", lambda first: _pairs(10, 12))
    assert clinic_service.visit_minutes() == {"minutes": 15, "basis": "typical", "samples": 2}


def test_learns_from_todays_visits_and_ignores_odd_ones(monkeypatch):
    # The 300-minute visit was left open all day, so it is ignored; the middle value is 20.
    monkeypatch.setattr(clinic_repository, "visit_durations", lambda first: _pairs(10, 20, 30, 300))
    result = clinic_service.visit_minutes()
    assert result["minutes"] == 20 and result["basis"] == "today" and result["samples"] == 3


def test_falls_back_to_recent_days_when_today_has_too_few(monkeypatch):
    monkeypatch.setattr(clinic_repository, "visit_durations", lambda first: _pairs(8, 12, 16, ago_days=3) + _pairs(40))
    result = clinic_service.visit_minutes()
    assert result["basis"] == "recent" and result["minutes"] == 14  # median of 8, 12, 16, 40


def test_staff_queue_shows_position_and_wait_for_people_at_check_in(monkeypatch):
    monkeypatch.setattr(clinic_repository, "visit_durations", lambda first: _pairs(20, 20, 20))
    client = TestClient(app)
    secretary = login(client, "secretary")
    for number in range(3):
        add_patient(client, secretary, name=f"Patient {number}", idNumber=f"CTU-2026-90{number}", phone=f"0917000000{number}")
    queue = client.get("/api/clinic/queue", headers=secretary).json()
    assert queue["wait"]["visitMinutes"] == 20 and queue["wait"]["basis"] == "today"
    waits = [(p["position"], p["waitMinutes"]) for p in queue["patients"]]
    servers = queue["wait"]["staffOnDuty"]
    assert [w[0] for w in waits] == [1, 2, 3] and waits[0][1] == 0
    assert waits[2][1] == int(5 * -(-(2 * 20 / servers) // 5))   # two people ahead, rounded up to 5 minutes


def test_a_patient_sees_their_own_place_and_nobody_elses(monkeypatch):
    monkeypatch.setattr(clinic_repository, "visit_durations", lambda first: _pairs(10, 10, 10))
    client = TestClient(app)
    patient = login(client, "user")
    assert client.get("/api/me/queue", headers=patient).json() == {"inQueue": False}
    secretary = login(client, "secretary")
    add_patient(client, secretary)
    mine = client.get("/api/me/queue", headers=patient).json()
    assert mine["inQueue"] is True and mine["stage"] == "Check-In" and mine["position"] == 1 and mine["waitMinutes"] == 0
    assert client.get("/api/me/queue", headers=secretary).status_code == 403
    assert client.get("/api/me/queue").status_code == 401


def test_estimate_on_real_sql(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    add_patient(client, secretary)
    queue = client.get("/api/clinic/queue", headers=secretary).json()
    assert queue["wait"]["basis"] == "typical" and queue["patients"][0]["position"] == 1
