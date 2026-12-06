"""Announcements on the home page (table dbo.announcements)."""

from contextlib import closing
from datetime import date

from app.core.database import get_connection

_COLUMNS = "announcement_id, title, body, show_until, created_at"


def _as_date(value):
    if value is None:
        return None
    return date.fromisoformat(value[:10]) if isinstance(value, str) else value


def _from_row(row) -> dict:
    return {"id": row[0], "title": row[1], "message": row[2], "showUntil": _as_date(row[3]), "createdAt": row[4]}


def list_active(today: date, limit: int = 5) -> list[dict]:
    """What visitors see: newest first, not removed and not past its last day."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"SELECT {_COLUMNS} FROM dbo.announcements "
            "WHERE removed_at IS NULL AND (show_until IS NULL OR show_until >= ?) "
            "ORDER BY created_at DESC, announcement_id DESC",
            today,
        )
        return [_from_row(row) for row in cursor.fetchall()][:limit]


def list_all() -> list[dict]:
    """What the secretary manages: everything not removed, including ones that have expired."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"SELECT {_COLUMNS} FROM dbo.announcements WHERE removed_at IS NULL "
            "ORDER BY created_at DESC, announcement_id DESC"
        )
        return [_from_row(row) for row in cursor.fetchall()]


def get(announcement_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"SELECT {_COLUMNS} FROM dbo.announcements WHERE announcement_id = ? AND removed_at IS NULL",
            announcement_id,
        )
        row = cursor.fetchone()
        return _from_row(row) if row else None


def create(title: str, message: str, show_until: date | None, created_by: str) -> int:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                INSERT INTO dbo.announcements (title, body, show_until, created_by)
                OUTPUT INSERTED.announcement_id
                VALUES (?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                """,
                title, message, show_until, created_by,
            )
            return cursor.fetchone()[0]


def update(announcement_id: int, title: str, message: str, show_until: date | None) -> bool:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                "UPDATE dbo.announcements SET title = ?, body = ?, show_until = ? "
                "WHERE announcement_id = ? AND removed_at IS NULL",
                title, message, show_until, announcement_id,
            )
            return cursor.rowcount > 0


def remove(announcement_id: int) -> bool:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                "UPDATE dbo.announcements SET removed_at = SYSUTCDATETIME() "
                "WHERE announcement_id = ? AND removed_at IS NULL",
                announcement_id,
            )
            return cursor.rowcount > 0
