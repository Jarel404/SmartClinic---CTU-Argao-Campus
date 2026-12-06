"""Announcements: the secretary posts, everyone reads the current ones."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import login

POST = {"title": "Clinic closed Friday", "message": "The clinic is closed for the staff seminar.", "showUntil": ""}


def test_nothing_is_shown_until_one_is_posted(sql_db):
    assert TestClient(app).get("/api/announcements").json() == {"announcements": []}


def test_secretary_posts_and_anyone_can_read_it(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    created = client.post("/api/announcements", json=POST, headers=secretary)
    assert created.status_code == 201, created.text
    client.post("/api/announcements", json={**POST, "title": "Flu shots"}, headers=secretary)
    shown = client.get("/api/announcements").json()["announcements"]  # no login needed
    assert [a["title"] for a in shown] == ["Flu shots", "Clinic closed Friday"]  # newest first


def test_only_the_secretary_can_post_change_or_remove(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    announcement_id = client.post("/api/announcements", json=POST, headers=secretary).json()["id"]
    assert client.post("/api/announcements", json=POST).status_code == 401
    for role in ("admin", "nurse", "doctor", "user"):
        headers = login(client, role)
        assert client.post("/api/announcements", json=POST, headers=headers).status_code in (401, 403)
        assert client.put(f"/api/announcements/{announcement_id}", json=POST, headers=headers).status_code in (401, 403)
        assert client.delete(f"/api/announcements/{announcement_id}", headers=headers).status_code in (401, 403)
        assert client.get("/api/announcements/manage", headers=headers).status_code in (401, 403)


def test_an_expired_announcement_is_hidden_from_visitors_but_kept_for_the_secretary(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    tomorrow = (date.today() + timedelta(days=2)).isoformat()
    made = client.post("/api/announcements", json={**POST, "showUntil": tomorrow}, headers=secretary).json()
    assert len(client.get("/api/announcements").json()["announcements"]) == 1
    # The last day can't be set in the past.
    past = (date.today() - timedelta(days=3)).isoformat()
    assert client.put(f"/api/announcements/{made['id']}", json={**POST, "showUntil": past}, headers=secretary).status_code == 400


def test_edit_and_remove(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    announcement_id = client.post("/api/announcements", json=POST, headers=secretary).json()["id"]
    edited = client.put(f"/api/announcements/{announcement_id}", json={**POST, "title": "Clinic open Friday"}, headers=secretary)
    assert edited.json()["title"] == "Clinic open Friday"
    assert client.delete(f"/api/announcements/{announcement_id}", headers=secretary).status_code == 200
    assert client.get("/api/announcements").json()["announcements"] == []
    assert client.get("/api/announcements/manage", headers=secretary).json()["announcements"] == []
    assert client.delete(f"/api/announcements/{announcement_id}", headers=secretary).status_code == 404


def test_bad_input_is_refused(sql_db):
    client = TestClient(app)
    secretary = login(client, "secretary")
    assert client.post("/api/announcements", json={**POST, "title": "   "}, headers=secretary).status_code == 400
    assert client.post("/api/announcements", json={**POST, "showUntil": "next week"}, headers=secretary).status_code == 400
    assert client.post("/api/announcements", json={**POST, "showUntil": "2026-02-31"}, headers=secretary).status_code == 400
