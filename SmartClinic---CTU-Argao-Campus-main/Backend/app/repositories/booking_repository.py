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


def list_bookings() -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT booking_reference, service, appointment_date, appointment_time,
              end_time, patient_name, phone, notes, created_at
            FROM dbo.appointments
            """
        )
        rows = cursor.fetchall()

    return [
        {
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
        }
        for row in rows
    ]


def create_booking(booking: dict) -> None:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    INSERT INTO dbo.appointments
                      (booking_reference, service, appointment_date, appointment_time,
                       end_time, patient_name, phone, notes)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    booking["reference"],
                    booking["service"],
                    date.fromisoformat(booking["date"]),
                    time.fromisoformat(booking["time"]),
                    time.fromisoformat(booking["endTime"]),
                    booking["name"],
                    booking["phone"],
                    booking["notes"],
                )
    except pyodbc.IntegrityError as error:
        raise HTTPException(
            status_code=409,
            detail="Sorry, that time was just booked. Choose another.",
        ) from error
