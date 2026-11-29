from fastapi.testclient import TestClient

from app.main import app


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
