import bcrypt
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.repositories import account_repository


@pytest.fixture(autouse=True)
def fake_account_database(monkeypatch):
    accounts = {}

    def key(value):
        return value.strip().casefold()

    def get_by_id(id_number):
        return accounts.get(key(id_number))

    def get_by_email(email):
        normalized = email.strip().lower()
        return next(
            (account for account in accounts.values() if account["email"] == normalized),
            None,
        )

    def create(id_number, full_name, email, phone, password_hash, role):
        normalized_email = email.strip().lower()
        if key(id_number) in accounts or get_by_email(normalized_email):
            raise HTTPException(
                status_code=409,
                detail="An account with that ID number or email already exists.",
            )
        account = {
            "id_number": id_number.strip(),
            "full_name": full_name.strip(),
            "email": normalized_email,
            "phone": phone.strip(),
            "password_hash": password_hash,
            "role": role,
        }
        accounts[key(id_number)] = account
        return account

    def update_password(id_number, password_hash):
        account = get_by_id(id_number)
        if not account:
            raise HTTPException(status_code=404, detail="Account not found.")
        account["password_hash"] = password_hash

    monkeypatch.setattr(account_repository, "get_account_by_id", get_by_id)
    monkeypatch.setattr(account_repository, "get_account_by_email", get_by_email)
    monkeypatch.setattr(account_repository, "create_account", create)
    monkeypatch.setattr(account_repository, "update_password_hash", update_password)

    create(
        "CTU-2026-0001",
        "Demo Patient",
        "patient@smartclinic.local",
        "09123456789",
        bcrypt.hashpw(b"Patient123!", bcrypt.gensalt(rounds=4)).decode("utf-8"),
        "user",
    )
    return accounts


def test_seeded_patient_can_log_in():
    response = TestClient(app).post(
        "/api/login",
        json={
            "idNumber": "CTU-2026-0001",
            "password": "Patient123!",
            "role": "user",
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "idNumber": "CTU-2026-0001",
        "fullName": "Demo Patient",
        "email": "patient@smartclinic.local",
        "phone": "09123456789",
        "role": "user",
    }


def test_login_rejects_bad_password_and_wrong_role():
    client = TestClient(app)
    invalid_password = client.post(
        "/api/login",
        json={
            "idNumber": "CTU-2026-0001",
            "password": "wrong-password",
            "role": "user",
        },
    )
    wrong_role = client.post(
        "/api/login",
        json={
            "idNumber": "CTU-2026-0001",
            "password": "Patient123!",
            "role": "admin",
        },
    )

    assert invalid_password.status_code == 401
    assert wrong_role.status_code == 403


def test_registered_account_can_log_in_and_duplicate_is_rejected():
    client = TestClient(app)
    account = {
        "idNumber": "CTU-REGISTER-001",
        "fullName": "Registered Patient",
        "email": "registered@example.com",
        "phone": "09112223333",
        "password": "Registration123!",
    }

    registered = client.post("/api/register", json=account)
    logged_in = client.post(
        "/api/login",
        json={
            "idNumber": account["idNumber"],
            "password": account["password"],
            "role": "user",
        },
    )
    duplicate = client.post("/api/register", json=account)

    assert registered.status_code == 201
    assert registered.json()["idNumber"] == account["idNumber"]
    assert logged_in.status_code == 200
    assert logged_in.json()["email"] == account["email"]
    assert duplicate.status_code == 409
