"""Document requests (table dbo.document_requests)."""

from contextlib import closing
from datetime import date

from app.core.database import get_connection

_SELECT = """
    SELECT r.request_id, a.id_number, a.full_name, r.doc_type, r.reason, r.absent_from, r.absent_to,
           r.status, h.full_name, h.account_role, r.response, r.issue_from, r.issue_to, r.referred_to,
           r.remarks, r.created_at, r.handled_at,
           r.attachment_name, r.attachment_size,
           CASE WHEN EXISTS (
               SELECT 1 FROM dbo.visits v JOIN dbo.patients p ON p.patient_id = v.patient_id
               WHERE p.account_id = a.account_id OR LOWER(p.id_number) = LOWER(a.id_number)
           ) THEN 1 ELSE 0 END
    FROM dbo.document_requests r
    JOIN dbo.accounts a ON a.account_id = r.patient_id
    LEFT JOIN dbo.accounts h ON h.account_id = r.handled_by
"""


def _day(value):
    if value is None or isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def _from_row(row) -> dict:
    return {
        "id": row[0], "id_number": row[1], "patient_name": row[2], "type": row[3], "reason": row[4],
        "absent_from": _day(row[5]), "absent_to": _day(row[6]), "status": row[7],
        "handled_by": row[8], "handled_role": row[9], "response": row[10] or "",
        "issue_from": _day(row[11]), "issue_to": _day(row[12]), "referred_to": row[13] or "",
        "remarks": row[14] or "", "created_at": row[15], "handled_at": row[16],
        "file_name": row[17] or "", "file_size": row[18] or 0, "has_visit": bool(row[19]),
    }


def get_request(request_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(_SELECT + " WHERE r.request_id = ?", request_id)
        row = cursor.fetchone()
        return _from_row(row) if row else None


def create_request(id_number: str, doc_type: str, reason: str, absent_from, absent_to) -> int:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                INSERT INTO dbo.document_requests (patient_id, doc_type, reason, absent_from, absent_to)
                OUTPUT INSERTED.request_id
                SELECT account_id, ?, ?, ?, ? FROM dbo.accounts WHERE id_number = ?
                """,
                doc_type, reason, absent_from, absent_to, id_number,
            )
            return cursor.fetchone()[0]


def has_pending(id_number: str, doc_type: str) -> bool:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT COUNT(*) FROM dbo.document_requests r JOIN dbo.accounts a ON a.account_id = r.patient_id
            WHERE a.id_number = ? AND r.doc_type = ? AND r.status = N'pending'
            """,
            id_number, doc_type,
        )
        return cursor.fetchone()[0] > 0


def list_for_patient(id_number: str) -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(_SELECT + " WHERE a.id_number = ? AND r.hidden_by_patient = 0 ORDER BY r.created_at DESC, r.request_id DESC", id_number)
        return [_from_row(row) for row in cursor.fetchall()]


def list_for_staff(types: list[str], status: str | None = None, include_hidden: bool = False) -> list[dict]:
    marks = ", ".join("?" for _ in types)
    sql = _SELECT + f" WHERE r.doc_type IN ({marks})"
    if not include_hidden:
        sql += " AND r.hidden_by_staff = 0"
    params: list = list(types)
    if status:
        sql += " AND r.status = ?"
        params.append(status)
    sql += " ORDER BY r.created_at DESC, r.request_id DESC"
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(sql, *params)
        return [_from_row(row) for row in cursor.fetchmany(300)]


def resolve(request_id: int, status: str, handler_id_number: str, response: str,
            issue_from, issue_to, referred_to: str, remarks: str,
            file_name: str | None = None, file_data: bytes | None = None) -> bool:
    """Only changes a request that is still pending, so two staff can't both answer it."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.document_requests
                SET status = ?, response = ?, issue_from = ?, issue_to = ?, referred_to = ?, remarks = ?,
                    attachment_name = ?, attachment_size = ?, attachment_data = ?,
                    handled_by = (SELECT account_id FROM dbo.accounts WHERE id_number = ?),
                    handled_at = SYSUTCDATETIME()
                WHERE request_id = ? AND status = N'pending'
                """,
                status, response or None, issue_from, issue_to, referred_to or None, remarks or None,
                file_name, len(file_data) if file_data else None, file_data,
                handler_id_number, request_id,
            )
            return cursor.rowcount > 0


def cancel(request_id: int, id_number: str) -> bool:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.document_requests SET status = N'cancelled', handled_at = SYSUTCDATETIME()
                WHERE request_id = ? AND status = N'pending'
                  AND patient_id = (SELECT account_id FROM dbo.accounts WHERE id_number = ?)
                """,
                request_id, id_number,
            )
            return cursor.rowcount > 0


def hide_for_patient(request_id: int, id_number: str) -> bool:
    """The patient clears a finished request from their own list. The row is kept for the clinic."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.document_requests SET hidden_by_patient = 1
                WHERE request_id = ? AND status IN (N'declined', N'cancelled')
                  AND patient_id = (SELECT account_id FROM dbo.accounts WHERE id_number = ?)
                """,
                request_id, id_number,
            )
            return cursor.rowcount > 0


def hide_for_staff(request_id: int) -> bool:
    """Staff clear an answered request from their Requests list. The patient still sees it, and an
    issued document stays in the secretary's Issued documents."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.document_requests SET hidden_by_staff = 1
                WHERE request_id = ? AND status IN (N'issued', N'declined', N'cancelled')
                """,
                request_id,
            )
            return cursor.rowcount > 0


def get_attachment(request_id: int) -> dict | None:
    """The uploaded PDF with what is needed to check who may download it."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT a.id_number, r.doc_type, r.status, r.attachment_name, r.attachment_data
            FROM dbo.document_requests r JOIN dbo.accounts a ON a.account_id = r.patient_id
            WHERE r.request_id = ?
            """,
            request_id,
        )
        row = cursor.fetchone()
        if not row or row[4] is None:
            return None
        return {"id_number": row[0], "type": row[1], "status": row[2], "name": row[3] or "document.pdf", "data": bytes(row[4])}
