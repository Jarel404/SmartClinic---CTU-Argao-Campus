"""Too many wrong passwords lock the ID number for a while."""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import auth_service


@pytest.fixture(params=["fakes", "sql"])
def client(request):
    if request.param == "sql":
        request.getfixturevalue("sql_db")
    return TestClient(app)


def attempt(client, password, id_number="CTU-2026-0001", role="user"):
    return client.post("/api/login", json={"idNumber": id_number, "password": password, "role": role})


def test_five_wrong_passwords_lock_the_account_even_for_the_right_one(client):
    for _ in range(4):
        assert attempt(client, "wrong-password").status_code == 401
    locked = attempt(client, "wrong-password")  # the fifth
    assert locked.status_code == 429
    assert "Try again in" in locked.json()["message"] and "Retry-After" in locked.headers
    assert attempt(client, "Patient123!").status_code == 429  # the right password is refused too


def test_lock_ends_and_a_good_login_clears_the_count(client, monkeypatch):
    for _ in range(4):
        attempt(client, "wrong-password")
    assert attempt(client, "Patient123!").status_code == 200  # success wipes the four mistakes
    for _ in range(4):
        assert attempt(client, "wrong-password").status_code == 401  # starts again from zero
    assert attempt(client, "wrong-password").status_code == 429
    real = auth_service.time.time
    monkeypatch.setattr(auth_service.time, "time", lambda: real() + 16 * 60)  # 16 minutes later
    assert attempt(client, "Patient123!").status_code == 200


def test_unknown_ids_are_throttled_too_and_other_accounts_are_not_affected(client):
    for _ in range(5):
        attempt(client, "x", id_number="NOT-A-REAL-ID")
    assert attempt(client, "x", id_number="NOT-A-REAL-ID").status_code == 429  # same answer as a real ID
    assert attempt(client, "Patient123!").status_code == 200
    assert attempt(client, "Staff123!", id_number="SC-NURSE-001", role="nurse").status_code == 200


def test_the_lock_ignores_letter_case_of_the_id(client):
    for _ in range(5):
        attempt(client, "wrong-password", id_number="ctu-2026-0001")
    assert attempt(client, "Patient123!", id_number="CTU-2026-0001").status_code == 429
