from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query

from app.api.auth import AuthenticatedSession, optional_session, require_session, require_staff
from app.models.bookings import BookingCreate, BookingUpdate
from app.services.booking_service import (
    cancel_booking,
    cancel_my_booking,
    create_booking,
    get_availability,
    get_booking,
    get_calendar,
    list_services,
    my_bookings,
    reschedule_my_booking,
    search_bookings,
    update_booking,
)

router = APIRouter(tags=["Bookings"])


@router.get("/services")
def services() -> dict:
    """Bookable services for the frontend service cards."""
    return list_services()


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


@router.get("/bookings")
def bookings(
    _staff: dict = Depends(require_staff),
    date: str | None = Query(None, description="Optional date filter: YYYY-MM-DD"),
    service: str | None = Query(
        None, description="Optional service: consultation, referral, or physical"
    ),
    phone: str | None = Query(None, description="Optional patient phone number"),
) -> dict:
    """Example: /api/bookings?date=2026-12-03&service=consultation"""
    return search_bookings(date, service, phone)


@router.post("/bookings", status_code=201)
def book_appointment(
    request: BookingCreate = Body(...),
    session=Depends(optional_session),
) -> dict:
    # Anyone can book. A signed-in patient's ID number is saved with the booking (taken from
    # the session, never from the request) so staff can see that patient's profile photo.
    id_number = session.user["idNumber"] if session and session.user["role"] == "user" else None
    return create_booking(request, id_number)


@router.get("/bookings/{reference}")
def booking_by_reference(
    _staff: dict = Depends(require_staff),
    reference: str = Path(..., description="Booking reference, for example SC-A1B2C3D4"),
) -> dict:
    return get_booking(reference)


@router.patch("/bookings/{reference}")
def reschedule_booking(
    _staff: dict = Depends(require_staff),
    request: BookingUpdate = Body(...),
    reference: str = Path(..., description="Booking reference to update"),
) -> dict:
    return update_booking(reference, request)


@router.delete("/bookings/{reference}")
def cancel(
    _staff: dict = Depends(require_staff),
    reference: str = Path(..., description="Booking reference to cancel"),
) -> dict:
    return cancel_booking(reference)


# ---------------------------------------------------------------- patient's own bookings


def _patient(session: AuthenticatedSession = Depends(require_session)) -> dict:
    if session.user["role"] != "user":
        raise HTTPException(status_code=403, detail="Only patients have their own bookings.")
    return session.user


@router.get("/me/bookings")
def mine(user: dict = Depends(_patient)) -> dict:
    """The signed-in patient's upcoming bookings."""
    return my_bookings(user)


@router.patch("/me/bookings/{reference}")
def reschedule_mine(
    user: dict = Depends(_patient),
    request: BookingUpdate = Body(...),
    reference: str = Path(..., description="Your booking reference"),
) -> dict:
    """Move your own booking to another open date and time (before it starts)."""
    return reschedule_my_booking(user, reference, request)


@router.delete("/me/bookings/{reference}")
def cancel_mine(
    user: dict = Depends(_patient),
    reference: str = Path(..., description="Your booking reference"),
) -> dict:
    """Cancel your own booking (before it starts). The time opens for others."""
    return cancel_my_booking(user, reference)
