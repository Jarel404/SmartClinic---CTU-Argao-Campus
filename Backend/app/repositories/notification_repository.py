"""In-app notifications (table dbo.notifications)."""

from contextlib import closing

from app.core.database import get_connection


def add_for_person(id_number: str, kind: str, message: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "INSERT INTO dbo.notifications (account_id, kind, message) "
                "SELECT account_id, ?, ? FROM dbo.accounts WHERE id_number = ?",
                kind, message, id_number,
            )


def add_for_role(role: str, kind: str, message: str) -> None:
    """One row for every active account that has this role."""
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "INSERT INTO dbo.notifications (account_id, kind, message) "
                "SELECT account_id, ?, ? FROM dbo.accounts WHERE account_role = ? AND is_active = 1",
                kind, message, role,
            )


def list_for(id_number: str, limit: int) -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT TOP (?) n.notification_id, n.kind, n.message, n.is_read, n.created_at "
            "FROM dbo.notifications n JOIN dbo.accounts a ON a.account_id = n.account_id "
            "WHERE a.id_number = ? ORDER BY n.created_at DESC, n.notification_id DESC",
            limit, id_number,
        )
        return [
            {"id": r[0], "kind": r[1], "message": r[2], "read": bool(r[3]), "created_at": r[4]}
            for r in cursor.fetchall()
        ]


def count_unread(id_number: str) -> int:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT COUNT(*) FROM dbo.notifications n JOIN dbo.accounts a ON a.account_id = n.account_id "
            "WHERE a.id_number = ? AND n.is_read = 0",
            id_number,
        )
        return cursor.fetchone()[0]


def mark_read(id_number: str, notification_id: int | None) -> None:
    """Mark one notification (or all of them when notification_id is None) as read."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            sql = (
                "UPDATE dbo.notifications SET is_read = 1 WHERE is_read = 0 AND account_id = "
                "(SELECT account_id FROM dbo.accounts WHERE id_number = ?)"
            )
            if notification_id is None:
                cursor.execute(sql, id_number)
            else:
                cursor.execute(sql + " AND notification_id = ?", id_number, notification_id)
