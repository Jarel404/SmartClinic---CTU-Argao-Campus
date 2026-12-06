"""Medical clearances (table dbo.medical_clearances)."""

import json
from contextlib import closing

import pyodbc
from fastapi import HTTPException

from app.core.database import get_connection

_SELECT = """
SELECT c.clearance_id, a.id_number, a.full_name, c.school_year, c.course, c.year_level,
       c.requirement_group, c.received, c.nurse_notes, c.status, c.decision, c.remarks,
       c.created_at, c.sent_at, c.decided_at, n.full_name, d.full_name
FROM dbo.medical_clearances c
JOIN dbo.accounts a ON a.account_id = c.patient_id
LEFT JOIN dbo.accounts n ON n.account_id = c.checked_by
LEFT JOIN dbo.accounts d ON d.account_id = c.decided_by
"""


def _from_row(row) -> dict:
    return {
        "id": row[0], "id_number": row[1], "patient_name": row[2], "school_year": row[3],
        "course": row[4] or "", "year_level": row[5] or "", "group": row[6],
        "received": json.loads(row[7] or "[]"), "notes": row[8] or "", "status": row[9],
        "decision": row[10] or "", "remarks": row[11] or "", "created_at": row[12], "sent_at": row[13],
        "decided_at": row[14], "checked_by": row[15] or "", "decided_by": row[16] or "",
    }


def create(id_number: str, school_year: str, course: str, year_level: str, group: str, nurse_id: str) -> int:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    INSERT INTO dbo.medical_clearances (patient_id, school_year, course, year_level, requirement_group, checked_by)
                    OUTPUT INSERTED.clearance_id
                    VALUES ((SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?)), ?, ?, ?, ?,
                            (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                    """,
                    id_number.strip(), school_year, course or None, year_level or None, group, nurse_id,
                )
                return cursor.fetchone()[0]
    except pyodbc.IntegrityError as error:
        raise HTTPException(status_code=409, detail="That student already has a clearance for this school year.") from error


def get(clearance_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(_SELECT + " WHERE c.clearance_id = ?", clearance_id)
        row = cursor.fetchone()
        return _from_row(row) if row else None


def find(id_number: str, school_year: str) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(_SELECT + " WHERE LOWER(a.id_number) = LOWER(?) AND c.school_year = ?", id_number.strip(), school_year)
        row = cursor.fetchone()
        return _from_row(row) if row else None


def list_all() -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(_SELECT + " ORDER BY c.created_at DESC, c.clearance_id DESC")
        return [_from_row(row) for row in cursor.fetchall()]


def list_for_patient(id_number: str) -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            _SELECT + " WHERE LOWER(a.id_number) = LOWER(?) ORDER BY c.created_at DESC, c.clearance_id DESC", id_number.strip()
        )
        return [_from_row(row) for row in cursor.fetchall()]


def save_checklist(clearance_id: int, group: str, received: list[str], notes: str, nurse_id: str) -> bool:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.medical_clearances
                SET requirement_group = ?, received = ?, nurse_notes = ?,
                    checked_by = (SELECT account_id FROM dbo.accounts WHERE id_number = ?)
                WHERE clearance_id = ? AND status = N'screening'
                """,
                group, json.dumps(received), notes or None, nurse_id, clearance_id,
            )
            return cursor.rowcount > 0


def mark_ready(clearance_id: int, now) -> bool:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                "UPDATE dbo.medical_clearances SET status = N'ready', sent_at = ? WHERE clearance_id = ? AND status = N'screening'",
                now, clearance_id,
            )
            return cursor.rowcount > 0


def decide(clearance_id: int, decision: str, remarks: str, doctor_id: str, now) -> bool:
    """Only the first decision counts: the update is refused once the clearance is issued."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.medical_clearances
                SET status = N'issued', decision = ?, remarks = ?, decided_at = ?,
                    decided_by = (SELECT account_id FROM dbo.accounts WHERE id_number = ?)
                WHERE clearance_id = ? AND status = N'ready'
                """,
                decision, remarks or None, now, doctor_id, clearance_id,
            )
            return cursor.rowcount > 0
