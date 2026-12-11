from fastapi import APIRouter, Body, Depends, HTTPException, Path

from app.api.auth import require_staff
from app.models.doctor_schedule import DoctorAvailabilityIn
from app.services import doctor_schedule_service

router = APIRouter(tags=["Doctor Schedule"])


def _editor(user: dict = Depends(require_staff)) -> dict:
    if user["role"] not in ("admin", "secretary"):
        raise HTTPException(status_code=403, detail="Only the secretary or admin can change the doctor's schedule.")
    return user


@router.get("/doctor-schedule")
def upcoming() -> dict:
    """Public: patients and visitors see when the doctor is on campus."""
    return doctor_schedule_service.list_upcoming()


@router.post("/doctor-schedule", status_code=201)
def add(request: DoctorAvailabilityIn = Body(...), user: dict = Depends(_editor)) -> dict:
    return doctor_schedule_service.create(user, request)


@router.put("/doctor-schedule/{availability_id}")
def edit(availability_id: int = Path(..., ge=1), request: DoctorAvailabilityIn = Body(...), user: dict = Depends(_editor)) -> dict:
    return doctor_schedule_service.update(user, availability_id, request)


@router.delete("/doctor-schedule/{availability_id}")
def remove(availability_id: int = Path(..., ge=1), user: dict = Depends(_editor)) -> dict:
    return doctor_schedule_service.delete(user, availability_id)
