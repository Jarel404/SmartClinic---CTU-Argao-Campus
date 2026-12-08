"""In-app notifications. Sending one never breaks the action that caused it."""

import logging

from app.repositories import notification_repository as repo

log = logging.getLogger(__name__)
LIST_LIMIT = 30


def notify(id_number: str | None, message: str, kind: str = "info") -> None:
    if not id_number:
        return
    try:
        repo.add_for_person(id_number, kind, message[:300])
    except Exception:  # noqa: BLE001 - a missed notification must not fail a booking or a document
        log.exception("Could not save a notification")


def notify_role(role: str, message: str, kind: str = "info") -> None:
    try:
        repo.add_for_role(role, kind, message[:300])
    except Exception:  # noqa: BLE001
        log.exception("Could not save a notification")


def _stamp(value) -> str:
    text = value.isoformat() if hasattr(value, "isoformat") else str(value)
    return text if text.endswith("Z") else text + "Z"  # stored in UTC


def list_mine(user: dict) -> dict:
    items = repo.list_for(user["idNumber"], LIST_LIMIT)
    return {
        "unread": repo.count_unread(user["idNumber"]),
        "notifications": [
            {"id": i["id"], "kind": i["kind"], "message": i["message"], "read": i["read"], "createdAt": _stamp(i["created_at"])}
            for i in items
        ],
    }


def unread_count(user: dict) -> dict:
    return {"unread": repo.count_unread(user["idNumber"])}


def mark_read(user: dict, notification_id: int) -> dict:
    repo.mark_read(user["idNumber"], notification_id)
    return unread_count(user)


def mark_all_read(user: dict) -> dict:
    repo.mark_read(user["idNumber"], None)
    return unread_count(user)
