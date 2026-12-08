"""QR verification: a genuine issued document checks out, anything else does not."""

from fastapi.testclient import TestClient

from app.core import rate_limit
from app.main import app
from app.services import verify_service
from tests.test_clearance import GENERAL, _ready, STUDENT
from tests.test_clinic import login
from tests.test_documents import EXCUSE, REFERRAL, ask


def issue(client, body):
    request_id = ask(client, body).json()["id"]
    nurse_or_doctor = login(client, "doctor")
    done = client.post(f"/api/document-requests/{request_id}/issue", json={"referredTo": "Argao District Hospital"}, headers=nurse_or_doctor)
    assert done.status_code == 200, done.text
    return done.json()


def test_a_document_has_no_code_until_it_is_issued():
    client = TestClient(app)
    pending = ask(client, EXCUSE).json()
    assert "verifyCode" not in pending


def test_an_issued_excuse_slip_verifies_without_login_and_shows_little():
    client = TestClient(app)
    issued = issue(client, EXCUSE)
    code = issued["verifyCode"]
    result = client.get(f"/api/verify/{code}")           # no Authorization header
    assert result.status_code == 200
    data = result.json()
    assert data["valid"] is True and data["title"] == "Excuse slip" and data["reference"] == issued["reference"]
    assert data["issuedBy"] == "Clinic Doctor" and data["coversFrom"] == EXCUSE["absentFrom"]
    assert data["studentId"] == "ending 0001" and data["issuedTo"].endswith(".")
    # Nothing private is exposed.
    text = str(data).lower()
    assert "fever" not in text and "ctu-2026-0001" not in text and "demo patient" not in text


def test_a_referral_verifies_but_does_not_reveal_where_the_patient_is_referred():
    client = TestClient(app)
    code = issue(client, REFERRAL)["verifyCode"]
    data = client.get(f"/api/verify/{code}").json()
    assert data["valid"] and data["title"] == "Referral letter"
    assert "hospital" not in str(data).lower()


def test_forged_changed_and_unknown_codes_are_all_rejected_the_same_way():
    client = TestClient(app)
    code = issue(client, EXCUSE)["verifyCode"]
    prefix, signature = code.split("-")
    for bad in (f"{prefix}-{'0' * 10}", f"D999-{signature}", "D1-abc", "hello", "M1-" + signature, code.upper() + "x"):
        data = client.get(f"/api/verify/{bad}").json()
        assert data["valid"] is False and "not a document issued" in data["message"], bad
    # A correctly signed code for a record that does not exist is rejected too.
    assert client.get(f"/api/verify/{verify_service.code_for('D', 987654)}").json()["valid"] is False
    # Case does not matter for a scanned code.
    assert client.get(f"/api/verify/{code.upper()}").json()["valid"] is True


def test_a_declined_request_never_verifies():
    client = TestClient(app)
    request_id = ask(client, EXCUSE).json()["id"]
    client.post(f"/api/document-requests/{request_id}/decline", json={"message": "No"}, headers=login(client, "nurse"))
    assert client.get(f"/api/verify/{verify_service.code_for('D', request_id)}").json()["valid"] is False


def test_an_issued_clearance_verifies_but_hides_the_medical_result(sql_db):
    client = TestClient(app)
    nurse, doctor, student = login(client, "nurse"), login(client, "doctor"), login(client, "user")
    cid = _ready(client, nurse)
    assert "verifyCode" in client.get("/api/me/clearances", headers=student).json()["clearances"][0]
    assert client.get("/api/me/clearances", headers=student).json()["clearances"][0]["verifyCode"] == ""
    client.post(f"/api/clearances/{cid}/decide", json={"decision": "fit"}, headers=doctor)
    code = client.get("/api/me/clearances", headers=student).json()["clearances"][0]["verifyCode"]
    data = client.get(f"/api/verify/{code}").json()
    assert data["valid"] and data["title"] == "Medical clearance" and data["reference"].startswith("MC-")
    assert "fit" not in str(data).lower().replace("issued", "") and STUDENT.lower() not in str(data).lower()
    assert GENERAL  # keep the shared fixture import honest


def test_checking_is_rate_limited_per_connection():
    client = TestClient(app)
    rate_limit._hits.clear()
    statuses = [client.get("/api/verify/D1-0000000000").status_code for _ in range(45)]
    assert statuses[:40] == [200] * 40 and statuses[-1] == 429
    rate_limit._hits.clear()


def test_the_code_depends_on_the_secret(monkeypatch):
    first = verify_service.code_for("D", 5)
    monkeypatch.setattr("app.core.config.VERIFY_SECRET", "another-secret")
    assert verify_service.code_for("D", 5) != first
