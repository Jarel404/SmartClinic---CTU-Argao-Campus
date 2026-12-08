"""Days the clinic doctor is on campus (table dbo.doctor_availability)."""

from contextlib import closing
from datetime import date

import pyodbc
from fastapi import HTTPException

from app.core.database import get_connection

_COLUMNS = "availability_id, avail_date, start_time, end_time, note"


def _as_date(value) -> date:
    return date.fromisoformat(value[:10]) if isinstance(value, str) else value


def _from_row(row) -> dict:
    return {"id": row[0], "date": _as_date(row[1]), "start": row[2], "end": row[3], "note": row[4] or ""}


def _taken() -> HTTPException:
    return HTTPException(status_code=409, detail="The doctor already has a schedule on that date. Edit it instead.")


def list_from(first_day: date) -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"SELECT {_COLUMNS} FROM dbo.doctor_availability WHERE avail_date >= ? ORDER BY avail_date",
            first_day,
        )
        return [_from_row(row) for row in cursor.fetchall()]


def get(availability_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(f"SELECT {_COLUMNS} FROM dbo.doctor_availability WHERE availability_id = ?", availability_id)
        row = cursor.fetchone()
        return _from_row(row) if row else None


def create(day: date, start: str, end: str, note: str, created_by: str) -> int:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    INSERT INTO dbo.doctor_availability (avail_date, start_time, end_time, note, created_by)
                    OUTPUT INSERTED.availability_id
                    VALUES (?, ?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                    """,
                    day, start, end, note or None, created_by,
                )
                return cursor.fetchone()[0]
    except pyodbc.IntegrityError as error:
        raise _taken() from error


def update(availability_id: int, day: date, start: str, end: str, note: str) -> bool:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    "UPDATE dbo.doctor_availability SET avail_date = ?, start_time = ?, end_time = ?, note = ? "
                    "WHERE availability_id = ?",
                    day, start, end, note or None, availability_id,
                )
                return cursor.rowcount > 0
    except pyodbc.IntegrityError as error:
        raise _taken() from error


def delete(availability_id: int) -> bool:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute("DELETE FROM dbo.doctor_availability WHERE availability_id = ?", availability_id)
            return cursor.rowcount > 0
