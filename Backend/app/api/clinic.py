from fastapi import APIRouter, Body, Depends, HTTPException, Path

from app.api.auth import require_session, require_staff
from app.models.clinic import (
    BookingCheckIn,
    CompleteVisit,
    ConsultationIn,
    EmailCodeRequest,
    EmailConfirmRequest,
    PhotoUpdate,
    ProfileUpdate,
    StageChange,
    VisitCreate,
    VisitUpdate,
    VitalsIn,
)
from app.services import auth_service, clinic_service
from app.services.auth_service import AuthenticatedSession

router = APIRouter(tags=["Clinic"])


def _only(*roles: str):
    """Allow only these staff roles (everyone else gets 403)."""

    def check(user: dict = Depends(require_staff)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(status_code=403, detail="Your role cannot do this.")
        return user

    return check


def _patient_only(session: AuthenticatedSession = Depends(require_session)) -> dict:
    if session.user["role"] != "user":
        raise HTTPException(status_code=403, detail="Only patients can read their own results.")
    return session.user


@router.get("/clinic/patients/{patient_id}/photo")
def patient_photo(patient_id: int = Path(..., ge=1), user: dict = Depends(require_staff)) -> dict:
    """Profile photo of a patient in today's queue (staff only)."""
    return clinic_service.queue_photo(patient_id)


@router.get("/clinic/people/{id_number}/photo")
def person_photo(
    id_number: str = Path(..., min_length=1, max_length=50),
    user: dict = Depends(_only("secretary", "nurse", "doctor")),
) -> dict:
    """Profile photo of someone with a request, clearance or visit (not for admin, who sees no patient data)."""
    return clinic_service.person_photo(id_number)


@router.get("/clinic/queue")
def queue(user: dict = Depends(require_staff)) -> dict:
    """Today's shared queue. The secretary does not receive clinical records."""
    return clinic_service.get_queue(user)


@router.post("/clinic/visits", status_code=201)
def add_visit(
    request: VisitCreate = Body(...), user: dict = Depends(_only("secretary"))
) -> dict:
    return clinic_service.register_visit(user, request)


@router.post("/clinic/check-in", status_code=201)
def check_in(
    request: BookingCheckIn = Body(...), user: dict = Depends(_only("secretary"))
) -> dict:
    return clinic_service.check_in_booking(user, request)


@router.patch("/clinic/visits/{visit_id}")
def edit_visit(
    visit_id: int = Path(..., ge=1),
    request: VisitUpdate = Body(...),
    user: dict = Depends(_only("secretary")),
) -> dict:
    return clinic_service.edit_visit(user, visit_id, request)


@router.delete("/clinic/visits/{visit_id}")
def remove_visit(
    visit_id: int = Path(..., ge=1), user: dict = Depends(_only("secretary"))
) -> dict:
    return clinic_service.remove_visit(user, visit_id)


@router.post("/clinic/visits/{visit_id}/stage")
def move_visit(
    visit_id: int = Path(..., ge=1),
    request: StageChange = Body(...),
    user: dict = Depends(_only("secretary", "nurse", "doctor")),
) -> dict:
    return clinic_service.change_stage(user, visit_id, request.stage)


@router.post("/clinic/visits/{visit_id}/complete")
def complete_visit(
    visit_id: int = Path(..., ge=1),
    request: CompleteVisit = Body(...),
    user: dict = Depends(_only("nurse")),
) -> dict:
    return clinic_service.complete_visit(user, visit_id, request.outcome, request.note)


@router.post("/clinic/visits/{visit_id}/vitals", status_code=201)
def add_vitals(
    visit_id: int = Path(..., ge=1),
    request: VitalsIn = Body(...),
    user: dict = Depends(_only("nurse")),
) -> dict:
    return clinic_service.record_vitals(user, visit_id, request)


@router.post("/clinic/visits/{visit_id}/consultation", status_code=201)
def add_consultation(
    visit_id: int = Path(..., ge=1),
    request: ConsultationIn = Body(...),
    user: dict = Depends(_only("doctor")),
) -> dict:
    return clinic_service.save_consultation(user, visit_id, request)


@router.get("/me/queue")
def my_queue(user: dict = Depends(_patient_only)) -> dict:
    """Where the patient is in today's line and the estimated wait."""
    return clinic_service.my_queue(user)


@router.get("/me/visits")
def my_visits(user: dict = Depends(_patient_only)) -> dict:
    """A patient's own finished visits (for My Results)."""
    return clinic_service.my_visits(user)


@router.get("/me/profile")
def my_profile(user: dict = Depends(_patient_only)) -> dict:
    return clinic_service.get_profile(user)


@router.patch("/me/profile")
def save_my_profile(
    request: ProfileUpdate = Body(...),
    user: dict = Depends(_patient_only),
) -> dict:
    return {"profile": clinic_service.update_profile(user, request.model_dump())}


@router.patch("/me/profile/photo")
def save_my_photo(
    request: PhotoUpdate = Body(...),
    user: dict = Depends(_patient_only),
) -> dict:
    """Set or remove only the profile picture (the rest of the profile is left alone)."""
    return {"profile": clinic_service.update_photo(user, request.photoUrl)}


@router.post("/me/email/code")
async def send_email_code(
    request: EmailCodeRequest = Body(...),
    user: dict = Depends(_patient_only),
) -> dict:
    """Step 1 of an email change: send a code to the new address."""
    return await auth_service.request_email_change(user, request.email)


@router.post("/me/email/confirm")
async def confirm_email(
    request: EmailConfirmRequest = Body(...),
    user: dict = Depends(_patient_only),
) -> dict:
    """Step 2: the right code saves the new email on the account and on the profile."""
    result = await auth_service.confirm_email_change(user, request.email, request.code)
    clinic_service.sync_profile_email(user, result["email"])
    return result
