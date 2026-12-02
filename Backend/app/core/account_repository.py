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
    }


def get_account_by_id(id_number: str) -> dict[str, str] | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT id_number, full_name, email, phone, password_hash, account_role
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
            SELECT id_number, full_name, email, phone, password_hash, account_role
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
                      INSERTED.phone, INSERTED.password_hash, INSERTED.account_role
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
