"""Step 2 and 3: real staff accounts, duty status, deactivation and database sessions."""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import auth_service
from tests.test_clinic import IDS, PASSWORDS, login

NEW_NURSE = {
    "idNumber": "SC-NURSE-002", "fullName": "Nora Reyes", "email": "nora@smartclinic.local",
    "phone": "09170000002", "password": "Temp12345!", "role": "nurse",
}


def staff_list(client, admin):
    return client.get("/api/admin/staff", headers=admin).json()["staff"]


def test_admin_creates_a_real_login(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")

    created = client.post("/api/admin/staff", json=NEW_NURSE, headers=admin)
    assert created.status_code == 201, created.text
    assert created.json()["role"] == "nurse"
    assert "password" not in str(created.json()).lower()

    signed_in = client.post(
        "/api/login", json={"idNumber": "SC-NURSE-002", "password": "Temp12345!", "role": "nurse"}
    )
    assert signed_in.status_code == 200
    assert signed_in.json()["user"]["fullName"] == "Nora Reyes"

    # Same ID number or email twice is refused.
    again = client.post("/api/admin/staff", json=NEW_NURSE, headers=admin)
    assert again.status_code == 409


def test_only_admin_can_manage_staff(sql_db):
    client = TestClient(app)
    for role in ("secretary", "nurse", "doctor", "user"):
        headers = login(client, role)
        assert client.get("/api/admin/staff", headers=headers).status_code == 403
        assert client.post("/api/admin/staff", json=NEW_NURSE, headers=headers).status_code == 403
    assert client.get("/api/admin/staff").status_code == 401


def test_staff_list_comes_from_the_database_and_rejects_bad_input(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")
    names = {m["name"] for m in staff_list(client, admin)}
    assert names == {"Demo Secretary", "Demo Nurse", "Demo Doctor"}  # admin and patient are not staff rows

    assert client.post("/api/admin/staff", json={**NEW_NURSE, "role": "admin"}, headers=admin).status_code == 422
    assert client.post("/api/admin/staff", json={**NEW_NURSE, "email": "nope"}, headers=admin).status_code == 400
    assert client.post("/api/admin/staff", json={**NEW_NURSE, "password": "short"}, headers=admin).status_code == 422


def test_duty_status_is_saved_in_the_database(sql_db):
    client = TestClient(app)
    admin, secretary = login(client, "admin"), login(client, "secretary")
    doctor = next(m for m in staff_list(client, admin) if m["role"] == "doctor")
    assert doctor["duty"] == "Available"

    changed = client.patch(f"/api/admin/staff/{doctor['accountId']}/duty", json={"duty": "Off duty"}, headers=admin)
    assert changed.status_code == 200 and changed.json()["status"] == 2
    assert next(m for m in staff_list(client, admin) if m["role"] == "doctor")["duty"] == "Off duty"

    # The secretary sees the same status in the queue data.
    queue_staff = client.get("/api/clinic/queue", headers=secretary).json()["staff"]
    assert next(m for m in queue_staff if m["role"] == "Doctor")["status"] == 2

    bad = client.patch(f"/api/admin/staff/{doctor['accountId']}/duty", json={"duty": "Sleeping"}, headers=admin)
    assert bad.status_code == 422
    assert client.patch("/api/admin/staff/9999/duty", json={"duty": "Off duty"}, headers=admin).status_code == 404


def test_deactivated_account_cannot_log_in_and_sessions_end(sql_db):
    client = TestClient(app)
    admin, nurse = login(client, "admin"), login(client, "nurse")
    nurse_row = next(m for m in staff_list(client, admin) if m["role"] == "nurse")
    assert client.get("/api/clinic/queue", headers=nurse).status_code == 200

    off = client.patch(f"/api/admin/staff/{nurse_row['accountId']}/active", json={"active": False}, headers=admin)
    assert off.status_code == 200 and off.json()["active"] is False

    # The nurse's open session stops working at once, and a new login is refused.
    assert client.get("/api/clinic/queue", headers=nurse).status_code == 401
    refused = client.post("/api/login", json={"idNumber": IDS["nurse"], "password": PASSWORDS["nurse"], "role": "nurse"})
    assert refused.status_code == 403 and "deactivated" in refused.json()["message"]
    # A wrong password still looks like any other wrong password.
    wrong = client.post("/api/login", json={"idNumber": IDS["nurse"], "password": "nope", "role": "nurse"})
    assert wrong.status_code == 401

    on = client.patch(f"/api/admin/staff/{nurse_row['accountId']}/active", json={"active": True}, headers=admin)
    assert on.status_code == 200
    assert client.post("/api/login", json={"idNumber": IDS["nurse"], "password": PASSWORDS["nurse"], "role": "nurse"}).status_code == 200


def test_deactivated_staff_leave_the_queue_staff_list(sql_db):
    client = TestClient(app)
    admin, secretary = login(client, "admin"), login(client, "secretary")
    doctor = next(m for m in staff_list(client, admin) if m["role"] == "doctor")
    client.patch(f"/api/admin/staff/{doctor['accountId']}/active", json={"active": False}, headers=admin)
    roles = {m["role"] for m in client.get("/api/clinic/queue", headers=secretary).json()["staff"]}
    assert "Doctor" not in roles


# ---------------------------------------------------------------- sessions (step 3)


def test_session_survives_a_backend_restart(sql_db):
    client = TestClient(app)
    headers = login(client, "nurse")
    # Nothing about a login is kept in Python memory, so a restart changes nothing.
    assert not hasattr(auth_service, "_sessions")
    assert client.get("/api/staff/me", headers=headers).status_code == 200
    stored = sql_db.execute("SELECT token_hash FROM user_sessions").fetchall()
    token = headers["Authorization"].split()[1]
    assert len(stored) == 1 and stored[0][0] != token and len(stored[0][0]) == 64  # only a hash is saved


def test_logout_and_expiry_remove_the_session(sql_db, monkeypatch):
    client = TestClient(app)
    headers = login(client, "doctor")
    assert client.delete("/api/session", headers=headers).status_code == 200
    assert client.get("/api/me", headers=headers).status_code == 401

    now = [1_000_000.0]
    monkeypatch.setattr(auth_service, "time", type("Clock", (), {"time": staticmethod(lambda: now[0])}))
    first = client.post("/api/login", json={"idNumber": IDS["nurse"], "password": PASSWORDS["nurse"], "role": "nurse"})
    old = {"Authorization": f"Bearer {first.json()['accessToken']}"}
    assert client.get("/api/me", headers=old).status_code == 200
    now[0] += auth_service.SESSION_TTL_SECONDS + 1
    assert client.get("/api/me", headers=old).status_code == 401
    # The next login cleans the expired row away.
    client.post("/api/login", json={"idNumber": IDS["doctor"], "password": PASSWORDS["doctor"], "role": "doctor"})
    assert sql_db.execute("SELECT COUNT(*) FROM user_sessions").fetchone()[0] == 1


def capture_mail(monkeypatch):
    """Replaces the mail service: each sent email is saved as (to, subject, body)."""
    from app.services import mailer

    outbox = []

    async def send(to_email, subject, body):
        outbox.append((to_email, subject, body))
        return True

    monkeypatch.setattr(mailer, "send_email", send)
    return outbox


def test_password_reset_codes_are_hashed_limited_and_end_other_sessions(sql_db, monkeypatch):
    monkeypatch.setattr(auth_service, "DEMO_OTP", "")
    outbox = capture_mail(monkeypatch)
    client = TestClient(app)
    other_device = login(client, "user")

    reply = client.post("/api/forgot-password", json={"idNumber": IDS["user"]}).json()
    assert "demoOtp" not in reply
    code = outbox[-1][2].split("code is ")[1][:6]
    saved = sql_db.execute("SELECT otp_hash FROM password_resets").fetchone()[0]
    assert saved != code and len(saved) == 64

    # Five wrong guesses use up the code, even the right one fails afterwards.
    for _ in range(4):
        assert client.post("/api/verify-otp", json={"idNumber": IDS["user"], "otp": "000000"}).status_code == 400
    last = client.post("/api/verify-otp", json={"idNumber": IDS["user"], "otp": "000000"})
    assert last.status_code == 400 and "Too many" in last.json()["message"]
    locked = client.post("/api/verify-otp", json={"idNumber": IDS["user"], "otp": code})
    assert locked.status_code == 400
    assert sql_db.execute("SELECT COUNT(*) FROM password_resets").fetchone()[0] == 0

    client.post("/api/forgot-password", json={"idNumber": IDS["user"]})
    code = outbox[-1][2].split("code is ")[1][:6]
    token = client.post("/api/verify-otp", json={"idNumber": IDS["user"], "otp": code}).json()["resetToken"]
    done = client.post("/api/reset-password", json={"idNumber": IDS["user"], "resetToken": token, "password": "BrandNew123!"})
    assert done.status_code == 200
    assert client.get("/api/me", headers=other_device).status_code == 401  # signed out everywhere
    assert client.post("/api/login", json={"idNumber": IDS["user"], "password": "BrandNew123!", "role": "user"}).status_code == 200
    # The same reset token cannot be used twice.
    again = client.post("/api/reset-password", json={"idNumber": IDS["user"], "resetToken": token, "password": "Another123!"})
    assert again.status_code == 400
    assert "was changed" in outbox[-1][1]  # the owner is told about the change
