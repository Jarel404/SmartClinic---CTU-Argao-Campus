"""Changing the email on a profile needs the 6-digit code sent to the NEW address."""

from fastapi.testclient import TestClient

from app.main import app
from app.services import auth_service
from tests.test_staff import capture_mail

NEW = "new.address@example.com"


def _patient(client):
    response = client.post(
        "/api/login", json={"idNumber": "CTU-2026-0001", "password": "Patient123!", "role": "user"}
    )
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


def _profile_body(client, headers, email):
    current = client.get("/api/me/profile", headers=headers).json()
    return {"fullName": current["fullName"], "email": email, "phone": current["phone"], "patientType": "Student"}


def _code(outbox):
    return outbox[-1][2].split("code is ")[1][:6]


def _no_demo_code(monkeypatch):
    monkeypatch.setattr(auth_service, "DEMO_OTP", "")
    return capture_mail(monkeypatch)


def test_new_email_is_only_saved_after_the_code_is_entered(monkeypatch):
    outbox = _no_demo_code(monkeypatch)
    client = TestClient(app)
    patient = _patient(client)

    # Saving a different email straight from the profile form is refused.
    refused = client.patch("/api/me/profile", json=_profile_body(client, patient, NEW), headers=patient)
    assert refused.status_code == 400 and "Confirm your new email" in refused.json()["message"]
    assert client.get("/api/me", headers=patient).json()["email"] == "patient@smartclinic.local"

    sent = client.post("/api/me/email/code", json={"email": NEW.upper()}, headers=patient)
    assert sent.status_code == 200 and sent.json()["sentTo"] == NEW and "demoOtp" not in sent.json()
    assert outbox[-1][0] == NEW                      # the code goes to the NEW address
    assert client.get("/api/me", headers=patient).json()["email"] == "patient@smartclinic.local"

    wrong = client.post("/api/me/email/confirm", json={"email": NEW, "code": "000000"}, headers=patient)
    assert wrong.status_code == 400 and "4 attempt(s) left" in wrong.json()["message"]

    done = client.post("/api/me/email/confirm", json={"email": NEW, "code": _code(outbox)}, headers=patient)
    assert done.status_code == 200 and done.json()["email"] == NEW
    assert client.get("/api/me", headers=patient).json()["email"] == NEW
    assert client.get("/api/me/profile", headers=patient).json()["email"] == NEW
    assert outbox[-1][0] == "patient@smartclinic.local" and "was changed" in outbox[-1][1]  # old address is told

    # Now the form saves normally, and the same code cannot be used twice.
    saved = client.patch("/api/me/profile", json=_profile_body(client, patient, NEW), headers=patient)
    assert saved.status_code == 200
    again = client.post("/api/me/email/confirm", json={"email": NEW, "code": "123456"}, headers=patient)
    assert again.status_code == 400


def test_saving_the_profile_with_the_same_email_needs_no_code(monkeypatch):
    _no_demo_code(monkeypatch)
    client = TestClient(app)
    patient = _patient(client)
    body = _profile_body(client, patient, "Patient@SmartClinic.local")  # same address, different letter case
    assert client.patch("/api/me/profile", json=body, headers=patient).status_code == 200


def test_profile_always_shows_the_account_email_even_if_the_saved_copy_is_blank(monkeypatch):
    from app.repositories import clinic_repository

    _no_demo_code(monkeypatch)
    client = TestClient(app)
    patient = _patient(client)
    clinic_repository.upsert_profile("CTU-2026-0001", {
        "fullName": "Demo Patient", "patientType": "Student", "phone": "09123456789", "email": "",
    })

    assert client.get("/api/me/profile", headers=patient).json()["email"] == "patient@smartclinic.local"


def test_code_must_match_the_address_it_was_sent_to(monkeypatch):
    outbox = _no_demo_code(monkeypatch)
    client = TestClient(app)
    patient = _patient(client)
    client.post("/api/me/email/code", json={"email": NEW}, headers=patient)

    other = client.post(
        "/api/me/email/confirm", json={"email": "someone.else@example.com", "code": _code(outbox)}, headers=patient
    )
    assert other.status_code == 400
    assert client.get("/api/me", headers=patient).json()["email"] == "patient@smartclinic.local"


def test_five_wrong_codes_use_the_code_up(monkeypatch):
    outbox = _no_demo_code(monkeypatch)
    client = TestClient(app)
    patient = _patient(client)
    client.post("/api/me/email/code", json={"email": NEW}, headers=patient)
    code = _code(outbox)

    for _ in range(4):
        assert client.post("/api/me/email/confirm", json={"email": NEW, "code": "000000"}, headers=patient).status_code == 400
    last = client.post("/api/me/email/confirm", json={"email": NEW, "code": "000000"}, headers=patient)
    assert last.status_code == 400 and "Too many" in last.json()["message"]
    right_but_late = client.post("/api/me/email/confirm", json={"email": NEW, "code": code}, headers=patient)
    assert right_but_late.status_code == 400
    assert client.get("/api/me", headers=patient).json()["email"] == "patient@smartclinic.local"


def test_request_rules(monkeypatch):
    outbox = _no_demo_code(monkeypatch)
    client = TestClient(app)
    patient = _patient(client)
    ask = lambda email: client.post("/api/me/email/code", json={"email": email}, headers=patient)  # noqa: E731

    assert ask("not-an-email").status_code == 400
    same = ask("Patient@SmartClinic.local")                         # already your email: no code, no change
    assert same.status_code == 200 and same.json()["changed"] is False
    assert ask("admin@smartclinic.local").status_code == 409        # belongs to another account
    assert outbox == []

    assert ask(NEW).status_code == 200
    soon = ask("second.try@example.com")                            # a second code within a minute
    assert soon.status_code == 429 and len(outbox) == 1
    bad_code = client.post("/api/me/email/confirm", json={"email": NEW, "code": "12ab56"}, headers=patient)
    assert bad_code.status_code == 422


def test_only_a_signed_in_patient_can_change_the_email(monkeypatch):
    _no_demo_code(monkeypatch)
    client = TestClient(app)
    assert client.post("/api/me/email/code", json={"email": NEW}).status_code == 401
    nurse = client.post(
        "/api/login", json={"idNumber": "SC-NURSE-001", "password": "Staff123!", "role": "nurse"}
    ).json()["accessToken"]
    assert client.post(
        "/api/me/email/code", json={"email": NEW}, headers={"Authorization": f"Bearer {nurse}"}
    ).status_code == 403


def test_email_change_runs_on_real_sql(sql_db, monkeypatch):
    outbox = _no_demo_code(monkeypatch)
    client = TestClient(app)
    patient = _patient(client)

    assert client.post("/api/me/email/code", json={"email": NEW}, headers=patient).status_code == 200
    saved = sql_db.execute("SELECT new_email, otp_hash FROM email_changes").fetchone()
    assert saved[0] == NEW and len(saved[1]) == 64 and saved[1] != _code(outbox)   # only a hash is stored

    assert client.post("/api/me/email/confirm", json={"email": NEW, "code": "000000"}, headers=patient).status_code == 400
    assert sql_db.execute("SELECT attempts FROM email_changes").fetchone()[0] == 1

    done = client.post("/api/me/email/confirm", json={"email": NEW, "code": _code(outbox)}, headers=patient)
    assert done.status_code == 200
    assert sql_db.execute("SELECT COUNT(*) FROM email_changes").fetchone()[0] == 0
    assert client.get("/api/me", headers=patient).json()["email"] == NEW
