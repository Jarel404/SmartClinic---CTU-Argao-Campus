"""Step 5: medicine stock, prescribing from the list, and dispensing."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app
from tests.test_clinic import add_patient, login

PARACETAMOL = {"name": "Paracetamol 500 mg", "unit": "tablet", "quantity": 30, "reorderLevel": 10}


def stock_of(client, headers, medicine_id):
    items = client.get("/api/medicines", headers=headers).json()["medicines"]
    return next(m for m in items if m["id"] == medicine_id)


def add_medicine(client, admin, **changes):
    response = client.post("/api/medicines", json={**PARACETAMOL, **changes}, headers=admin)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def patient_with_doctor(client, name="Maria Santos", id_number="CTU-2026-0001"):
    secretary, nurse = login(client, "secretary"), login(client, "nurse")
    visit_id = add_patient(client, secretary, name=name, idNumber=id_number)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Nurse"}, headers=secretary)
    client.post(f"/api/clinic/visits/{visit_id}/vitals", json={"temperature": "36.5"}, headers=nurse)
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "With Doctor"}, headers=nurse)
    return visit_id


def prescribe(client, visit_id, *medications):
    return client.post(
        f"/api/clinic/visits/{visit_id}/consultation",
        json={"diagnosis": "Fever", "medications": list(medications)},
        headers=login(client, "doctor"),
    )


def todays(client):
    return client.get("/api/prescriptions/today", headers=login(client, "nurse")).json()["prescriptions"]


# ------------------------------------------------------------------ admin stock


def test_admin_adds_restocks_and_sees_warnings(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")
    soon = (date.today() + timedelta(days=10)).isoformat()
    medicine_id = add_medicine(client, admin, quantity=5, expiryDate=soon)

    item = stock_of(client, admin, medicine_id)
    assert item["stock"] == 5 and item["low"] and item["expiringSoon"] and not item["expired"]

    restocked = client.post(
        f"/api/medicines/{medicine_id}/restock",
        json={"quantity": 100, "expiryDate": (date.today() + timedelta(days=400)).isoformat(), "note": "Supplier A"},
        headers=admin,
    )
    assert restocked.status_code == 200, restocked.text
    item = restocked.json()
    assert item["stock"] == 105 and not item["low"] and not item["expiringSoon"]

    moves = client.get("/api/medicines/movements", headers=admin).json()["movements"]
    assert [(m["change"], m["reason"]) for m in moves] == [(100, "Restock: Supplier A"), (5, "Opening stock")]
    assert moves[0]["by"] == "Demo Administrator"


def test_medicine_input_is_checked(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")
    medicine_id = add_medicine(client, admin)
    assert client.post("/api/medicines", json=PARACETAMOL, headers=admin).status_code == 409  # same name
    assert client.post("/api/medicines", json={**PARACETAMOL, "name": "Ibuprofen", "quantity": -1}, headers=admin).status_code == 422
    past = (date.today() - timedelta(days=1)).isoformat()
    assert client.post("/api/medicines", json={**PARACETAMOL, "name": "Old", "expiryDate": past}, headers=admin).status_code == 400
    assert client.post("/api/medicines", json={**PARACETAMOL, "name": "Odd", "expiryDate": "soon"}, headers=admin).status_code == 400
    assert client.post(f"/api/medicines/{medicine_id}/restock", json={"quantity": 0}, headers=admin).status_code == 422
    assert client.post("/api/medicines/999/restock", json={"quantity": 5}, headers=admin).status_code == 404


def test_only_admin_changes_stock_and_roles_see_the_right_lists(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")
    medicine_id = add_medicine(client, admin)
    for role in ("secretary", "nurse", "doctor", "user"):
        headers = login(client, role)
        assert client.post("/api/medicines", json={**PARACETAMOL, "name": "X"}, headers=headers).status_code == 403
        assert client.post(f"/api/medicines/{medicine_id}/restock", json={"quantity": 5}, headers=headers).status_code == 403
        assert client.get("/api/medicines/movements", headers=headers).status_code == 403
    assert client.get("/api/medicines", headers=login(client, "secretary")).status_code == 403
    assert client.get("/api/medicines", headers=login(client, "doctor")).status_code == 200
    assert client.get("/api/medicines").status_code == 401

    # A medicine taken off the list disappears for the doctor but the admin still sees it.
    client.patch(f"/api/medicines/{medicine_id}", json={"name": PARACETAMOL["name"], "unit": "tablet", "reorderLevel": 10, "active": False}, headers=admin)
    assert client.get("/api/medicines", headers=login(client, "doctor")).json()["medicines"] == []
    assert len(client.get("/api/medicines", headers=admin).json()["medicines"]) == 1


# ---------------------------------------------------------- prescribe and dispense


def test_doctor_prescribes_from_the_list_and_nurse_dispenses(sql_db):
    client = TestClient(app)
    admin, nurse = login(client, "admin"), login(client, "nurse")
    medicine_id = add_medicine(client, admin)
    visit_id = patient_with_doctor(client)

    saved = prescribe(client, visit_id,
                      {"medicineId": medicine_id, "instructions": "1 tablet every 6 hours", "quantity": 12},
                      "Rest and fluids")
    assert saved.status_code == 201, saved.text

    pending = todays(client)
    stocked = next(p for p in pending if p["medicine"])
    assert stocked["patient"] == "Maria Santos" and stocked["quantity"] == 12 and not stocked["dispensed"]
    assert stocked["instructions"] == "Paracetamol 500 mg: 1 tablet every 6 hours"
    assert stocked["problem"] == ""
    assert next(p for p in pending if not p["medicine"])["problem"].startswith("Not in the stock list")

    given = client.post(f"/api/prescriptions/{stocked['id']}/dispense", headers=nurse)
    assert given.status_code == 200, given.text
    assert given.json()["left"] == 18

    assert stock_of(client, admin, medicine_id)["stock"] == 18
    moves = client.get("/api/medicines/movements", headers=admin).json()["movements"]
    assert (moves[0]["change"], moves[0]["reason"], moves[0]["by"]) == (-12, "Dispensed", "Demo Nurse")
    assert next(p for p in todays(client) if p["id"] == stocked["id"])["dispensed"] is True

    # It cannot be given twice, and the stock does not move a second time.
    again = client.post(f"/api/prescriptions/{stocked['id']}/dispense", headers=nurse)
    assert again.status_code == 409 and "already" in again.json()["message"]
    assert stock_of(client, admin, medicine_id)["stock"] == 18

    # The free-text line has no medicine behind it, so it cannot be dispensed from stock.
    manual = next(p for p in todays(client) if not p["medicine"])
    assert client.post(f"/api/prescriptions/{manual['id']}/dispense", headers=nurse).status_code == 409

    # The patient's My Results still shows readable medicine lines.
    client.post(f"/api/clinic/visits/{visit_id}/stage", json={"stage": "Done"}, headers=login(client, "doctor"))
    visits = client.get("/api/me/visits", headers=login(client, "user")).json()["visits"]
    assert "Paracetamol 500 mg: 1 tablet every 6 hours" in visits[0]["medications"]


def test_not_enough_stock_changes_nothing(sql_db):
    client = TestClient(app)
    admin, nurse = login(client, "admin"), login(client, "nurse")
    medicine_id = add_medicine(client, admin, quantity=5)
    visit_id = patient_with_doctor(client)
    prescribe(client, visit_id, {"medicineId": medicine_id, "quantity": 12})

    only = todays(client)[0]
    assert "Only 5 left" in only["problem"]
    refused = client.post(f"/api/prescriptions/{only['id']}/dispense", headers=nurse)
    assert refused.status_code == 409 and "Not enough" in refused.json()["message"]

    # The failed attempt rolled back completely: still undispensed, stock unchanged, no movement written.
    assert todays(client)[0]["dispensed"] is False
    assert stock_of(client, admin, medicine_id)["stock"] == 5
    assert len(client.get("/api/medicines/movements", headers=admin).json()["movements"]) == 1  # opening stock only

    # After a restock the same prescription can be given.
    client.post(f"/api/medicines/{medicine_id}/restock", json={"quantity": 20}, headers=admin)
    assert client.post(f"/api/prescriptions/{only['id']}/dispense", headers=nurse).status_code == 200
    assert stock_of(client, admin, medicine_id)["stock"] == 13


def test_expired_stock_is_not_dispensed(sql_db):
    client = TestClient(app)
    admin, nurse = login(client, "admin"), login(client, "nurse")
    medicine_id = add_medicine(client, admin, expiryDate=(date.today() + timedelta(days=5)).isoformat())
    visit_id = patient_with_doctor(client)
    prescribe(client, visit_id, {"medicineId": medicine_id, "quantity": 2})
    # The batch expires after the prescription was written.
    sql_db.execute("UPDATE medicines SET expiry_date = ?", ((date.today() - timedelta(days=1)).isoformat(),))
    sql_db.commit()
    item = todays(client)[0]
    assert item["problem"] == "This stock has expired."
    assert client.post(f"/api/prescriptions/{item['id']}/dispense", headers=nurse).status_code == 409
    assert stock_of(client, admin, medicine_id)["stock"] == 30
    assert stock_of(client, admin, medicine_id)["expired"] is True


def test_only_the_nurse_dispenses_and_prescribing_is_validated(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")
    medicine_id = add_medicine(client, admin)
    visit_id = patient_with_doctor(client)

    # A listed medicine needs a quantity; an unknown or removed one is refused. Nothing is saved.
    assert prescribe(client, visit_id, {"medicineId": medicine_id}).status_code == 400
    assert prescribe(client, visit_id, {"medicineId": 999, "quantity": 1}).status_code == 400
    assert prescribe(client, visit_id, {"medicineId": medicine_id, "quantity": 0}).status_code == 422
    assert todays(client) == []
    assert prescribe(client, visit_id, {"medicineId": medicine_id, "quantity": 3}).status_code == 201

    prescription = todays(client)[0]
    for role in ("secretary", "doctor", "admin", "user"):
        headers = login(client, role)
        assert client.post(f"/api/prescriptions/{prescription['id']}/dispense", headers=headers).status_code == 403
        assert client.get("/api/prescriptions/today", headers=headers).status_code == 403
    assert client.post("/api/prescriptions/999/dispense", headers=login(client, "nurse")).status_code == 404


def test_admin_sees_that_records_exist_but_not_their_contents(sql_db):
    client = TestClient(app)
    admin = login(client, "admin")
    visit_id = patient_with_doctor(client)
    prescribe(client, visit_id, "Rest and fluids")
    docs = client.get("/api/clinic/queue", headers=admin).json()["documents"]
    assert {d["type"] for d in docs} == {"Initial checkup", "Consultation"}
    for doc in docs:
        assert not {"vitals", "diagnosis", "medications", "notes", "reason"} & set(doc)
    assert "Fever" not in str(docs) and "36.5" not in str(docs)
