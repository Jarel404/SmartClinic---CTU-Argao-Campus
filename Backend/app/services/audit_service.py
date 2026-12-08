"""Audit log: who did what, and when. Logging never breaks the action being logged.

Events are rows in dbo.activity_log. Each has a category so the admin screen can filter, and the
security categories (logins, account changes) stay out of the dashboards' "recent activity" feed.
"""

import logging
from datetime import date, datetime, timedelta

from fastapi import HTTPException

from app.repositories import clinic_repository as repo

log = logging.getLogger(__name__)

CATEGORIES = {
    "login": "Logins", "account": "Accounts", "document": "Documents", "clearance": "Clearances",
    "queue": "Queue and visits", "booking": "Bookings", "inventory": "Medicines",
    "schedule": "Schedules", "announcement": "Announcements", "activity": "Other",
}
SECURITY_CATEGORIES = ("login", "account")
PAGE = 50
CLINIC_OFFSET = timedelta(hours=8)


def record(text: str, role: str, id_number: str | None, category: str) -> None:
    try:
        repo.add_activity(text, role, id_number, category)
    except Exception:  # noqa: BLE001 - a missed log line must not fail a login or a document
        log.exception("Could not write an audit entry")


def _stamp(value) -> str:
    text = value.isoformat() if hasattr(value, "isoformat") else str(value)
    return text if text.endswith("Z") else text + "Z"  # stored in UTC


def search(category: str, role: str, query: str, first_day: str, last_day: str, before: int | None) -> dict:
    if category and category not in CATEGORIES:
        raise HTTPException(status_code=400, detail="Unknown category.")
    since = until = None
    try:  # the clinic's days are Philippine days (UTC+8); the log is stored in UTC
        if first_day:
            since = datetime.combine(date.fromisoformat(first_day), datetime.min.time()) - CLINIC_OFFSET
        if last_day:
            until = datetime.combine(date.fromisoformat(last_day) + timedelta(days=1), datetime.min.time()) - CLINIC_OFFSET
    except ValueError:
        raise HTTPException(status_code=400, detail="Use dates like 2026-12-08.")
    rows = repo.search_audit(category, role, query.strip()[:80], since, until, before, PAGE + 1)
    more = len(rows) > PAGE
    rows = rows[:PAGE]
    return {
        "entries": [
            {"id": r["log_id"], "text": r["text"], "category": r["category"], "role": r["role"],
             "actorName": r["actor_name"], "actorId": r["actor_id"], "at": _stamp(r["created_at"])}
            for r in rows
        ],
        "hasMore": more,
        "categories": CATEGORIES,
    }
