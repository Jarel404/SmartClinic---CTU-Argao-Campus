import re
import secrets
import threading
from calendar import monthrange
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException

from app.models.bookings import BookingCreate, BookingService
from app.repositories import booking_repository

SLOT_MINUTES = 30
DAYS_AHEAD = 60
CLOSED_DATES: set[str] = set()
SCHEDULE = {
    1: (("08:00", "17:00"), ("18:00", "21:00")),
    2: (("08:00", "17:00"), ("18:00", "21:00")),
    3: (("08:00", "17:00"), ("18:00", "21:00")),
    4: (("08:00", "17:00"), ("18:00", "21:00")),
    5: (("08:00", "17:00"), ("18:00", "21:00")),
    6: (("08:00", "12:00"), ("13:00", "17:00")),
}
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


def _validate_time(value: str) -> None:
    try:
        datetime.strptime(value, "%H:%M")
    except ValueError as error:
        raise HTTPException(status_code=400, detail="Invalid time.") from error


def _to_minutes(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def _to_time(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _time_label(value: str) -> str:
    minutes = _to_minutes(value)
    hour = minutes // 60 % 12 or 12
    return f"{hour}:{minutes % 60:02d} {'AM' if minutes < 720 else 'PM'}"


_all_ranges = [time_range for ranges in SCHEDULE.values() for time_range in ranges]
_first = min(_to_minutes(start) for start, _ in _all_ranges)
_last = max(_to_minutes(end) for _, end in _all_ranges)
_slot_grid = [
    _to_time(minutes)
    for minutes in range(_first, _last - SLOT_MINUTES + 1, SLOT_MINUTES)
]


def _day_info(value: str, bookings: list[dict] | None = None) -> dict:
    selected_date = _parse_date(value)
    now = _manila_now()
    weekday = (selected_date.weekday() + 1) % 7
    ranges = SCHEDULE.get(weekday, ())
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

    current_bookings = booking_repository.list_bookings() if bookings is None else bookings
    taken = {
        booking["time"] for booking in current_bookings if booking.get("date") == value
    }
    slots = []
    for time in _slot_grid:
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
    bookings = booking_repository.list_bookings()
    for day_number in range(1, monthrange(year, month_number)[1] + 1):
        day = date(year, month_number, day_number).isoformat()
        info = _day_info(day, bookings)
        days[day] = {"state": info["state"], "open": info["open"]}
    return {"today": _manila_now().date().isoformat(), "days": days}


def get_availability(value: str) -> dict:
    _parse_date(value)
    return {**_day_info(value), "slotMinutes": SLOT_MINUTES}


def create_booking(request: BookingCreate) -> dict:
    try:
        service = BookingService(request.service)
    except ValueError:
        raise HTTPException(
            status_code=400, detail="This service can't be booked online."
        )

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
    _validate_time(request.time)

    with _BOOKING_LOCK:
        bookings = booking_repository.list_bookings()
        day = _day_info(request.date, bookings)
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
            for booking in bookings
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
            "createdAt": (
                datetime.now(timezone.utc)
                .isoformat(timespec="milliseconds")
                .replace("+00:00", "Z")
            ),
        }
        booking_repository.create_booking(booking)
    return booking
