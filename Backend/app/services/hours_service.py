"""Clinic opening hours: read them for the booking page, let staff change them."""

import re

from fastapi import HTTPException

from app.models.hours import HoursUpdate
from app.repositories import hours_repository


def _minutes(value: str) -> int:
    return int(value[:2]) * 60 + int(value[3:5])


def get_hours() -> dict:
    """Sessions grouped like the screens show them: one entry per label and time range."""
    grouped: dict[tuple, dict] = {}
    for row in hours_repository.list_sessions():
        key = (row["label"], row["open"], row["close"])
        entry = grouped.setdefault(
            key, {"label": row["label"], "days": [], "open": row["open"], "close": row["close"]}
        )
        entry["days"].append(row["day"])
    sessions = sorted(grouped.values(), key=lambda s: (s["days"][0], s["open"]))
    return {"sessions": sessions}


def weekly_ranges() -> dict[int, tuple[tuple[str, str], ...]]:
    """weekday (0 = Sunday) -> opening ranges, used by the booking rules."""
    ranges: dict[int, list[tuple[str, str]]] = {}
    for row in hours_repository.list_sessions():
        ranges.setdefault(row["day"], []).append((row["open"], row["close"]))
    return {day: tuple(sorted(items)) for day, items in ranges.items()}


def save_hours(request: HoursUpdate) -> dict:
    rows: list[dict] = []
    for session in request.sessions:
        label = session.label.strip()
        if not label:
            raise HTTPException(status_code=400, detail="Each session needs a name.")
        for value in (session.open, session.close):
            if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", value):
                raise HTTPException(status_code=400, detail=f"{label}: enter times like 08:00.")
        if _minutes(session.close) <= _minutes(session.open):
            raise HTTPException(
                status_code=400, detail=f"{label}: closing time must be later than opening time."
            )
        if any(day < 0 or day > 6 for day in session.days) or len(set(session.days)) != len(session.days):
            raise HTTPException(status_code=400, detail=f"{label}: choose each day of the week once.")
        for day in session.days:
            rows.append({"label": label, "day": day, "open": session.open, "close": session.close})

    by_day: dict[int, list[dict]] = {}
    for row in rows:
        by_day.setdefault(row["day"], []).append(row)
    for items in by_day.values():
        items.sort(key=lambda r: r["open"])
        for earlier, later in zip(items, items[1:]):
            if _minutes(later["open"]) < _minutes(earlier["close"]):
                raise HTTPException(
                    status_code=400,
                    detail=f"{earlier['label']} and {later['label']} overlap on the same day.",
                )

    hours_repository.replace_sessions(rows)
    return get_hours()
