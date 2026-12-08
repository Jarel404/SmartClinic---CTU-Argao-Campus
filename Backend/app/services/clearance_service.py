"""Medical clearance for enrollees.

The nurse opens a clearance for a student, ticks the requirements the student handed in and sends it on.
The doctor then decides (fit, fit with remarks, or not cleared) and a printable certificate is issued.
Each student has one clearance per school year.
"""

import re
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException

from app.models.clearance import ChecklistIn, ClearanceOpenIn, DecisionIn
from app.services import verify_service
from app.services.notification_service import notify, notify_role
from app.repositories import account_repository, clearance_repository as repo, clinic_repository

MANILA = timezone(timedelta(hours=8))

# Same lists as the "What to bring" checklist on the Physical Exam service.
GROUPS = {
    "general": {
        "label": "Freshmen, shiftees, transferees and returnees",
        "items": ["Chest X-ray (PA view) result", "Complete Blood Count", "Medical Certificate", "Drug Test"],
    },
    "food": {
        "label": "Food-related programs (BSHM, BSTrM, Food Tech, BTTE Foods and Services Technology)",
        "items": ["Chest X-ray (PA view) result", "Complete Blood Count", "Stool Examination Result", "Medical Certificate", "Drug Test"],
    },
    "marine": {
        "label": "All BSMAR E students (freshmen and old students)",
        "items": [
            "Chest X-ray (PA view) result", "Audiometry", "Eyesight: Ishihara, Lantern or other color perception test",
            "HBs Ag", "Psychological test", "Urinalysis", "Complete Blood Count", "Stool Examination Result",
            "Medical Certificate", "Drug Test",
        ],
        "note": "All results must be from DOH and MARINA accredited laboratories.",
    },
}

DECISIONS = {"fit": "Fit", "fit_with_remarks": "Fit, with remarks", "not_cleared": "Not cleared yet"}


def _iso(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()
    return str(value)


def current_school_year(today: date | None = None) -> str:
    today = today or datetime.now(MANILA).date()
    start = today.year if today.month >= 6 else today.year - 1
    return f"{start}-{start + 1}"


def requirements() -> dict:
    return {"groups": [{"key": k, **v} for k, v in GROUPS.items()], "schoolYear": current_school_year()}


def _view(item: dict) -> dict:
    items = GROUPS[item["group"]]["items"]
    received = [x for x in items if x in item["received"]]
    issued = item["status"] == "issued"
    return {
        "id": item["id"], "reference": f"MC-{item['school_year'][:4]}-{item['id']:05d}",
        "patientName": item["patient_name"], "patientId": item["id_number"],
        "schoolYear": item["school_year"], "course": item["course"], "yearLevel": item["year_level"],
        "group": item["group"], "groupLabel": GROUPS[item["group"]]["label"],
        "items": items, "received": received, "missing": [x for x in items if x not in received],
        "notes": item["notes"], "status": item["status"],
        "decision": item["decision"], "decisionLabel": DECISIONS.get(item["decision"], ""),
        "remarks": item["remarks"] if issued else "",
        "checkedBy": item["checked_by"], "decidedBy": item["decided_by"],
        "createdAt": _iso(item["created_at"]), "sentAt": _iso(item["sent_at"]), "decidedAt": _iso(item["decided_at"]),
        "verifyCode": verify_service.code_for("M", item["id"]) if issued else "",
    }


def list_mine(user: dict) -> dict:
    # A student sees the progress, and the decision only once the doctor has issued it.
    return {"clearances": [_view(i) for i in repo.list_for_patient(user["idNumber"])]}


def list_for_staff(user: dict) -> dict:
    visible = {"nurse": ("screening", "ready", "issued"), "doctor": ("ready", "issued"), "secretary": ("issued",)}[user["role"]]
    return {"clearances": [_view(i) for i in repo.list_all() if i["status"] in visible]}


def _school_year(text: str) -> str:
    text = text.strip()
    if not text:
        return current_school_year()
    match = re.fullmatch(r"(\d{4})-(\d{4})", text)
    if not match or int(match.group(2)) != int(match.group(1)) + 1:
        raise HTTPException(status_code=400, detail="Enter the school year like 2026-2027.")
    return text


def _group(key: str) -> str:
    if key not in GROUPS:
        raise HTTPException(status_code=400, detail="Choose the student's requirement group.")
    return key


def _get(clearance_id: int) -> dict:
    item = repo.get(clearance_id)
    if not item:
        raise HTTPException(status_code=404, detail="That clearance was not found.")
    return item


def open_clearance(user: dict, request: ClearanceOpenIn) -> dict:
    account = account_repository.get_account_by_id(request.idNumber)
    if not account or account.get("role") != "user":
        raise HTTPException(status_code=404, detail="No student account has that ID number.")
    school_year, group = _school_year(request.schoolYear), _group(request.group)
    existing = repo.find(account["id_number"], school_year)
    if existing:
        return _view(existing)  # already opened: carry on with it
    profile = clinic_repository.get_profile(account["id_number"]) or {}
    clearance_id = repo.create(
        account["id_number"], school_year, profile.get("course", ""), profile.get("yearLevel", ""), group, user["idNumber"]
    )
    clinic_repository.add_activity(
        f"Medical clearance opened for {account['full_name']} ({school_year})", user["role"], user["idNumber"], category="clearance")
    notify(account["id_number"], f"A medical clearance was opened for you ({school_year}). The nurse will check your requirements.", "clearance")
    return _view(_get(clearance_id))


def save_checklist(user: dict, clearance_id: int, request: ChecklistIn) -> dict:
    item = _get(clearance_id)
    group = _group(request.group)
    unknown = [x for x in request.received if x not in GROUPS[group]["items"]]
    if unknown:
        raise HTTPException(status_code=400, detail=f"Not on the list for this group: {unknown[0]}")
    if item["status"] != "screening":
        raise HTTPException(status_code=409, detail="This clearance was already sent to the doctor.")
    if not repo.save_checklist(clearance_id, group, sorted(set(request.received)), request.notes.strip(), user["idNumber"]):
        raise HTTPException(status_code=409, detail="This clearance was already sent to the doctor.")
    return _view(_get(clearance_id))


def send_to_doctor(user: dict, clearance_id: int) -> dict:
    item = _get(clearance_id)
    view = _view(item)
    if item["status"] != "screening":
        raise HTTPException(status_code=409, detail="This clearance was already sent to the doctor.")
    if view["missing"]:
        raise HTTPException(status_code=400, detail=f"Still missing: {', '.join(view['missing'])}.")
    if not repo.mark_ready(clearance_id, datetime.now(timezone.utc)):
        raise HTTPException(status_code=409, detail="This clearance was already sent to the doctor.")
    clinic_repository.add_activity(
        f"Medical clearance of {item['patient_name']} was sent to the doctor", user["role"], user["idNumber"], category="clearance")
    notify_role("doctor", f"Medical clearance of {item['patient_name']} is ready for your decision", "clearance")
    return _view(_get(clearance_id))


def decide(user: dict, clearance_id: int, request: DecisionIn) -> dict:
    item = _get(clearance_id)
    if request.decision not in DECISIONS:
        raise HTTPException(status_code=400, detail="Choose fit, fit with remarks, or not cleared.")
    remarks = request.remarks.strip()
    if request.decision != "fit" and not remarks:
        raise HTTPException(status_code=400, detail="Write the remarks, so the student knows what to do next.")
    if item["status"] == "screening":
        raise HTTPException(status_code=409, detail="The nurse has not finished checking the requirements yet.")
    if not repo.decide(clearance_id, request.decision, remarks, user["idNumber"], datetime.now(timezone.utc)):
        raise HTTPException(status_code=409, detail="This clearance was already decided.")
    clinic_repository.add_activity(
        f"Medical clearance of {item['patient_name']}: {DECISIONS[request.decision]}", user["role"], user["idNumber"], category="clearance")
    notify(item["id_number"], f"Your medical clearance was decided: {DECISIONS[request.decision]}.", "clearance")
    return _view(_get(clearance_id))
