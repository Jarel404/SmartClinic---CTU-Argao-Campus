"""Physical examination dates per course (table dbo.exam_schedules)."""

from contextlib import closing
from datetime import date

import pyodbc
from fastapi import HTTPException

from app.core.database import get_connection


def _as_date(value) -> date:
    return date.fromisoformat(value[:10]) if isinstance(value, str) else value


def _from_row(row) -> dict:
    return {"id": row[0], "date": _as_date(row[1]), "course": row[2], "note": row[3] or ""}


def _taken() -> HTTPException:
    return HTTPException(status_code=409, detail="That course already has a schedule on that date.")


def list_schedules() -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT schedule_id, exam_date, course, note FROM dbo.exam_schedules ORDER BY exam_date, course"
        )
        return [_from_row(row) for row in cursor.fetchall()]


def get_schedule(schedule_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT schedule_id, exam_date, course, note FROM dbo.exam_schedules WHERE schedule_id = ?",
            schedule_id,
        )
        row = cursor.fetchone()
        return _from_row(row) if row else None


def create_schedule(exam_date: date, course: str, note: str, created_by: str) -> int:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    INSERT INTO dbo.exam_schedules (exam_date, course, note, created_by)
                    OUTPUT INSERTED.schedule_id
                    VALUES (?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                    """,
                    exam_date, course, note or None, created_by,
                )
                return cursor.fetchone()[0]
    except pyodbc.IntegrityError as error:
        raise _taken() from error


def update_schedule(schedule_id: int, exam_date: date, course: str, note: str) -> bool:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    "UPDATE dbo.exam_schedules SET exam_date = ?, course = ?, note = ? WHERE schedule_id = ?",
                    exam_date, course, note or None, schedule_id,
                )
                return cursor.rowcount > 0
    except pyodbc.IntegrityError as error:
        raise _taken() from error


def delete_schedule(schedule_id: int) -> bool:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute("DELETE FROM dbo.exam_schedules WHERE schedule_id = ?", schedule_id)
            return cursor.rowcount > 0
