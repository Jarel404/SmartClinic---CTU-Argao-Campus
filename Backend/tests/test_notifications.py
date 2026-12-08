"""In-app notifications: who is told what, and the bell's read/unread behaviour."""

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import login
from tests.test_documents import EXCUSE, REFERRAL, ask


def mine(client, role):
    return client.get("/api/notifications", headers=login(client, role)).json()


def test_requires_sign_in():
    client = TestClient(app)
    assert client.get("/api/notifications").status_code == 401


def test_staff_are_told_about_a_new_request_and_patient_about_the_answer():
    client = TestClient(app)
    created = ask(client, EXCUSE).json()
    assert any("excuse slip request" in n["message"] for n in mine(client, "nurse")["notifications"])
    assert mine(client, "doctor")["unread"] == 1
    assert mine(client, "secretary")["unread"] == 0
    assert mine(client, "user")["unread"] == 0

    done = client.post(f"/api/document-requests/{created['id']}/decline", json={"message": "Not valid"}, headers=login(client, "nurse"))
    assert done.status_code == 200, done.text
    patient = mine(client, "user")
    assert patient["unread"] == 1 and "declined" in patient["notifications"][0]["message"]


def test_referral_only_goes_to_the_doctor():
    client = TestClient(app)
    ask(client, REFERRAL)
    assert mine(client, "doctor")["unread"] == 1
    assert mine(client, "nurse")["unread"] == 0


def test_reading_clears_the_count_and_each_person_has_their_own():
    client = TestClient(app)
    ask(client, EXCUSE)
    headers = login(client, "nurse")
    first = client.get("/api/notifications", headers=headers).json()["notifications"][0]
    assert client.post(f"/api/notifications/{first['id']}/read", headers=login(client, "doctor")).json()["unread"] == 1  # doctor's own count, nurse's item untouched
    assert client.get("/api/notifications", headers=headers).json()["unread"] == 1
    assert client.post(f"/api/notifications/{first['id']}/read", headers=headers).json()["unread"] == 0
    ask(client, REFERRAL)
    assert client.post("/api/notifications/read-all", headers=login(client, "doctor")).json()["unread"] == 0
    assert client.get("/api/notifications", headers=headers).json()["notifications"][0]["read"] is True


def test_a_failing_notification_never_breaks_the_action(monkeypatch):
    from app.repositories import notification_repository

    def boom(*args):
        raise RuntimeError("database down")

    monkeypatch.setattr(notification_repository, "add_for_role", boom)
    assert ask(TestClient(app), EXCUSE).status_code == 201


def test_notifications_on_real_sql(sql_db):
    client = TestClient(app)
    ask(client, EXCUSE)
    nurse = mine(client, "nurse")
    assert nurse["unread"] == 1 and nurse["notifications"][0]["createdAt"].endswith("Z")
    first = nurse["notifications"][0]["id"]
    assert client.post(f"/api/notifications/{first}/read", headers=login(client, "doctor")).json()["unread"] == 1
    assert client.post("/api/notifications/read-all", headers=login(client, "nurse")).json()["unread"] == 0


def test_patient_is_told_when_it_is_their_turn():
    from tests.test_clinic import add_patient

    client = TestClient(app)
    secretary = login(client, "secretary")
    visit_id = add_patient(client, secretary)
    assert client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary).status_code == 200
    note = mine(client, "user")["notifications"][0]
    assert note["kind"] == "queue" and "with nurse" in note["message"]
