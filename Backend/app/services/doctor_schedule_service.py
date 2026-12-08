"""When the clinic doctor is on campus. The secretary posts the days, everyone can read them."""

import re
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException

from app.models.doctor_schedule import DoctorAvailabilityIn
from app.repositories import clinic_repository, doctor_schedule_repository as repo
from app.services.notification_service import notify_role

MAX_NOTE = 200


def _today() -> date:
    return (datetime.now(timezone.utc) + timedelta(hours=8)).date()  # clinic time (Philippines)


def _json(item: dict) -> dict:
    return {"id": item["id"], "date": item["date"].isoformat(), "startTime": item["start"], "endTime": item["end"], "note": item["note"]}


def _time(text: str, label: str) -> str:
    match = re.fullmatch(r"(\d{1,2}):(\d{2})", text.strip())
    if not match or int(match.group(1)) > 23 or int(match.group(2)) > 59:
        raise HTTPException(status_code=400, detail=f"{label}: enter a time like 09:00.")
    return f"{int(match.group(1)):02d}:{match.group(2)}"


def _clean(request: DoctorAvailabilityIn) -> tuple[date, str, str, str]:
    try:
        day = date.fromisoformat(request.date)
    except ValueError:
        raise HTTPException(status_code=400, detail="Enter a real date like 2026-12-15.")
    if day < _today():
        raise HTTPException(status_code=400, detail="That date has already passed.")
    start, end = _time(request.startTime, "Start time"), _time(request.endTime, "End time")
    if end <= start:
        raise HTTPException(status_code=400, detail="The end time must be after the start time.")
    return day, start, end, " ".join(request.note.split())[:MAX_NOTE]


def _label(day: date, start: str, end: str) -> str:
    return f"{day.strftime('%b')} {day.day} ({start}-{end})"


def list_upcoming() -> dict:
    return {"today": _today().isoformat(), "schedules": [_json(item) for item in repo.list_from(_today())]}


def create(user: dict, request: DoctorAvailabilityIn) -> dict:
    day, start, end, note = _clean(request)
    item = repo.get(repo.create(day, start, end, note, user["idNumber"]))
    clinic_repository.add_activity(f"Doctor schedule added: {_label(day, start, end)}", user["role"], user["idNumber"], category="schedule")
    notify_role("doctor", f"The secretary scheduled you on campus: {_label(day, start, end)}", "schedule")
    return _json(item)


def update(user: dict, availability_id: int, request: DoctorAvailabilityIn) -> dict:
    day, start, end, note = _clean(request)
    if not repo.update(availability_id, day, start, end, note):
        raise HTTPException(status_code=404, detail="That schedule was not found.")
    clinic_repository.add_activity(f"Doctor schedule changed: {_label(day, start, end)}", user["role"], user["idNumber"], category="schedule")
    notify_role("doctor", f"Your campus schedule changed: {_label(day, start, end)}", "schedule")
    return _json(repo.get(availability_id))


def delete(user: dict, availability_id: int) -> dict:
    existing = repo.get(availability_id)
    if not existing or not repo.delete(availability_id):
        raise HTTPException(status_code=404, detail="That schedule was not found.")
    label = _label(existing["date"], existing["start"], existing["end"])
    clinic_repository.add_activity(f"Doctor schedule removed: {label}", user["role"], user["idNumber"], category="schedule")
    notify_role("doctor", f"Your campus schedule on {label} was cancelled", "schedule")
    return {"ok": True}
