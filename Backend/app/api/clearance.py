from fastapi import APIRouter, Body, Depends, HTTPException, Path

from app.api.auth import AuthenticatedSession, require_session
from app.models.clearance import ChecklistIn, ClearanceOpenIn, DecisionIn
from app.services import clearance_service

router = APIRouter(tags=["Clearance"])


def _role(*roles: str, message: str):
    def check(session: AuthenticatedSession = Depends(require_session)) -> dict:
        if session.user["role"] not in roles:
            raise HTTPException(status_code=403, detail=message)
        return session.user
    return check


_patient = _role("user", message="Only students can see their own clearance.")
_nurse = _role("nurse", message="Only the nurse can check the requirements.")
_doctor = _role("doctor", message="Only the doctor can decide a clearance.")
_staff = _role("nurse", "doctor", "secretary", message="Staff access is required.")


@router.get("/clearance-requirements")
def requirements() -> dict:
    """Public: the same lists the Physical Exam service shows."""
    return clearance_service.requirements()


@router.get("/me/clearances")
def my_clearances(user: dict = Depends(_patient)) -> dict:
    return clearance_service.list_mine(user)


@router.get("/clearances")
def clearances(user: dict = Depends(_staff)) -> dict:
    return clearance_service.list_for_staff(user)


@router.post("/clearances")
def open_clearance(request: ClearanceOpenIn = Body(...), user: dict = Depends(_nurse)) -> dict:
    return clearance_service.open_clearance(user, request)


@router.put("/clearances/{clearance_id}/checklist")
def save_checklist(
    clearance_id: int = Path(..., ge=1), request: ChecklistIn = Body(...), user: dict = Depends(_nurse)
) -> dict:
    return clearance_service.save_checklist(user, clearance_id, request)


@router.post("/clearances/{clearance_id}/send")
def send(clearance_id: int = Path(..., ge=1), user: dict = Depends(_nurse)) -> dict:
    return clearance_service.send_to_doctor(user, clearance_id)


@router.post("/clearances/{clearance_id}/decide")
def decide(
    clearance_id: int = Path(..., ge=1), request: DecisionIn = Body(...), user: dict = Depends(_doctor)
) -> dict:
    return clearance_service.decide(user, clearance_id, request)
