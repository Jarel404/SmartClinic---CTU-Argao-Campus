"""Medicine inventory in SQL Server: dbo.medicines, dbo.stock_movements and the
dispensing of dbo.prescriptions.

Stock is only ever changed together with a stock_movements row, in one
transaction, so the movement history always explains the stock number.
"""

from contextlib import closing
from datetime import date, datetime, timezone

import pyodbc
from fastapi import HTTPException

from app.core.database import get_connection

_COLUMNS = "medicine_id, name, unit, stock_quantity, reorder_level, expiry_date, is_active"


def _as_date(value) -> date | None:
    if value is None:
        return None
    return date.fromisoformat(value[:10]) if isinstance(value, str) else value


def _as_datetime(value) -> datetime:
    return datetime.fromisoformat(value) if isinstance(value, str) else value


def _medicine_from_row(row) -> dict:
    return {
        "medicine_id": row[0],
        "name": row[1],
        "unit": row[2],
        "stock": row[3],
        "reorder_level": row[4],
        "expiry": _as_date(row[5]),
        "is_active": bool(row[6]),
    }


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _name_taken() -> HTTPException:
    return HTTPException(status_code=409, detail="A medicine with that name already exists.")


def list_medicines(include_inactive: bool = False) -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"""
            SELECT {_COLUMNS} FROM dbo.medicines
            WHERE removed_at IS NULL AND (is_active = 1 OR ? = 1)
            ORDER BY name
            """,
            1 if include_inactive else 0,
        )
        return [_medicine_from_row(row) for row in cursor.fetchall()]


def get_medicine(medicine_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(f"SELECT {_COLUMNS} FROM dbo.medicines WHERE medicine_id = ? AND removed_at IS NULL", medicine_id)
        row = cursor.fetchone()
        return _medicine_from_row(row) if row else None


def create_medicine(
    name: str, unit: str, stock: int, reorder_level: int, expiry: date | None, created_by: str
) -> int:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    INSERT INTO dbo.medicines (name, unit, stock_quantity, reorder_level, expiry_date)
                    OUTPUT INSERTED.medicine_id
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    name, unit, stock, reorder_level, expiry,
                )
                medicine_id = cursor.fetchone()[0]
                if stock > 0:
                    cursor.execute(
                        """
                        INSERT INTO dbo.stock_movements (medicine_id, change_quantity, reason, created_by)
                        VALUES (?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                        """,
                        medicine_id, stock, "Opening stock", created_by,
                    )
                return medicine_id
    except pyodbc.IntegrityError as error:
        raise _name_taken() from error


def update_medicine(
    medicine_id: int, name: str, unit: str, reorder_level: int, expiry: date | None, is_active: bool
) -> None:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    UPDATE dbo.medicines
                    SET name = ?, unit = ?, reorder_level = ?, expiry_date = ?, is_active = ?, updated_at = ?
                    WHERE medicine_id = ?
                    """,
                    name, unit, reorder_level, expiry, 1 if is_active else 0, _now(), medicine_id,
                )
                if cursor.rowcount == 0:
                    raise HTTPException(status_code=404, detail="Medicine not found.")
    except pyodbc.IntegrityError as error:
        raise _name_taken() from error


def remove_medicine(medicine_id: int) -> bool:
    """Takes a medicine off every list. Past prescriptions and stock history keep pointing at it.

    The name is changed to free it, because medicine names are unique.
    """
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.medicines
                SET removed_at = ?, is_active = 0, updated_at = ?,
                    name = SUBSTRING(name, 1, 90) + N' [removed #' + CAST(medicine_id AS NVARCHAR(12)) + N']'
                WHERE medicine_id = ? AND removed_at IS NULL
                """,
                _now(), _now(), medicine_id,
            )
            return cursor.rowcount > 0


def restock(medicine_id: int, quantity: int, expiry: date | None, reason: str, created_by: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.medicines
                SET stock_quantity = stock_quantity + ?, expiry_date = COALESCE(?, expiry_date), updated_at = ?
                WHERE medicine_id = ? AND is_active = 1
                """,
                quantity, expiry, _now(), medicine_id,
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Medicine not found.")
            cursor.execute(
                """
                INSERT INTO dbo.stock_movements (medicine_id, change_quantity, reason, created_by)
                VALUES (?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                """,
                medicine_id, quantity, reason, created_by,
            )


def list_movements(limit: int = 30) -> list[dict]:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT m.movement_id, d.name, d.unit, m.change_quantity, m.reason, m.created_at, a.full_name
            FROM dbo.stock_movements m
            JOIN dbo.medicines d ON d.medicine_id = m.medicine_id
            LEFT JOIN dbo.accounts a ON a.account_id = m.created_by
            ORDER BY m.created_at DESC, m.movement_id DESC
            """
        )
        return [
            {
                "movement_id": row[0], "medicine": row[1], "unit": row[2], "change": row[3],
                "reason": row[4], "created_at": _as_datetime(row[5]), "by": row[6] or "",
            }
            for row in cursor.fetchmany(limit)
        ]


# ---------------------------------------------------------------- dispensing


def list_prescriptions_for_day(visit_date: str) -> list[dict]:
    """Prescriptions written for today's visits, with the stock that is left."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT r.prescription_id, v.visit_id, p.full_name, r.instructions, r.quantity, r.dispensed,
                   m.medicine_id, m.name, m.unit, m.stock_quantity, m.expiry_date, m.is_active
            FROM dbo.prescriptions r
            JOIN dbo.consultations c ON c.consultation_id = r.consultation_id
            JOIN dbo.visits v ON v.visit_id = c.visit_id
            JOIN dbo.patients p ON p.patient_id = v.patient_id
            LEFT JOIN dbo.medicines m ON m.medicine_id = r.medicine_id
            WHERE v.visit_date = ?
            ORDER BY r.dispensed, c.created_at, r.prescription_id
            """,
            visit_date,
        )
        return [
            {
                "prescription_id": row[0], "visit_id": row[1], "patient": row[2],
                "instructions": row[3], "quantity": row[4], "dispensed": bool(row[5]),
                "medicine_id": row[6], "medicine": row[7], "unit": row[8], "stock": row[9],
                "expiry": _as_date(row[10]), "medicine_active": None if row[11] is None else bool(row[11]),
            }
            for row in cursor.fetchall()
        ]


def dispense(prescription_id: int, dispensed_by: str, today: date) -> dict:
    """Marks one prescription as given and lowers the stock, all or nothing."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                SELECT r.dispensed, r.quantity, m.medicine_id, m.name, m.unit, m.expiry_date, m.is_active, p.full_name
                FROM dbo.prescriptions r
                JOIN dbo.consultations c ON c.consultation_id = r.consultation_id
                JOIN dbo.visits v ON v.visit_id = c.visit_id
                JOIN dbo.patients p ON p.patient_id = v.patient_id
                LEFT JOIN dbo.medicines m ON m.medicine_id = r.medicine_id
                WHERE r.prescription_id = ?
                """,
                prescription_id,
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Prescription not found.")
            already, quantity, medicine_id, name, unit, expiry, active, patient = row
            if already:
                raise HTTPException(status_code=409, detail="This prescription was already dispensed.")
            if medicine_id is None or not quantity:
                raise HTTPException(
                    status_code=409,
                    detail="This prescription is not linked to a medicine in the stock list.",
                )
            if not active:
                raise HTTPException(status_code=409, detail=f"{name} is no longer in the stock list.")
            expiry = _as_date(expiry)
            if expiry is not None and expiry < today:
                raise HTTPException(status_code=409, detail=f"{name} has expired. Tell the admin.")

            # The "dispensed = 0" condition stops two people from giving the same prescription.
            cursor.execute(
                "UPDATE dbo.prescriptions SET dispensed = 1 WHERE prescription_id = ? AND dispensed = 0",
                prescription_id,
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=409, detail="This prescription was already dispensed.")
            # The "stock >= quantity" condition stops the stock from going below zero.
            cursor.execute(
                """
                UPDATE dbo.medicines SET stock_quantity = stock_quantity - ?, updated_at = ?
                WHERE medicine_id = ? AND stock_quantity >= ?
                """,
                quantity, _now(), medicine_id, quantity,
            )
            if cursor.rowcount == 0:
                raise HTTPException(
                    status_code=409, detail=f"Not enough {name} in stock to dispense {quantity}."
                )
            cursor.execute(
                """
                INSERT INTO dbo.stock_movements (medicine_id, change_quantity, reason, prescription_id, created_by)
                VALUES (?, ?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                """,
                medicine_id, -quantity, "Dispensed", prescription_id, dispensed_by,
            )
            cursor.execute("SELECT stock_quantity FROM dbo.medicines WHERE medicine_id = ?", medicine_id)
            left = cursor.fetchone()[0]
            return {"patient": patient, "medicine": name, "unit": unit, "quantity": quantity, "left": left}
