"""Medical clearance: nurse checks the requirements, doctor decides, student reads the result."""

from fastapi.testclient import TestClient

from app.main import app
from app.services import clearance_service
from tests.test_clinic import login

STUDENT = "CTU-2026-0001"
GENERAL = clearance_service.GROUPS["general"]["items"]


def open_it(client, nurse, **extra):
    return client.post("/api/clearances", json={"idNumber": STUDENT, "group": "general", **extra}, headers=nurse)


def tick(client, nurse, clearance_id, items):
    return client.put(f"/api/clearances/{clearance_id}/checklist", json={"group": "general", "received": items, "notes": ""}, headers=nurse)


def test_requirement_lists_are_public_and_match_the_service_page(sql_db):
    groups = {g["key"]: g["items"] for g in TestClient(app).get("/api/clearance-requirements").json()["groups"]}
    assert groups["general"] == GENERAL and "Stool Examination Result" in groups["food"] and len(groups["marine"]) == 10


def test_nurse_opens_one_clearance_per_student_and_year(sql_db):
    client = TestClient(app)
    nurse = login(client, "nurse")
    first = open_it(client, nurse)
    assert first.status_code == 200, first.text
    assert first.json()["status"] == "screening" and first.json()["missing"] == GENERAL
    assert open_it(client, nurse).json()["id"] == first.json()["id"]  # opening again just carries on
    assert client.post("/api/clearances", json={"idNumber": "NOBODY-1", "group": "general"}, headers=nurse).status_code == 404
    assert client.post("/api/clearances", json={"idNumber": STUDENT, "group": "nope"}, headers=nurse).status_code in (400, 404)


def test_cannot_send_until_every_requirement_is_in(sql_db):
    client = TestClient(app)
    nurse = login(client, "nurse")
    cid = open_it(client, nurse).json()["id"]
    assert tick(client, nurse, cid, GENERAL[:2]).json()["missing"] == GENERAL[2:]
    refused = client.post(f"/api/clearances/{cid}/send", headers=nurse)
    assert refused.status_code == 400 and GENERAL[2] in refused.json()["message"]
    assert tick(client, nurse, cid, ["Made-up item"]).status_code == 400
    tick(client, nurse, cid, GENERAL)
    sent = client.post(f"/api/clearances/{cid}/send", headers=nurse)
    assert sent.status_code == 200 and sent.json()["status"] == "ready"
    assert tick(client, nurse, cid, GENERAL[:1]).status_code == 409  # locked once with the doctor
    assert client.post(f"/api/clearances/{cid}/send", headers=nurse).status_code == 409


def _ready(client, nurse):
    cid = open_it(client, nurse).json()["id"]
    tick(client, nurse, cid, GENERAL)
    client.post(f"/api/clearances/{cid}/send", headers=nurse)
    return cid


def test_doctor_decides_once_and_the_student_then_sees_it(sql_db):
    client = TestClient(app)
    nurse, doctor, student = login(client, "nurse"), login(client, "doctor"), login(client, "user")
    cid = open_it(client, nurse).json()["id"]
    assert client.post(f"/api/clearances/{cid}/decide", json={"decision": "fit"}, headers=doctor).status_code == 409  # nurse not done
    tick(client, nurse, cid, GENERAL)
    client.post(f"/api/clearances/{cid}/send", headers=nurse)

    assert client.post(f"/api/clearances/{cid}/decide", json={"decision": "fit_with_remarks"}, headers=doctor).status_code == 400  # remarks needed
    assert client.post(f"/api/clearances/{cid}/decide", json={"decision": "maybe"}, headers=doctor).status_code == 400
    assert client.get("/api/me/clearances", headers=student).json()["clearances"][0]["decision"] == ""  # not decided yet

    done = client.post(f"/api/clearances/{cid}/decide", json={"decision": "fit_with_remarks", "remarks": "Re-check blood pressure in a month."}, headers=doctor)
    assert done.status_code == 200 and done.json()["status"] == "issued" and done.json()["decidedBy"]
    assert client.post(f"/api/clearances/{cid}/decide", json={"decision": "fit"}, headers=doctor).status_code == 409  # first decision wins

    mine = client.get("/api/me/clearances", headers=student).json()["clearances"][0]
    assert mine["decisionLabel"] == "Fit, with remarks" and mine["remarks"].startswith("Re-check") and mine["reference"].startswith("MC-")


def test_each_role_only_does_its_own_step_and_sees_its_own_list(sql_db):
    client = TestClient(app)
    nurse, doctor, secretary, student = (login(client, r) for r in ("nurse", "doctor", "secretary", "user"))
    admin = login(client, "admin")
    cid = open_it(client, nurse).json()["id"]
    for headers in (doctor, secretary, student, admin):
        assert open_it(client, headers).status_code == 403
        assert tick(client, headers, cid, []).status_code == 403
        assert client.post(f"/api/clearances/{cid}/send", headers=headers).status_code == 403
    for headers in (nurse, secretary, student, admin):
        assert client.post(f"/api/clearances/{cid}/decide", json={"decision": "fit"}, headers=headers).status_code == 403
    assert client.get("/api/clearances").status_code == 401
    assert client.get("/api/clearances", headers=student).status_code == 403 and client.get("/api/clearances", headers=admin).status_code == 403
    # Lists: the nurse sees all, the doctor only what reached them, the secretary only what was issued.
    assert len(client.get("/api/clearances", headers=nurse).json()["clearances"]) == 1
    assert client.get("/api/clearances", headers=doctor).json()["clearances"] == []
    tick(client, nurse, cid, GENERAL); client.post(f"/api/clearances/{cid}/send", headers=nurse)
    assert len(client.get("/api/clearances", headers=doctor).json()["clearances"]) == 1
    assert client.get("/api/clearances", headers=secretary).json()["clearances"] == []
    client.post(f"/api/clearances/{cid}/decide", json={"decision": "fit"}, headers=doctor)
    assert len(client.get("/api/clearances", headers=secretary).json()["clearances"]) == 1
