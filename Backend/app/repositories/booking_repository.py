"""Booking data stored in SQL Server (table dbo.appointments).

Every function opens its own short connection through get_connection().
The unique rule on (appointment_date, appointment_time) in the database is what
stops two people from taking the same slot, even if two requests arrive together.
"""

from contextlib import closing
from datetime import date, time

import pyodbc
from fastapi import HTTPException

from app.core.database import get_connection

SERVICE_NAMES = {
    "consultation": "Consultation and Treatment",
    "referral": "Referral",
    "physical": "Physical Examination",
}

_COLUMNS = """
    booking_reference, service, appointment_date, appointment_time,
    end_time, patient_name, phone, notes, created_at, status, id_number
"""


def _booking_from_row(row: pyodbc.Row) -> dict:
    return {
        "reference": row[0],
        "service": row[1],
        "serviceName": SERVICE_NAMES[row[1]],
        "date": row[2].isoformat(),
        "time": row[3].strftime("%H:%M"),
        "endTime": row[4].strftime("%H:%M"),
        "name": row[5],
        "phone": row[6],
        "notes": row[7] or "",
        "createdAt": row[8].isoformat(timespec="milliseconds") + "Z",
        "status": row[9],
        "idNumber": row[10] or "",
    }


def _slot_taken() -> HTTPException:
    return HTTPException(
        status_code=409,
        detail="Sorry, that time was just booked. Choose another.",
    )


def list_bookings(start_date: str | None = None, end_date: str | None = None) -> list[dict]:
    """All bookings, or only those between two YYYY-MM-DD dates (inclusive)."""
    clauses: list[str] = []
    params: list[date] = []
    if start_date:
        clauses.append("appointment_date >= ?")
        params.append(date.fromisoformat(start_date))
    if end_date:
        clauses.append("appointment_date <= ?")
        params.append(date.fromisoformat(end_date))
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"SELECT {_COLUMNS} FROM dbo.appointments {where} "
            "ORDER BY appointment_date, appointment_time",
            *params,
        )
        return [_booking_from_row(row) for row in cursor.fetchall()]


def get_booking(reference: str) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"SELECT {_COLUMNS} FROM dbo.appointments WHERE booking_reference = ?",
            reference.strip().upper(),
        )
        row = cursor.fetchone()
        return _booking_from_row(row) if row else None


def create_booking(booking: dict) -> None:
    try:
        with closing(get_connection()) as connection:
            with connection:
                connection.cursor().execute(
                    """
                    INSERT INTO dbo.appointments
                      (booking_reference, service, appointment_date, appointment_time,
                       end_time, patient_name, phone, notes, id_number)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    booking["reference"],
                    booking["service"],
                    date.fromisoformat(booking["date"]),
                    time.fromisoformat(booking["time"]),
                    time.fromisoformat(booking["endTime"]),
                    booking["name"],
                    booking["phone"],
                    booking["notes"],
                    booking.get("idNumber") or None,
                )
    except pyodbc.IntegrityError as error:
        raise _slot_taken() from error


def update_booking(reference: str, booking: dict) -> None:
    """Save a rescheduled booking (service, date, time, end time and notes)."""
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    UPDATE dbo.appointments
                    SET service = ?, appointment_date = ?, appointment_time = ?,
                        end_time = ?, notes = ?
                    WHERE booking_reference = ?
                    """,
                    booking["service"],
                    date.fromisoformat(booking["date"]),
                    time.fromisoformat(booking["time"]),
                    time.fromisoformat(booking["endTime"]),
                    booking["notes"],
                    reference.strip().upper(),
                )
                if cursor.rowcount == 0:
                    raise HTTPException(status_code=404, detail="Booking not found.")
    except pyodbc.IntegrityError as error:
        raise _slot_taken() from error


def delete_booking(reference: str) -> bool:
    """Remove a booking, which opens its slot again. False if it did not exist."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                "DELETE FROM dbo.appointments WHERE booking_reference = ?",
                reference.strip().upper(),
            )
            return cursor.rowcount > 0
