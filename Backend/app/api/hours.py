from fastapi import APIRouter, Body, Depends, HTTPException

from app.api.auth import require_staff
from app.models.hours import HoursUpdate
from app.services import hours_service

router = APIRouter(tags=["Clinic Hours"])


@router.get("/hours")
def hours() -> dict:
    """Public: the booking page and the home page read the clinic hours here."""
    return hours_service.get_hours()


@router.put("/hours")
def update_hours(request: HoursUpdate = Body(...), user: dict = Depends(require_staff)) -> dict:
    if user["role"] not in ("admin", "secretary"):
        raise HTTPException(status_code=403, detail="Only the admin or secretary can change the hours.")
    return hours_service.save_hours(request)
