"""Clinic opening hours stored in SQL Server (table dbo.clinic_hours).

One row per day and session, for example Monday 08:00 to 17:00 labelled "Weekdays".
"""

from contextlib import closing

from app.core.database import get_connection


def _clock(value) -> str:
    return value[:5] if isinstance(value, str) else value.strftime("%H:%M")


def list_sessions() -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT label, day_of_week, open_time, close_time
            FROM dbo.clinic_hours
            ORDER BY day_of_week, open_time
            """
        )
        return [
            {"label": row[0], "day": row[1], "open": _clock(row[2]), "close": _clock(row[3])}
            for row in cursor.fetchall()
        ]


def replace_sessions(rows: list[dict]) -> None:
    """Saves the whole schedule in one transaction (all of it or none of it)."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute("DELETE FROM dbo.clinic_hours")
            for row in rows:
                cursor.execute(
                    "INSERT INTO dbo.clinic_hours (label, day_of_week, open_time, close_time) VALUES (?, ?, ?, ?)",
                    row["label"],
                    row["day"],
                    row["open"],
                    row["close"],
                )
