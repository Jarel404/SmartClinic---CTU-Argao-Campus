"""Login sessions and password-reset codes stored in SQL Server.

Tables: dbo.user_sessions and dbo.password_resets (see database/schema.sql).
Only SHA-256 hashes are saved. Times are UTC and are passed in by the caller,
so a deactivated or expired account is refused by the query itself.
"""

from contextlib import closing
from datetime import datetime

from fastapi import HTTPException

from app.core.database import get_connection


# ---------------------------------------------------------------------------
# Login sessions
# ---------------------------------------------------------------------------


def create_session(token_hash: str, id_number: str, expires_at: datetime, now: datetime) -> None:
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            # Housekeeping: expired sessions are removed whenever someone logs in.
            cursor.execute("DELETE FROM dbo.user_sessions WHERE expires_at <= ?", now)
            cursor.execute(
                """
                INSERT INTO dbo.user_sessions (token_hash, account_id, expires_at)
                SELECT ?, account_id, ? FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?)
                """,
                token_hash,
                expires_at,
                id_number.strip(),
            )
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Account not found.")


def get_session_user(token_hash: str, now: datetime) -> dict | None:
    """The account behind a live session, or None if it is unknown, expired or deactivated."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT a.id_number, a.full_name, a.email, a.phone, a.account_role
            FROM dbo.user_sessions s
            JOIN dbo.accounts a ON a.account_id = s.account_id
            WHERE s.token_hash = ? AND s.expires_at > ? AND a.is_active = 1
            """,
            token_hash,
            now,
        )
        row = cursor.fetchone()
        if not row:
            return None
        return {
            "id_number": row[0],
            "full_name": row[1],
            "email": row[2],
            "phone": row[3],
            "role": row[4],
        }


def delete_session(token_hash: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "DELETE FROM dbo.user_sessions WHERE token_hash = ?", token_hash
            )


def delete_sessions_for_account(account_id: int) -> None:
    """Logs the person out everywhere (used when an account is deactivated)."""
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "DELETE FROM dbo.user_sessions WHERE account_id = ?", account_id
            )


def delete_sessions_for_id_number(id_number: str) -> None:
    """Logs the person out everywhere (used after a password reset)."""
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                """
                DELETE FROM dbo.user_sessions
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                id_number.strip(),
            )


# ---------------------------------------------------------------------------
# Password-reset codes
# ---------------------------------------------------------------------------


def save_reset_code(id_number: str, otp_hash: str, expires_at: datetime, now: datetime) -> None:
    """Stores a new code. A person has one reset in progress at a time."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute("DELETE FROM dbo.password_resets WHERE expires_at <= ?", now)
            cursor.execute(
                """
                DELETE FROM dbo.password_resets
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                id_number.strip(),
            )
            cursor.execute(
                """
                INSERT INTO dbo.password_resets (account_id, otp_hash, expires_at)
                SELECT account_id, ?, ? FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?)
                """,
                otp_hash,
                expires_at,
                id_number.strip(),
            )


def get_reset(id_number: str) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT r.otp_hash, r.reset_token_hash, r.attempts, r.expires_at
            FROM dbo.password_resets r
            JOIN dbo.accounts a ON a.account_id = r.account_id
            WHERE LOWER(a.id_number) = LOWER(?)
            """,
            id_number.strip(),
        )
        row = cursor.fetchone()
        if not row:
            return None
        expires_at = row[3]
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at)
        return {
            "otp_hash": row[0].strip(),
            "reset_token_hash": row[1].strip() if row[1] else None,
            "attempts": row[2],
            "expires_at": expires_at,
        }


def add_failed_attempt(id_number: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                """
                UPDATE dbo.password_resets SET attempts = attempts + 1
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                id_number.strip(),
            )


def mark_verified(id_number: str, reset_token_hash: str, expires_at: datetime) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                """
                UPDATE dbo.password_resets SET reset_token_hash = ?, expires_at = ?
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                reset_token_hash,
                expires_at,
                id_number.strip(),
            )


def delete_reset(id_number: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                """
                DELETE FROM dbo.password_resets
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                id_number.strip(),
            )


# ---------------------------------------------------------------------------
# Email-change codes (sent to the NEW address)
# ---------------------------------------------------------------------------


def save_email_change(
    id_number: str, new_email: str, otp_hash: str, expires_at: datetime, now: datetime
) -> None:
    """Stores a new code. A person has one email change in progress at a time."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute("DELETE FROM dbo.email_changes WHERE expires_at <= ?", now)
            cursor.execute(
                """
                DELETE FROM dbo.email_changes
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                id_number.strip(),
            )
            cursor.execute(
                """
                INSERT INTO dbo.email_changes (account_id, new_email, otp_hash, expires_at)
                SELECT account_id, ?, ?, ? FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?)
                """,
                new_email,
                otp_hash,
                expires_at,
                id_number.strip(),
            )


def get_email_change(id_number: str) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT e.new_email, e.otp_hash, e.attempts, e.expires_at
            FROM dbo.email_changes e
            JOIN dbo.accounts a ON a.account_id = e.account_id
            WHERE LOWER(a.id_number) = LOWER(?)
            """,
            id_number.strip(),
        )
        row = cursor.fetchone()
        if not row:
            return None
        expires_at = row[3]
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at)
        return {
            "new_email": row[0].strip().lower(),
            "otp_hash": row[1].strip(),
            "attempts": row[2],
            "expires_at": expires_at,
        }


def add_email_change_attempt(id_number: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                """
                UPDATE dbo.email_changes SET attempts = attempts + 1
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                id_number.strip(),
            )


def delete_email_change(id_number: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                """
                DELETE FROM dbo.email_changes
                WHERE account_id IN (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                """,
                id_number.strip(),
            )


# ---------------------------------------------------------------------------
# Wrong-password lockout
# ---------------------------------------------------------------------------


def get_login_lock(id_key: str, now: datetime) -> datetime | None:
    """When the lock on this ID number ends, or None if it is not locked."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute("SELECT locked_until FROM dbo.login_throttle WHERE id_key = ?", id_key)
        row = cursor.fetchone()
        if not row or row[0] is None:
            return None
        until = row[0]
        if isinstance(until, str):
            until = datetime.fromisoformat(until)
        if until.tzinfo is None:
            until = until.replace(tzinfo=now.tzinfo)
        return until if until > now else None


def record_login_failure(id_key: str, now: datetime, window_start: datetime, max_failures: int, lock_until: datetime) -> bool:
    """Counts a wrong password. Returns True when this one locks the ID number.

    Failures older than the window are forgotten, so a few typos spread over a day never lock anyone.
    """
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute("SELECT failed_count, last_failed_at FROM dbo.login_throttle WHERE id_key = ?", id_key)
            row = cursor.fetchone()
            count = 1
            if row:
                last = row[1]
                if isinstance(last, str):
                    last = datetime.fromisoformat(last)
                if last.tzinfo is None:
                    last = last.replace(tzinfo=window_start.tzinfo)
                count = row[0] + 1 if last >= window_start else 1
            locked = count >= max_failures
            if row:
                cursor.execute(
                    "UPDATE dbo.login_throttle SET failed_count = ?, last_failed_at = ?, locked_until = ? WHERE id_key = ?",
                    0 if locked else count, now, lock_until if locked else None, id_key,
                )
            else:
                cursor.execute(
                    "INSERT INTO dbo.login_throttle (id_key, failed_count, last_failed_at, locked_until) VALUES (?, ?, ?, ?)",
                    id_key, 0 if locked else count, now, lock_until if locked else None,
                )
            return locked


def clear_login_failures(id_key: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute("DELETE FROM dbo.login_throttle WHERE id_key = ?", id_key)
