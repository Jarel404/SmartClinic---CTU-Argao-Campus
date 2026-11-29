from fastapi import APIRouter, Body, Path, Query

from app.models.bookings import BookingCreate
from app.services.booking_service import (
    create_booking,
    get_availability,
    get_calendar,
)

router = APIRouter()


@router.get("/calendar")
def calendar(month: str = Query(..., description="Month in YYYY-MM format")) -> dict:
    return get_calendar(month)


@router.get("/availability")
def availability(date: str = Query(..., description="Date in YYYY-MM-DD format")) -> dict:
    return get_availability(date)


@router.get("/availability/{date}")
def availability_by_path(
    date: str = Path(..., description="Date in YYYY-MM-DD format"),
) -> dict:
    return get_availability(date)


@router.post("/bookings", status_code=201)
def book_appointment(request: BookingCreate = Body(...)) -> dict:
    return create_booking(request)
