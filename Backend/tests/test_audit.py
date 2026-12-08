"""Audit log: events are recorded with a category, and only the admin can search them."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.core import rate_limit
from app.main import app
from tests.test_clinic import login
from tests.test_documents import EXCUSE, ask


def audit(client, **params):
    response = client.get("/api/admin/audit", params=params, headers=login(client, "admin"))
    assert response.status_code == 200, response.text
    return response.json()


def test_only_the_admin_can_open_the_audit_log():
    client = TestClient(app)
    assert client.get("/api/admin/audit").status_code == 401
    for role in ("user", "secretary", "nurse", "doctor"):
        assert client.get("/api/admin/audit", headers=login(client, role)).status_code == 403


def test_logins_are_recorded_and_stay_out_of_the_dashboard_feed():
    client = TestClient(app)
    login(client, "nurse")
    entries = audit(client, category="login")["entries"]
    assert any(e["text"] == "Logged in" and e["role"] == "nurse" and e["actorId"] for e in entries)
    feed = client.get("/api/clinic/queue", headers=login(client, "doctor")).json()["activity"]
    assert all("Logged in" not in item["text"] for item in feed)


def test_wrong_passwords_and_lockouts_are_recorded_without_the_typed_text():
    client = TestClient(app)
    rate_limit._hits.clear()
    for _ in range(5):
        r = client.post("/api/login", json={"idNumber": "SC-NURSE-001", "password": "wrong-password", "role": "nurse"})
    assert r.status_code == 429
    client.post("/api/login", json={"idNumber": "no-such-id-typed-by-a-stranger", "password": "x", "role": "user"})
    texts = [e["text"] for e in audit(client, category="login")["entries"]]
    assert texts.count("Wrong password entered") == 5 and "Account locked after repeated wrong passwords" in texts
    everything = str(audit(client))
    assert "no-such-id-typed-by-a-stranger" not in everything and "wrong-password" not in everything


def test_document_events_have_a_category_and_a_name():
    client = TestClient(app)
    created = ask(client, EXCUSE).json()
    client.post(f"/api/document-requests/{created['id']}/issue", json={}, headers=login(client, "nurse"))
    entries = audit(client, category="document")["entries"]
    assert any("was issued" in e["text"] and e["actorName"] for e in entries)
    assert all(e["category"] == "document" for e in entries)


def test_filters_by_role_text_and_date_and_pages_with_load_more():
    client = TestClient(app)
    for role in ("nurse", "doctor", "secretary"):
        login(client, role)
    assert {e["role"] for e in audit(client, role="doctor")["entries"]} == {"doctor"}
    assert all("Logged in" in e["text"] for e in audit(client, q="logged in")["entries"])
    today = date.today().isoformat()
    assert audit(client, **{"from": today, "to": (date.today() + timedelta(days=1)).isoformat()})["entries"]
    assert audit(client, **{"from": "2999-01-01"})["entries"] == []
    ids = [e["id"] for e in audit(client)["entries"]]
    assert ids == sorted(ids, reverse=True)
    older = audit(client, before=ids[1])["entries"]
    assert all(e["id"] < ids[1] for e in older)


def test_bad_filters_are_rejected():
    client = TestClient(app)
    admin = login(client, "admin")
    assert client.get("/api/admin/audit", params={"category": "nonsense"}, headers=admin).status_code == 400
    assert client.get("/api/admin/audit", params={"from": "12/08/2026"}, headers=admin).status_code == 400


def test_a_failing_audit_write_never_breaks_a_login(monkeypatch):
    from app.repositories import clinic_repository

    def boom(*args):
        raise RuntimeError("database down")

    monkeypatch.setattr(clinic_repository, "add_activity", boom)
    assert TestClient(app).post("/api/login", json={"idNumber": "SC-NURSE-001", "password": "Staff123!", "role": "nurse"}).status_code == 200


def test_audit_on_real_sql(sql_db):
    client = TestClient(app)
    login(client, "nurse")
    ask(client, EXCUSE)
    data = audit(client, category="login")
    assert any(e["text"] == "Logged in" for e in data["entries"])
    assert all(e["category"] == "login" for e in data["entries"])
    assert audit(client, q="requested")["entries"][0]["category"] == "document"
    assert audit(client, role="nurse", **{"from": date.today().isoformat()})["entries"]
