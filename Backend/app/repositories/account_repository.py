from contextlib import closing

import pyodbc
from fastapi import HTTPException

from app.core.database import get_connection


def _account_from_row(row: pyodbc.Row) -> dict[str, str]:
    return {
        "id_number": row[0],
        "full_name": row[1],
        "email": row[2],
        "phone": row[3],
        "password_hash": row[4],
        "role": row[5],
        "is_active": bool(row[6]),
        "account_id": row[7],
    }


def get_account_by_id(id_number: str) -> dict[str, str] | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT id_number, full_name, email, phone, password_hash, account_role, is_active, account_id
            FROM dbo.accounts
            WHERE LOWER(id_number) = LOWER(?)
            """,
            id_number.strip(),
        )
        row = cursor.fetchone()
        return _account_from_row(row) if row else None


def get_account_by_email(email: str) -> dict[str, str] | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT id_number, full_name, email, phone, password_hash, account_role, is_active, account_id
            FROM dbo.accounts
            WHERE LOWER(email) = ?
            """,
            email.strip().lower(),
        )
        row = cursor.fetchone()
        return _account_from_row(row) if row else None


def create_account(
    id_number: str,
    full_name: str,
    email: str,
    phone: str,
    password_hash: str,
    role: str,
) -> dict[str, str]:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    INSERT INTO dbo.accounts
                      (id_number, full_name, email, phone, password_hash, account_role)
                    OUTPUT INSERTED.id_number, INSERTED.full_name, INSERTED.email,
                      INSERTED.phone, INSERTED.password_hash, INSERTED.account_role,
                      INSERTED.is_active, INSERTED.account_id
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    id_number.strip(),
                    full_name.strip(),
                    email.strip().lower(),
                    phone.strip(),
                    password_hash,
                    role,
                )
                return _account_from_row(cursor.fetchone())
    except pyodbc.IntegrityError as error:
        raise HTTPException(
            status_code=409,
            detail="An account with that ID number or email already exists.",
        ) from error


def update_password_hash(id_number: str, password_hash: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                "UPDATE dbo.accounts SET password_hash = ? WHERE LOWER(id_number) = LOWER(?)",
                password_hash,
                id_number.strip(),
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Account not found.")


def update_profile(id_number: str, full_name: str, email: str, phone: str) -> None:
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    "UPDATE dbo.accounts SET full_name = ?, email = ?, phone = ? "
                    "WHERE LOWER(id_number) = LOWER(?)",
                    full_name.strip(), email.strip().lower(), phone.strip(), id_number.strip(),
                )
                if cursor.rowcount == 0:
                    raise HTTPException(status_code=404, detail="Account not found.")
    except pyodbc.IntegrityError as error:
        raise HTTPException(status_code=409, detail="That email is already in use.") from error


# ---------------------------------------------------------------------------
# Staff management (used by the admin screens)
# ---------------------------------------------------------------------------

STAFF_ROLES = ("secretary", "nurse", "doctor")
DUTY_STATUSES = ("Available", "With patient", "Off duty")


def _staff_from_row(row: pyodbc.Row) -> dict:
    return {
        "account_id": row[0],
        "id_number": row[1],
        "full_name": row[2],
        "email": row[3],
        "phone": row[4],
        "role": row[5],
        "duty_status": row[6],
        "is_active": bool(row[7]),
    }


_STAFF_COLUMNS = (
    "account_id, id_number, full_name, email, phone, account_role, duty_status, is_active"
)


def list_staff() -> list[dict]:
    """Secretaries, nurses and doctors (active and deactivated)."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"""
            SELECT {_STAFF_COLUMNS}
            FROM dbo.accounts
            WHERE account_role IN (N'secretary', N'nurse', N'doctor')
            ORDER BY account_role, full_name
            """
        )
        return [_staff_from_row(row) for row in cursor.fetchall()]


def get_staff(account_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"""
            SELECT {_STAFF_COLUMNS} FROM dbo.accounts
            WHERE account_id = ? AND account_role IN (N'secretary', N'nurse', N'doctor')
            """,
            account_id,
        )
        row = cursor.fetchone()
        return _staff_from_row(row) if row else None


def set_duty_status(account_id: int, duty_status: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.accounts SET duty_status = ?
                WHERE account_id = ? AND account_role IN (N'secretary', N'nurse', N'doctor')
                """,
                duty_status,
                account_id,
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Staff account not found.")


def set_active(account_id: int, is_active: bool) -> None:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.accounts SET is_active = ?
                WHERE account_id = ? AND account_role IN (N'secretary', N'nurse', N'doctor')
                """,
                1 if is_active else 0,
                account_id,
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Staff account not found.")
