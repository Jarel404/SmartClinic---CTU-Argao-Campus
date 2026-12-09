import re
import secrets
import threading
from calendar import monthrange
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException

from app.models.bookings import BookingCreate, BookingService, BookingUpdate
from app.services.notification_service import notify, notify_role
from app.repositories import booking_repository
from app.services import hours_service

SLOT_MINUTES = 30
DAYS_AHEAD = 60
CLOSED_DATES: set[str] = set()
SERVICES = {
    BookingService.consultation: "Consultation and Treatment",
    BookingService.referral: "Referral",
    BookingService.physical: "Physical Examination",
}

_BOOKING_LOCK = threading.Lock()
_MANILA_TIMEZONE = timezone(timedelta(hours=8))


def _manila_now() -> datetime:
    return datetime.now(_MANILA_TIMEZONE)


def _parse_date(value: str) -> date:
    try:
        parsed = date.fromisoformat(value)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid date.")
    if parsed.isoformat() != value:
        raise HTTPException(status_code=400, detail="Invalid date.")
    return parsed


def _to_minutes(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def _to_time(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _time_label(value: str) -> str:
    minutes = _to_minutes(value)
    hour = minutes // 60 % 12 or 12
    return f"{hour}:{minutes % 60:02d} {'AM' if minutes < 720 else 'PM'}"


def _slot_grid(schedule: dict) -> list[str]:
    """Every slot start time that fits inside some opening range (30 minute steps)."""
    starts: set[int] = set()
    for ranges in schedule.values():
        for range_start, range_end in ranges:
            minutes = _to_minutes(range_start)
            while minutes + SLOT_MINUTES <= _to_minutes(range_end):
                starts.add(minutes)
                minutes += SLOT_MINUTES
    return [_to_time(minutes) for minutes in sorted(starts)]


def _day_info(
    value: str, bookings: list[dict] | None = None, schedule: dict | None = None
) -> dict:
    # The opening hours are read from the database (dbo.clinic_hours).
    schedule = hours_service.weekly_ranges() if schedule is None else schedule
    selected_date = _parse_date(value)
    now = _manila_now()
    weekday = (selected_date.weekday() + 1) % 7
    ranges = schedule.get(weekday, ())
    hours = " and ".join(
        f"{_time_label(start)} to {_time_label(end)}" for start, end in ranges
    )

    state = "open"
    message = None
    if value < now.date().isoformat():
        state, message = "past", "That date has already passed."
    elif selected_date > now.date() + timedelta(days=DAYS_AHEAD):
        state, message = "later", f"Bookings open only {DAYS_AHEAD} days ahead."
    elif value in CLOSED_DATES:
        state, message = "closed", "The clinic is closed on this date (holiday or special closure)."
    elif not ranges:
        state = "closed"
        message = (
            "The clinic is closed on Sundays."
            if weekday == 0
            else "The clinic is closed on this day."
        )

    current_bookings = (
        booking_repository.list_bookings(value, value) if bookings is None else bookings
    )
    taken = {
        booking["time"] for booking in current_bookings if booking.get("date") == value
    }
    slots = []
    for time in _slot_grid(schedule):
        start = _to_minutes(time)
        in_hours = any(
            start >= _to_minutes(range_start)
            and start + SLOT_MINUTES <= _to_minutes(range_end)
            for range_start, range_end in ranges
        )
        slot_state = "open"
        if state == "closed" or not in_hours:
            slot_state = "closed"
        elif state != "open":
            slot_state = state
        elif value == now.date().isoformat() and time <= now.strftime("%H:%M"):
            slot_state = "past"
        elif time in taken:
            slot_state = "booked"
        slots.append({"time": time, "status": slot_state})

    open_slots = sum(slot["status"] == "open" for slot in slots)
    if state == "open" and open_slots == 0:
        ended = value == now.date().isoformat() and not any(
            slot["status"] == "booked" for slot in slots
        )
        state = "ended" if ended else "full"
        message = (
            "No more times are available today."
            if value == now.date().isoformat()
            else "This date is fully booked."
        )

    return {
        "date": value,
        "state": state,
        "message": message,
        "hours": hours,
        "open": open_slots,
        "slots": slots,
    }


def get_calendar(month: str) -> dict:
    try:
        parsed_month = datetime.strptime(month, "%Y-%m")
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid month.")
    if parsed_month.strftime("%Y-%m") != month:
        raise HTTPException(status_code=400, detail="Invalid month.")

    year, month_number = parsed_month.year, parsed_month.month
    days = {}
    last_day_number = monthrange(year, month_number)[1]
    bookings = booking_repository.list_bookings(
        date(year, month_number, 1).isoformat(),
        date(year, month_number, last_day_number).isoformat(),
    )
    schedule = hours_service.weekly_ranges()
    for day_number in range(1, last_day_number + 1):
        day = date(year, month_number, day_number).isoformat()
        info = _day_info(day, bookings, schedule)
        days[day] = {"state": info["state"], "open": info["open"]}
    return {"today": _manila_now().date().isoformat(), "days": days}


PHYSICAL_NOT_BOOKABLE = (
    "Physical examinations are not booked online. Come on the date posted for your course."
)


def get_availability(value: str) -> dict:
    _parse_date(value)
    return {**_day_info(value), "slotMinutes": SLOT_MINUTES}


def create_booking(request: BookingCreate, id_number: str | None = None) -> dict:
    try:
        service = BookingService(request.service)
    except ValueError:
        raise HTTPException(
            status_code=400, detail="This service can't be booked online."
        )
    if service is BookingService.physical:
        raise HTTPException(status_code=400, detail=PHYSICAL_NOT_BOOKABLE)

    name = request.name.strip()
    phone = request.phone.strip()
    notes = (request.notes or "").strip()
    digits = re.sub(r"\D", "", phone)
    if len(name) < 2 or len(name) > 80:
        raise HTTPException(status_code=400, detail="Enter your name.")
    if not re.fullmatch(r"\+?[\d\s-]+", phone) or not 7 <= len(digits) <= 15:
        raise HTTPException(status_code=400, detail="Enter a valid phone number.")
    if len(notes) > 300:
        raise HTTPException(status_code=400, detail="Keep notes under 300 characters.")
    _parse_date(request.date)

    with _BOOKING_LOCK:
        day_bookings = booking_repository.list_bookings(request.date, request.date)
        day = _day_info(request.date, day_bookings)
        slot = next(
            (item for item in day["slots"] if item["time"] == request.time), None
        )
        if not slot or slot["status"] == "closed":
            raise HTTPException(
                status_code=409,
                detail="The clinic is closed at that date and time.",
            )
        if slot["status"] == "booked":
            raise HTTPException(
                status_code=409,
                detail="Sorry, that time was just booked. Choose another.",
            )
        if slot["status"] != "open":
            raise HTTPException(status_code=409, detail="That time is no longer available.")

        today = _manila_now().date().isoformat()
        same_number = [
            booking
            for booking in booking_repository.list_bookings(start_date=today)
            if booking.get("date", "") >= today
            and re.sub(r"\D", "", booking.get("phone", "")) == digits
        ]
        if len(same_number) >= 2:
            raise HTTPException(
                status_code=429,
                detail="This number already has two upcoming bookings. Contact the clinic for more.",
            )

        start_minutes = _to_minutes(request.time)
        booking = {
            "reference": f"SC-{secrets.token_hex(4).upper()}",
            "service": service.value,
            "serviceName": SERVICES[service],
            "date": request.date,
            "time": request.time,
            "endTime": _to_time(start_minutes + SLOT_MINUTES),
            "name": name,
            "phone": phone,
            "notes": notes,
            "idNumber": id_number or "",
            "status": "booked",
            "createdAt": (
                datetime.now(timezone.utc)
                .isoformat(timespec="milliseconds")
                .replace("+00:00", "Z")
            ),
        }
        # The database's unique (date, time) rule is the final guard against
        # two people taking the same slot, and turns a clash into a 409.
        booking_repository.create_booking(booking)
    label = f"{booking['serviceName']} on {booking['date']} at {_time_label(booking['time'])}"
    notify(booking["idNumber"], f"Your booking is confirmed: {label}.", "booking")
    notify_role("secretary", f"New booking from {name}: {label}", "booking")
    return booking


# ---------------------------------------------------------------------------
# Booking lookup and management (query + path parameter routes)
# ---------------------------------------------------------------------------


def list_services() -> dict:
    """Services the booking page is allowed to offer."""
    return {
        "slotMinutes": SLOT_MINUTES,
        "services": [
            {"id": service.value, "name": name}
            for service, name in SERVICES.items()
        ],
    }


def get_booking(reference: str) -> dict:
    booking = booking_repository.get_booking(reference)
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found.")
    return booking


def search_bookings(
    date_value: str | None = None,
    service_value: str | None = None,
    phone: str | None = None,
) -> dict:
    """Filter bookings with optional query parameters."""
    if date_value:
        _parse_date(date_value)

    service = None
    if service_value:
        try:
            service = BookingService(service_value)
        except ValueError:
            raise HTTPException(status_code=400, detail="Unknown service.")

    digits = re.sub(r"\D", "", phone or "")
    if phone and not digits:
        raise HTTPException(status_code=400, detail="Enter a valid phone number.")

    matches = []
    candidates = (
        booking_repository.list_bookings(date_value, date_value)
        if date_value
        else booking_repository.list_bookings()
    )
    for booking in candidates:
        if date_value and booking.get("date") != date_value:
            continue
        if service and booking.get("service") != service.value:
            continue
        if phone and re.sub(r"\D", "", booking.get("phone", "")) != digits:
            continue
        matches.append(booking)

    matches.sort(key=lambda item: (item.get("date", ""), item.get("time", "")))
    return {"count": len(matches), "bookings": matches}


def update_booking(reference: str, request: BookingUpdate) -> dict:
    """Reschedule a booking or edit its service/notes."""
    changes = request.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=400, detail="No changes supplied.")

    with _BOOKING_LOCK:
        booking = booking_repository.get_booking(reference)
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if booking.get("status", "booked") != "booked":
            raise HTTPException(
                status_code=409,
                detail="This booking was already checked in, so it can't be changed.",
            )

        service = BookingService(booking["service"])
        if "service" in changes:
            try:
                service = BookingService(changes["service"])
            except ValueError:
                raise HTTPException(
                    status_code=400, detail="This service can't be booked online."
                )
            if service is BookingService.physical and booking["service"] != "physical":
                raise HTTPException(status_code=400, detail=PHYSICAL_NOT_BOOKABLE)

        new_date = changes.get("date", booking["date"])
        new_time = changes.get("time", booking["time"])
        _parse_date(new_date)

        # Leave this booking out while checking the slot, so keeping the same
        # date/time does not look like a double booking.
        other_bookings = [
            item
            for item in booking_repository.list_bookings(new_date, new_date)
            if item["reference"] != booking["reference"]
        ]
        day = _day_info(new_date, other_bookings)
        slot = next(
            (item for item in day["slots"] if item["time"] == new_time), None
        )
        if not slot or slot["status"] == "closed":
            raise HTTPException(
                status_code=409,
                detail="The clinic is closed at that date and time.",
            )
        if slot["status"] == "booked":
            raise HTTPException(
                status_code=409,
                detail="Sorry, that time was just booked. Choose another.",
            )
        if slot["status"] != "open":
            raise HTTPException(status_code=409, detail="That time is no longer available.")

        booking["service"] = service.value
        booking["serviceName"] = SERVICES[service]
        booking["date"] = new_date
        booking["time"] = new_time
        booking["endTime"] = _to_time(_to_minutes(new_time) + SLOT_MINUTES)
        if "notes" in changes:
            booking["notes"] = (changes["notes"] or "").strip()

        booking_repository.update_booking(booking["reference"], booking)
    return booking


def cancel_booking(reference: str) -> dict:
    """Cancel by removing the booking, which opens the slot again."""
    with _BOOKING_LOCK:
        booking = booking_repository.get_booking(reference)
        if not booking:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if booking.get("status", "booked") != "booked":
            raise HTTPException(
                status_code=409,
                detail="This booking was already checked in, so it can't be changed.",
            )
        booking_repository.delete_booking(booking["reference"])
    notify(booking.get("idNumber"), f"Your booking on {booking['date']} at {_time_label(booking['time'])} was cancelled.", "booking")
    return {"message": "Booking cancelled.", "reference": booking["reference"]}


# ---------------------------------------------------------------------------
# A patient's own bookings (only those made while signed in carry their ID number)
# ---------------------------------------------------------------------------


def _is_mine(booking: dict, user: dict) -> bool:
    return bool(booking.get("idNumber")) and booking["idNumber"].casefold() == user["idNumber"].casefold()


def _can_change(booking: dict) -> bool:
    """Still waiting (not checked in) and its time has not started yet."""
    starts = f"{booking['date']} {booking['time']}"
    return booking.get("status", "booked") == "booked" and starts > _manila_now().strftime("%Y-%m-%d %H:%M")


def _own_booking(reference: str, user: dict) -> dict:
    booking = booking_repository.get_booking(reference)
    if not booking or not _is_mine(booking, user):
        # The same answer whether it does not exist or belongs to someone else.
        raise HTTPException(status_code=404, detail="Booking not found.")
    if not _can_change(booking):
        raise HTTPException(
            status_code=409,
            detail="This booking has already started or was checked in, so it can't be changed online. Please contact the clinic.",
        )
    return booking


def my_bookings(user: dict) -> dict:
    """The signed-in patient's upcoming bookings, soonest first."""
    today = _manila_now().date().isoformat()
    mine = [
        {**booking, "canChange": _can_change(booking)}
        for booking in booking_repository.list_bookings(start_date=today)
        if booking.get("date", "") >= today and _is_mine(booking, user)
    ]
    mine.sort(key=lambda item: (item["date"], item["time"]))
    return {"bookings": mine}


def reschedule_my_booking(user: dict, reference: str, request: BookingUpdate) -> dict:
    """A patient moves their own booking to another open date and time."""
    before = _own_booking(reference, user)
    if request.service is not None and request.service != before["service"]:
        raise HTTPException(
            status_code=400,
            detail="To change the service, cancel this booking and book the new service.",
        )
    booking = update_booking(before["reference"], request)
    old = f"{before['date']} at {_time_label(before['time'])}"
    new = f"{booking['date']} at {_time_label(booking['time'])}"
    if old != new:
        notify(booking["idNumber"], f"Your {booking['serviceName']} booking was moved to {new}.", "booking")
        notify_role("secretary", f"{booking['name']} moved their booking from {old} to {new}.", "booking")
    return booking


def cancel_my_booking(user: dict, reference: str) -> dict:
    """A patient cancels their own booking, which frees the slot for someone else."""
    booking = _own_booking(reference, user)
    result = cancel_booking(booking["reference"])
    notify_role(
        "secretary",
        f"{booking['name']} cancelled their booking on {booking['date']} at {_time_label(booking['time'])}.",
        "booking",
    )
    return result
