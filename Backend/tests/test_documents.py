"""Document requests: patients ask for an excuse slip or referral letter, nurse and doctor answer."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import add_patient, login

TODAY = date.today().isoformat()
EXCUSE = {"type": "excuse", "reason": "I had a fever and could not attend class.", "absentFrom": TODAY, "absentTo": TODAY}
REFERRAL = {"type": "referral", "reason": "My cough is not getting better."}


def ask(client, body):
    return client.post("/api/me/document-requests", json=body, headers=login(client, "user"))


def test_patient_requests_an_excuse_slip_and_sees_it_pending():
    client = TestClient(app)
    created = ask(client, EXCUSE)
    assert created.status_code == 201, created.text
    assert created.json()["status"] == "pending" and created.json()["reference"].startswith("DOC-")
    mine = client.get("/api/me/document-requests", headers=login(client, "user")).json()["requests"]
    assert [r["typeLabel"] for r in mine] == ["Excuse slip"]


def test_request_is_checked_before_it_is_saved():
    client = TestClient(app)
    assert ask(client, {**EXCUSE, "reason": "no"}).status_code == 422            # reason too short
    assert ask(client, {**EXCUSE, "absentFrom": ""}).status_code == 400          # excuse needs dates
    assert ask(client, {**EXCUSE, "absentFrom": "2026-02-31"}).status_code == 400
    assert ask(client, {**EXCUSE, "absentTo": (date.today() - timedelta(days=3)).isoformat()}).status_code == 400
    assert ask(client, {**EXCUSE, "absentFrom": TODAY, "absentTo": (date.today() + timedelta(days=20)).isoformat()}).status_code == 400
    assert ask(client, {**EXCUSE, "absentFrom": (date.today() + timedelta(days=30)).isoformat()}).status_code == 400
    assert ask(client, {"type": "prescription", "reason": "I need a certificate"}).status_code == 422  # not allowed online
    assert ask(client, EXCUSE).status_code == 201
    assert ask(client, EXCUSE).status_code == 409                                # one pending per type
    assert ask(client, REFERRAL).status_code == 201                              # other type is fine
    assert client.post("/api/me/document-requests", json=EXCUSE).status_code == 401


def test_only_patients_can_request_and_staff_cannot_use_patient_routes():
    client = TestClient(app)
    for role in ("nurse", "doctor", "secretary", "admin"):
        headers = login(client, role)
        assert client.post("/api/me/document-requests", json=EXCUSE, headers=headers).status_code == 403
        assert client.get("/api/me/document-requests", headers=headers).status_code == 403
    assert client.get("/api/document-requests", headers=login(client, "user")).status_code == 403
    assert client.get("/api/document-requests", headers=login(client, "secretary")).status_code == 403
    assert client.get("/api/document-requests", headers=login(client, "admin")).status_code == 403


def test_nurse_sees_only_excuse_slips_but_doctor_sees_both():
    client = TestClient(app)
    ask(client, EXCUSE); ask(client, REFERRAL)
    nurse, doctor = login(client, "nurse"), login(client, "doctor")
    assert [r["type"] for r in client.get("/api/document-requests", headers=nurse).json()["requests"]] == ["excuse"]
    assert sorted(r["type"] for r in client.get("/api/document-requests", headers=doctor).json()["requests"]) == ["excuse", "referral"]
    referral_id = next(r["id"] for r in client.get("/api/document-requests", headers=doctor).json()["requests"] if r["type"] == "referral")
    # The nurse can't read, issue or decline a referral.
    assert client.post(f"/api/document-requests/{referral_id}/issue", json={"referredTo": "Hospital"}, headers=nurse).status_code == 404
    assert client.post(f"/api/document-requests/{referral_id}/decline", json={"message": "Not allowed"}, headers=nurse).status_code == 404


def test_either_nurse_or_doctor_can_issue_an_excuse_slip_and_the_first_one_wins():
    client = TestClient(app)
    ask(client, EXCUSE)
    nurse, doctor = login(client, "nurse"), login(client, "doctor")
    request_id = client.get("/api/document-requests", headers=nurse).json()["requests"][0]["id"]
    issued = client.post(f"/api/document-requests/{request_id}/issue", json={"remarks": "Advised rest."}, headers=nurse)
    assert issued.status_code == 200, issued.text
    body = issued.json()
    assert body["status"] == "issued" and body["handledBy"] == "Demo Nurse"
    assert body["issueFrom"] == TODAY and body["issueTo"] == TODAY      # filled from the request
    late = client.post(f"/api/document-requests/{request_id}/decline", json={"message": "Too late"}, headers=doctor)
    assert late.status_code == 409 and "already issued by Demo Nurse" in late.json()["message"]
    mine = client.get("/api/me/document-requests", headers=login(client, "user")).json()["requests"][0]
    assert mine["status"] == "issued" and mine["remarks"] == "Advised rest."


def test_declining_needs_a_reason_and_the_patient_sees_it():
    client = TestClient(app)
    ask(client, EXCUSE)
    doctor = login(client, "doctor")
    request_id = client.get("/api/document-requests", headers=doctor).json()["requests"][0]["id"]
    assert client.post(f"/api/document-requests/{request_id}/decline", json={"message": ""}, headers=doctor).status_code == 422
    assert client.post(f"/api/document-requests/{request_id}/decline", json={"message": "  "}, headers=doctor).status_code in (400, 422)
    done = client.post(f"/api/document-requests/{request_id}/decline", json={"message": "Please come to the clinic first."}, headers=doctor)
    assert done.status_code == 200 and done.json()["status"] == "declined"
    mine = client.get("/api/me/document-requests", headers=login(client, "user")).json()["requests"][0]
    assert mine["message"] == "Please come to the clinic first."
    assert ask(client, EXCUSE).status_code == 201     # may ask again once it is no longer pending


def test_referral_is_doctor_only_and_flags_a_patient_with_no_visit():
    client = TestClient(app)
    ask(client, REFERRAL)
    doctor = login(client, "doctor")
    row = client.get("/api/document-requests", headers=doctor).json()["requests"][0]
    assert row["hasVisit"] is False                    # the doctor sees the warning
    bad = client.post(f"/api/document-requests/{row['id']}/issue", json={"referredTo": " "}, headers=doctor)
    assert bad.status_code == 400                      # destination is required
    ok = client.post(f"/api/document-requests/{row['id']}/issue",
                     json={"referredTo": "Argao District Hospital", "remarks": "For chest X-ray", "message": "Bring your ID."}, headers=doctor)
    assert ok.status_code == 200 and ok.json()["referredTo"] == "Argao District Hospital"
    add_patient(client, login(client, "secretary"))    # a visit now exists for CTU-2026-0001
    ask(client, REFERRAL)
    again = client.get("/api/document-requests", headers=doctor).json()["requests"][0]
    assert again["hasVisit"] is True


def test_patient_can_cancel_only_a_pending_request():
    client = TestClient(app)
    patient = login(client, "user")
    request_id = ask(client, EXCUSE).json()["id"]
    assert client.post(f"/api/me/document-requests/{request_id}/cancel", headers=patient).json()["status"] == "cancelled"
    assert client.post(f"/api/me/document-requests/{request_id}/cancel", headers=patient).status_code == 409
    nurse = login(client, "nurse")
    assert client.get("/api/document-requests", headers=nurse).json()["requests"][0]["status"] == "cancelled"
    assert client.post(f"/api/document-requests/{request_id}/issue", json={}, headers=nurse).status_code == 409


def test_secretary_can_list_issued_documents_but_never_sees_the_reason():
    client = TestClient(app)
    ask(client, EXCUSE); ask(client, REFERRAL)
    doctor, secretary = login(client, "doctor"), login(client, "secretary")
    for row in client.get("/api/document-requests", headers=doctor).json()["requests"]:
        body = {"referredTo": "Hospital"} if row["type"] == "referral" else {}
        assert client.post(f"/api/document-requests/{row['id']}/issue", json=body, headers=doctor).status_code == 200
    issued = client.get("/api/document-requests/issued", headers=secretary).json()["requests"]
    assert sorted(r["type"] for r in issued) == ["excuse", "referral"]
    assert all("reason" not in r for r in issued)
    assert "fever" not in str(issued)
    nurse_view = client.get("/api/document-requests/issued", headers=login(client, "nurse")).json()["requests"]
    assert [r["type"] for r in nurse_view] == ["excuse"]
    assert client.get("/api/document-requests/issued", headers=login(client, "admin")).status_code == 403
    assert client.get("/api/document-requests/issued", headers=login(client, "user")).status_code == 403


# ------------------------------------------------------------- PDF attachment
import base64

PDF = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"


def attach(data=PDF, name="Excuse Slip - Santos.pdf"):
    return {"name": name, "data": base64.b64encode(data).decode()}


def make_request(client, body=EXCUSE):
    assert ask(client, body).status_code == 201
    return client.get("/api/document-requests", headers=login(client, "doctor")).json()["requests"][0]["id"]


def test_staff_can_attach_a_pdf_and_the_patient_downloads_the_same_file():
    client = TestClient(app)
    request_id = make_request(client)
    nurse, patient = login(client, "nurse"), login(client, "user")
    done = client.post(f"/api/document-requests/{request_id}/issue", json={"attachment": attach()}, headers=nurse)
    assert done.status_code == 200, done.text
    assert done.json()["hasFile"] is True and done.json()["fileName"] == "Excuse Slip - Santos.pdf"
    assert "attachment" not in done.json() and "data" not in str(done.json())      # the bytes are never in a list

    mine = client.get("/api/me/document-requests", headers=patient).json()["requests"][0]
    assert mine["hasFile"] is True
    file = client.get(f"/api/me/document-requests/{request_id}/file", headers=patient)
    assert file.status_code == 200 and file.content == PDF
    assert file.headers["content-type"] == "application/pdf"
    assert 'attachment; filename="Excuse Slip - Santos.pdf"' in file.headers["content-disposition"]


def test_only_real_pdfs_up_to_two_megabytes_are_accepted_and_nothing_is_saved_when_refused():
    client = TestClient(app)
    request_id = make_request(client)
    nurse = login(client, "nurse")
    url = f"/api/document-requests/{request_id}/issue"
    for bad in (attach(b"<html>not a pdf</html>", "evil.pdf"), attach(PDF + b"x" * (2 * 1024 * 1024)),
                {"name": "a.pdf", "data": "!!!not base64!!!"}):
        assert client.post(url, json={"attachment": bad}, headers=nurse).status_code == 400
    still = client.get("/api/document-requests", headers=nurse).json()["requests"][0]
    assert still["status"] == "pending"                                   # a refused file doesn't issue it
    odd = client.post(url, json={"attachment": attach(name="..\\..\\bad\"name<>.PDF")}, headers=nurse)
    assert odd.status_code == 200 and odd.json()["fileName"] == "badname.pdf"   # name is cleaned


def test_a_document_without_a_file_has_nothing_to_download():
    client = TestClient(app)
    request_id = make_request(client)
    client.post(f"/api/document-requests/{request_id}/issue", json={}, headers=login(client, "nurse"))
    assert client.get(f"/api/me/document-requests/{request_id}/file", headers=login(client, "user")).status_code == 404


def test_who_may_download_the_file():
    client = TestClient(app)
    excuse_id = make_request(client)
    doctor, nurse, secretary = login(client, "doctor"), login(client, "nurse"), login(client, "secretary")
    client.post(f"/api/document-requests/{excuse_id}/issue", json={"attachment": attach()}, headers=nurse)
    assert client.get(f"/api/document-requests/{excuse_id}/file", headers=secretary).content == PDF
    assert client.get(f"/api/document-requests/{excuse_id}/file", headers=doctor).content == PDF
    assert client.get(f"/api/document-requests/{excuse_id}/file", headers=login(client, "admin")).status_code == 403
    assert client.get(f"/api/document-requests/{excuse_id}/file", headers=login(client, "user")).status_code == 403
    assert client.get(f"/api/document-requests/{excuse_id}/file").status_code == 401

    # A referral PDF is never visible to the nurse, and another patient can't open someone else's file.
    referral_id = client.post("/api/me/document-requests", json=REFERRAL, headers=login(client, "user")).json()["id"]
    client.post(f"/api/document-requests/{referral_id}/issue", json={"referredTo": "Hospital", "attachment": attach()}, headers=doctor)
    assert client.get(f"/api/document-requests/{referral_id}/file", headers=nurse).status_code == 404
    assert client.get(f"/api/document-requests/{referral_id}/file", headers=secretary).status_code == 200
    other = {"idNumber": "CTU-OTHER-001", "fullName": "Other Patient", "email": "other@example.com", "phone": "09112223333", "password": "Other12345!"}
    assert client.post("/api/register", json=other).status_code == 201
    token = client.post("/api/login", json={"idNumber": other["idNumber"], "password": other["password"], "role": "user"}).json()
    headers = {"Authorization": f"Bearer {token['accessToken']}"}
    assert client.get(f"/api/me/document-requests/{referral_id}/file", headers=headers).status_code == 404


def test_declining_never_stores_a_file():
    client = TestClient(app)
    request_id = make_request(client)
    done = client.post(f"/api/document-requests/{request_id}/decline", json={"message": "Please come in.", "attachment": attach()},
                       headers=login(client, "doctor"))
    assert done.status_code == 200 and done.json()["hasFile"] is False


def test_staff_can_clear_an_issued_request_from_their_list_but_the_document_stays():
    client = TestClient(app)
    ask(client, EXCUSE)
    nurse, secretary = login(client, "nurse"), login(client, "secretary")
    request_id = client.get("/api/document-requests", headers=nurse).json()["requests"][0]["id"]
    # A request that is still waiting cannot be deleted.
    assert client.delete(f"/api/document-requests/{request_id}", headers=nurse).status_code == 409
    assert client.post(f"/api/document-requests/{request_id}/issue", json={}, headers=nurse).status_code == 200
    # Issuing does not remove it from the Requests list.
    assert [r["status"] for r in client.get("/api/document-requests", headers=nurse).json()["requests"]] == ["issued"]
    assert client.delete(f"/api/document-requests/{request_id}", headers=nurse).status_code == 200
    assert client.get("/api/document-requests", headers=nurse).json()["requests"] == []
    # The patient's copy and the secretary's counter list are untouched.
    assert client.get("/api/me/document-requests", headers=login(client, "user")).json()["requests"][0]["status"] == "issued"
    assert len(client.get("/api/document-requests/issued", headers=secretary).json()["requests"]) == 1
