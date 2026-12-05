"""Document requests: a patient asks for an excuse slip or a referral letter, staff answer.

Excuse slip: the nurse or the doctor can answer it. Referral letter: the doctor only.
The patient's reason is private clinical information, so the secretary never receives it."""

from datetime import date, datetime, timedelta

from fastapi import HTTPException

from app.models.documents import DeclineIn, DocumentRequestIn, IssueIn
from app.repositories import clinic_repository, document_repository as repo

LABELS = {"excuse": "Excuse slip", "referral": "Referral letter"}
MAX_DAYS = 14


def _iso(value):
    if value is None:
        return None
    return value.isoformat() if isinstance(value, (date, datetime)) else str(value)


def _view(item: dict, *, with_reason: bool = True) -> dict:
    view = {
        "id": item["id"], "reference": f"DOC-{item['id']:05d}", "type": item["type"],
        "typeLabel": LABELS[item["type"]], "status": item["status"],
        "patientName": item["patient_name"], "patientId": item["id_number"],
        "absentFrom": _iso(item["absent_from"]), "absentTo": _iso(item["absent_to"]),
        "issueFrom": _iso(item["issue_from"]), "issueTo": _iso(item["issue_to"]),
        "referredTo": item["referred_to"], "remarks": item["remarks"], "message": item["response"],
        "handledBy": item["handled_by"], "handledRole": item["handled_role"],
        "requestedAt": _iso(item["created_at"]), "handledAt": _iso(item["handled_at"]),
        "hasVisit": item["has_visit"],
    }
    if with_reason:
        view["reason"] = item["reason"]
    return view


def _day(text: str, label: str) -> date:
    try:
        return date.fromisoformat(text)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"{label}: enter a real date like 2026-12-04.")


def _range(first: str, last: str, label: str) -> tuple[date, date]:
    start = _day(first, label)
    end = _day(last or first, label)
    if end < start:
        raise HTTPException(status_code=400, detail=f"{label}: the last day can't be before the first day.")
    if (end - start).days + 1 > MAX_DAYS:
        raise HTTPException(status_code=400, detail=f"{label}: an excuse slip can cover at most {MAX_DAYS} days.")
    return start, end


# ------------------------------------------------------------------ patient
def list_mine(user: dict) -> dict:
    return {"requests": [_view(item) for item in repo.list_for_patient(user["idNumber"])]}


def create_request(user: dict, request: DocumentRequestIn) -> dict:
    absent_from = absent_to = None
    if request.type == "excuse":
        absent_from, absent_to = _range(request.absentFrom, request.absentTo, "Dates")
        if absent_from > date.today() + timedelta(days=7):
            raise HTTPException(status_code=400, detail="Dates: that is too far ahead.")
    if repo.has_pending(user["idNumber"], request.type):
        raise HTTPException(
            status_code=409,
            detail=f"You already have a pending {LABELS[request.type].lower()} request. Wait for the clinic's answer first.",
        )
    request_id = repo.create_request(user["idNumber"], request.type, " ".join(request.reason.split()), absent_from, absent_to)
    clinic_repository.add_activity(f"{LABELS[request.type]} was requested", user["role"], user["idNumber"])
    return _view(repo.get_request(request_id))


def cancel_mine(user: dict, request_id: int) -> dict:
    if not repo.cancel(request_id, user["idNumber"]):
        raise HTTPException(status_code=409, detail="Only your own pending requests can be cancelled.")
    return _view(repo.get_request(request_id))


# -------------------------------------------------------------------- staff
def _types_for(role: str) -> list[str]:
    return ["excuse", "referral"] if role == "doctor" else ["excuse"]


def list_for_staff(user: dict) -> dict:
    return {"requests": [_view(item) for item in repo.list_for_staff(_types_for(user["role"]))]}


def list_issued(user: dict) -> dict:
    """Printable documents. The secretary gets the document itself, never the patient's reason."""
    types = ["excuse", "referral"] if user["role"] in ("doctor", "secretary") else ["excuse"]
    return {"requests": [_view(item, with_reason=False) for item in repo.list_for_staff(types, "issued")]}


def _open_for(user: dict, request_id: int) -> dict:
    item = repo.get_request(request_id)
    if not item or item["type"] not in _types_for(user["role"]):
        # A nurse is told "not found" for a referral, so the existence of it isn't leaked.
        raise HTTPException(status_code=404, detail="That request was not found.")
    return item


def _taken(item: dict) -> HTTPException:
    who = f" by {item['handled_by']}" if item["handled_by"] else ""
    return HTTPException(status_code=409, detail=f"This request was already {item['status']}{who}.")


def issue(user: dict, request_id: int, body: IssueIn) -> dict:
    item = _open_for(user, request_id)
    if item["status"] != "pending":
        raise _taken(item)
    issue_from = issue_to = None
    referred_to = ""
    if item["type"] == "excuse":
        issue_from, issue_to = _range(body.issueFrom or _iso(item["absent_from"]), body.issueTo or _iso(item["absent_to"]), "Dates")
    else:
        referred_to = " ".join(body.referredTo.split())
        if len(referred_to) < 2:
            raise HTTPException(status_code=400, detail="Write where the patient is referred to.")
    if not repo.resolve(request_id, "issued", user["idNumber"], body.message.strip(), issue_from, issue_to, referred_to, body.remarks.strip()):
        raise _taken(repo.get_request(request_id))
    clinic_repository.add_activity(f"{LABELS[item['type']]} was issued", user["role"], user["idNumber"])
    return _view(repo.get_request(request_id))


def decline(user: dict, request_id: int, body: DeclineIn) -> dict:
    item = _open_for(user, request_id)
    if item["status"] != "pending":
        raise _taken(item)
    message = body.message.strip()
    if len(message) < 3:
        raise HTTPException(status_code=400, detail="Write a short reason for declining.")
    if not repo.resolve(request_id, "declined", user["idNumber"], message, None, None, "", ""):
        raise _taken(repo.get_request(request_id))
    clinic_repository.add_activity(f"{LABELS[item['type']]} request was declined", user["role"], user["idNumber"])
    return _view(repo.get_request(request_id))
