"""Announcements: the secretary posts, everybody can read the ones that are still current."""

import re
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException

from app.models.announcements import AnnouncementIn
from app.repositories import announcement_repository as repo, clinic_repository

MANILA = timezone(timedelta(hours=8))


def _today() -> date:
    return datetime.now(MANILA).date()


def _stamp(value) -> str:
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def _json(item: dict, today: date | None = None) -> dict:
    until = item["showUntil"]
    result = {
        "id": item["id"], "title": item["title"], "message": item["message"],
        "showUntil": until.isoformat() if until else "", "postedAt": _stamp(item["createdAt"]),
    }
    if today is not None:
        result["expired"] = bool(until and until < today)
    return result


def _clean(request: AnnouncementIn) -> tuple[str, str, date | None]:
    title = " ".join(request.title.split())
    message = request.message.strip()
    if not title or not message:
        raise HTTPException(status_code=400, detail="Write a title and the announcement.")
    until = None
    if request.showUntil.strip():
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", request.showUntil.strip()):
            raise HTTPException(status_code=400, detail="Enter the last day like 2026-06-30.")
        try:
            until = date.fromisoformat(request.showUntil.strip())
        except ValueError:
            raise HTTPException(status_code=400, detail="That date does not exist.")
        if until < _today():
            raise HTTPException(status_code=400, detail="The last day can't be in the past.")
    return title, message, until


def list_current() -> dict:
    return {"announcements": [_json(item) for item in repo.list_active(_today())]}


def list_for_staff() -> dict:
    today = _today()
    return {"announcements": [_json(item, today) for item in repo.list_all()]}


def create(user: dict, request: AnnouncementIn) -> dict:
    title, message, until = _clean(request)
    announcement_id = repo.create(title, message, until, user["idNumber"])
    clinic_repository.add_activity(f"Announcement posted: {title}", user["role"], user["idNumber"], category="announcement")
    return _json(repo.get(announcement_id), _today())


def update(user: dict, announcement_id: int, request: AnnouncementIn) -> dict:
    title, message, until = _clean(request)
    if not repo.update(announcement_id, title, message, until):
        raise HTTPException(status_code=404, detail="That announcement was not found.")
    clinic_repository.add_activity(f"Announcement updated: {title}", user["role"], user["idNumber"], category="announcement")
    return _json(repo.get(announcement_id), _today())


def remove(user: dict, announcement_id: int) -> dict:
    existing = repo.get(announcement_id)
    if not existing or not repo.remove(announcement_id):
        raise HTTPException(status_code=404, detail="That announcement was not found.")
    clinic_repository.add_activity(f"Announcement removed: {existing['title']}", user["role"], user["idNumber"], category="announcement")
    return {"ok": True}
