from fastapi.testclient import TestClient

from app.main import app
from app.services import auth_service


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
    assert response.json()["user"] == {
        "idNumber": "CTU-2026-0001",
        "fullName": "Demo Patient",
        "email": "patient@smartclinic.local",
        "phone": "09123456789",
        "role": "user",
    }
    assert response.json()["tokenType"] == "bearer"
    assert response.json()["expiresIn"] > 0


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


def test_authenticated_session_can_be_read_and_revoked():
    client = TestClient(app)
    login = client.post(
        "/api/login",
        json={
            "idNumber": "CTU-2026-0001",
            "password": "Patient123!",
            "role": "user",
        },
    )
    token = login.json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}

    unauthenticated = client.get("/api/me")
    authenticated = client.get("/api/me", headers=headers)
    logged_out = client.delete("/api/session", headers=headers)
    revoked = client.get("/api/me", headers=headers)

    assert unauthenticated.status_code == 401
    assert authenticated.status_code == 200
    assert authenticated.json()["idNumber"] == "CTU-2026-0001"
    assert logged_out.status_code == 200
    assert revoked.status_code == 401


def test_staff_endpoint_enforces_staff_role():
    client = TestClient(app)
    patient_login = client.post(
        "/api/login",
        json={
            "idNumber": "CTU-2026-0001",
            "password": "Patient123!",
            "role": "user",
        },
    )
    staff_login = client.post(
        "/api/login",
        json={
            "idNumber": "SC-NURSE-001",
            "password": "Staff123!",
            "role": "nurse",
        },
    )

    patient_response = client.get(
        "/api/staff/me",
        headers={"Authorization": f"Bearer {patient_login.json()['accessToken']}"},
    )
    staff_response = client.get(
        "/api/staff/me",
        headers={"Authorization": f"Bearer {staff_login.json()['accessToken']}"},
    )

    assert patient_response.status_code == 403
    assert staff_response.status_code == 200
    assert staff_response.json()["role"] == "nurse"


def test_expired_session_is_rejected(monkeypatch):
    now = [1_000.0]

    class TestClock:
        @staticmethod
        def time():
            return now[0]

    monkeypatch.setattr(auth_service, "time", TestClock)
    client = TestClient(app)
    login = client.post(
        "/api/login",
        json={
            "idNumber": "CTU-2026-0001",
            "password": "Patient123!",
            "role": "user",
        },
    )
    headers = {"Authorization": f"Bearer {login.json()['accessToken']}"}

    now[0] += auth_service.SESSION_TTL_SECONDS + 1
    response = client.get("/api/me", headers=headers)

    assert response.status_code == 401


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
    assert logged_in.json()["user"]["email"] == account["email"]
    assert duplicate.status_code == 409


def test_password_reset_uses_id_number(monkeypatch):
    monkeypatch.setattr(auth_service, "DEMO_OTP", "123456")
    from tests.test_staff import capture_mail
    capture_mail(monkeypatch)
    client = TestClient(app)
    account = {
        "idNumber": "CTU-RESET-001",
        "fullName": "Reset Patient",
        "email": "reset@example.com",
        "phone": "09115556666",
        "password": "OldPassword123!",
    }
    assert client.post("/api/register", json=account).status_code == 201

    forgot = client.post("/api/forgot-password", json={"idNumber": account["idNumber"]})
    assert forgot.status_code == 200
    assert forgot.json()["demoOtp"] == "123456"

    verify = client.post(
        "/api/verify-otp",
        json={"idNumber": account["idNumber"], "otp": "123456"},
    )
    assert verify.status_code == 200
    reset_token = verify.json()["resetToken"]

    reset = client.post(
        "/api/reset-password",
        json={
            "idNumber": account["idNumber"],
            "resetToken": reset_token,
            "password": "NewPassword123!",
        },
    )
    assert reset.status_code == 200

    old_login = client.post(
        "/api/login",
        json={
            "idNumber": account["idNumber"],
            "password": account["password"],
            "role": "user",
        },
    )
    new_login = client.post(
        "/api/login",
        json={
            "idNumber": account["idNumber"],
            "password": "NewPassword123!",
            "role": "user",
        },
    )
    assert old_login.status_code == 401
    assert new_login.status_code == 200


def test_password_reset_does_not_disclose_unknown_ids(monkeypatch):
    from tests.test_staff import capture_mail

    monkeypatch.setattr(auth_service, "DEMO_OTP", "")
    outbox = capture_mail(monkeypatch)
    client = TestClient(app)

    known = client.post("/api/forgot-password", json={"idNumber": "CTU-2026-0001"})
    unknown = client.post("/api/forgot-password", json={"idNumber": "CTU-UNKNOWN-9999"})

    assert known.status_code == 200 and unknown.status_code == 200
    assert known.json()["message"] == unknown.json()["message"]
    assert set(known.json()) == set(unknown.json())  # both show a masked address
    assert "@" in known.json()["sentTo"] and "demoOtp" not in known.json()
    assert len(outbox) == 1  # only the real account got an email


def test_password_reset_by_email_masks_it_and_limits_requests(monkeypatch):
    from tests.test_staff import capture_mail

    monkeypatch.setattr(auth_service, "DEMO_OTP", "")
    outbox = capture_mail(monkeypatch)
    now = [2_000_000.0]
    monkeypatch.setattr(auth_service, "time", type("Clock", (), {"time": staticmethod(lambda: now[0])}))
    client = TestClient(app)
    client.post("/api/register", json={
        "idNumber": "CTU-MAIL-001", "fullName": "Mail Patient", "email": "Mail.Patient@example.com",
        "phone": "09115550000", "password": "OldPassword123!",
    })

    first = client.post("/api/forgot-password", json={"idNumber": "mail.patient@example.com"})
    assert first.status_code == 200
    assert first.json()["sentTo"] == "m***@example.com"
    assert len(outbox) == 1 and outbox[0][0] == "mail.patient@example.com"
    code = outbox[0][2].split("code is ")[1][:6]

    # A second request within a minute is ignored, so the first code stays valid.
    client.post("/api/forgot-password", json={"idNumber": "mail.patient@example.com"})
    assert len(outbox) == 1

    wrong = client.post("/api/verify-otp", json={"idNumber": "mail.patient@example.com", "otp": "000000"})
    assert wrong.status_code == 400 and "4 attempt(s) left" in wrong.json()["message"]
    verify = client.post("/api/verify-otp", json={"idNumber": "mail.patient@example.com", "otp": code})
    token = verify.json()["resetToken"]
    done = client.post("/api/reset-password", json={
        "idNumber": "mail.patient@example.com", "resetToken": token, "password": "NewPassword123!",
    })
    assert done.status_code == 200
    login = client.post("/api/login", json={"idNumber": "CTU-MAIL-001", "password": "NewPassword123!", "role": "user"})
    assert login.status_code == 200

    # Only three codes per hour for one account.
    for _ in range(2):
        now[0] += 61
        assert client.post("/api/forgot-password", json={"idNumber": "CTU-MAIL-001"}).status_code == 200
    now[0] += 61
    blocked = client.post("/api/forgot-password", json={"idNumber": "CTU-MAIL-001"})
    assert blocked.status_code == 429 and "Too many code requests" in blocked.json()["message"]
    now[0] += 61 * 60
    assert client.post("/api/forgot-password", json={"idNumber": "CTU-MAIL-001"}).status_code == 200


def test_patient_profile_requires_login_and_can_be_updated():
    client = TestClient(app)
    assert client.get("/api/me/profile").status_code == 401

    login = client.post(
        "/api/login",
        json={
            "idNumber": "CTU-2026-0001",
            "password": "Patient123!",
            "role": "user",
        },
    )
    headers = {"Authorization": f"Bearer {login.json()['accessToken']}"}
    updated = client.patch(
        "/api/me/profile",
        headers=headers,
        json={
            "fullName": "Demo Patient Updated",
            "email": "patient.updated@smartclinic.local",
            "phone": "09999999999",
            "patientType": "Student",
            "sex": "Female",
            "birthdate": "2004-05-10",
            "homeAddress": "Argao, Cebu",
            "course": "BSIT",
            "yearLevel": "3rd Year",
            "section": "3B",
            "emergencyName": "Test Contact",
            "emergencyPhone": "09123450000",
            "bloodType": "O+",
            "priorityCategory": "PWD",
            "allergies": "Seafood",
        },
    )

    assert updated.status_code == 200
    profile = client.get("/api/me/profile", headers=headers).json()
    assert profile["fullName"] == "Demo Patient Updated"
    assert profile["email"] == "patient.updated@smartclinic.local"
    assert profile["course"] == "BSIT"
