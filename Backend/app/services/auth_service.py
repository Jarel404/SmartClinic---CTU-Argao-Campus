"""Authentication for SmartClinic.

Accounts, login sessions and password-reset codes are stored in SQL Server
(see repositories/account_repository.py and session_repository.py).
"""

import hashlib
import hmac
import logging
import re
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timezone

import bcrypt
from fastapi import HTTPException

from app.core.config import DEMO_OTP
from app.repositories import account_repository, session_repository
from app.services import mailer

logger = logging.getLogger(__name__)

MINUTE = 60
RESET_WINDOW = 10 * MINUTE
SESSION_TTL_SECONDS = 8 * 60 * MINUTE

MAX_CODE_ATTEMPTS = 5

# Wrong passwords: after this many in the window, the ID number is locked for a while.
MAX_LOGIN_FAILURES = 5
LOGIN_WINDOW = 15 * MINUTE
LOGIN_LOCK = 15 * MINUTE

# Sessions and reset codes are saved in SQL Server (dbo.user_sessions and
# dbo.password_resets), so they survive a backend restart.


@dataclass(frozen=True)
class AuthenticatedSession:
    token_hash: str
    user: dict[str, str]


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------


def _id_key(value: str) -> str:
    """ID numbers are matched without caring about spaces or letter case."""
    return value.strip().casefold()


def _clean_email(value: str) -> str:
    return value.strip().lower()


def _utc(timestamp: float) -> datetime:
    """The database stores UTC times without a time zone."""
    return datetime.fromtimestamp(timestamp, timezone.utc).replace(tzinfo=None)


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def _public_profile(user: dict) -> dict[str, str]:
    """Only send safe fields to the browser (never the password hash)."""
    return {
        "idNumber": str(user.get("id_number") or ""),
        "fullName": str(user.get("full_name") or ""),
        "email": str(user.get("email") or ""),
        "phone": str(user.get("phone") or ""),
        "role": str(user.get("role") or "user"),
    }


# ---------------------------------------------------------------------------
# Register, log in, and sessions
# ---------------------------------------------------------------------------


def register_user(
    id_number: str,
    full_name: str,
    email_value: str,
    phone: str,
    password: str,
) -> dict[str, str]:
    email = _clean_email(email_value)
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")

    # The database rejects a duplicate ID number or email with a 409.
    user = account_repository.create_account(
        id_number, full_name, email, phone, _hash_password(password), "user"
    )
    return _public_profile(user)


def _epoch(moment: datetime) -> float:
    """Seconds since 1970 for a UTC time kept without a time zone."""
    return moment.replace(tzinfo=timezone.utc).timestamp()


def _locked(until: datetime, now: float, what: str = "wrong passwords") -> HTTPException:
    minutes = max(1, int((_epoch(until) - now + 59) // 60))
    return HTTPException(
        status_code=429,
        detail=f"Too many {what}. Try again in {minutes} minute{'s' if minutes != 1 else ''}.",
        headers={"Retry-After": str(minutes * 60)},
    )


def authenticate_user(
    id_number: str, password: str, requested_role: str
) -> dict[str, object]:
    # The lock follows the ID number that was typed, whether or not it exists,
    # so the answer never tells a stranger which ID numbers are real.
    id_key = id_number.strip().lower()[:40]
    now = time.time()
    locked_until = session_repository.get_login_lock(id_key, _utc(now))
    if locked_until:
        raise _locked(locked_until, now)

    user = account_repository.get_account_by_id(id_number)
    password_hash = str((user or {}).get("password_hash") or "")
    password_ok = bool(
        password_hash
        and bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    )
    if not password_ok:
        now_dt = _utc(now)
        became_locked = session_repository.record_login_failure(
            id_key, now_dt, _utc(now - LOGIN_WINDOW), MAX_LOGIN_FAILURES, _utc(now + LOGIN_LOCK)
        )
        if became_locked:
            raise _locked(_utc(now + LOGIN_LOCK), now)
        raise HTTPException(status_code=401, detail="ID number or password is incorrect.")
    session_repository.clear_login_failures(id_key)

    if user.get("is_active", True) is False:
        raise HTTPException(
            status_code=403,
            detail="This account has been deactivated. Contact the clinic administrator.",
        )

    if user.get("role") != requested_role:
        raise HTTPException(status_code=403, detail="This account does not have that role.")

    profile = _public_profile(user)
    access_token = secrets.token_urlsafe(32)
    now = time.time()
    session_repository.create_session(
        _sha256(access_token),
        user["id_number"],
        _utc(now + SESSION_TTL_SECONDS),
        _utc(now),
    )
    return {
        "accessToken": access_token,
        "tokenType": "bearer",
        "expiresIn": SESSION_TTL_SECONDS,
        "user": profile,
    }


def resolve_session(access_token: str) -> AuthenticatedSession:
    token_hash = _sha256(access_token)
    user = session_repository.get_session_user(token_hash, _utc(time.time()))
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Your session is invalid or has expired. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return AuthenticatedSession(token_hash=token_hash, user=_public_profile(user))


def revoke_session(session: AuthenticatedSession) -> None:
    session_repository.delete_session(session.token_hash)


# ---------------------------------------------------------------------------
# Password reset (ID number -> OTP -> new password)
# ---------------------------------------------------------------------------


RESET_REQUEST_LIMIT = 3  # codes per hour for one account
RESET_REQUEST_WINDOW = 60 * MINUTE
RESET_RESEND_GAP = 60  # seconds between two codes

GENERIC_SENT = "If that account is registered, a code has been sent to its email."


def _find_account(identifier: str) -> dict[str, str] | None:
    """The account for an email address or an ID number."""
    value = identifier.strip()
    if "@" in value:
        return account_repository.get_account_by_email(value)
    return account_repository.get_account_by_id(value)


def _mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:1]}***@{domain}"


async def request_password_reset(identifier: str) -> dict[str, str]:
    """Sends a 6-digit code to the email saved on the account.

    The answer is the same whether or not the account exists, and the code is
    never put in the answer (except for the fixed DEMO_OTP used in demos).
    """
    typed = identifier.strip()
    user = _find_account(typed)
    otp = DEMO_OTP or str(secrets.randbelow(900_000) + 100_000)

    reply: dict[str, str] = {"message": GENERIC_SENT}
    # The page shows where the code went. The address is masked, and an unknown
    # ID gets a made-up one of the same shape, so nobody can tell real IDs apart.
    if "@" in typed:
        reply["sentTo"] = _mask_email(typed)
    elif user:
        reply["sentTo"] = _mask_email(str(user["email"]))
    else:
        reply["sentTo"] = f"{(typed or 'x')[:1].lower()}***@gmail.com"
    if DEMO_OTP:
        reply["demoOtp"] = otp

    # Limit how many codes one account can ask for, so nobody can flood an inbox.
    throttle_key = ("reset:" + (user["id_number"] if user else typed).lower())[:40]
    now = time.time()
    locked_until = session_repository.get_login_lock(throttle_key, _utc(now))
    if locked_until:
        raise _locked(locked_until, now, "code requests")
    if not user:
        session_repository.record_login_failure(
            throttle_key, _utc(now), _utc(now - RESET_REQUEST_WINDOW),
            RESET_REQUEST_LIMIT, _utc(now + RESET_REQUEST_WINDOW),
        )
        return reply

    # A second request right after the first is ignored, the first code still works.
    existing = session_repository.get_reset(user["id_number"])
    if existing and not existing.get("reset_token_hash"):
        sent_at = _epoch(existing["expires_at"]) - RESET_WINDOW
        if now - sent_at < RESET_RESEND_GAP:
            return reply

    session_repository.record_login_failure(
        throttle_key, _utc(now), _utc(now - RESET_REQUEST_WINDOW),
        RESET_REQUEST_LIMIT, _utc(now + RESET_REQUEST_WINDOW),
    )
    session_repository.save_reset_code(
        user["id_number"], _sha256(otp), _utc(now + RESET_WINDOW), _utc(now)
    )
    await mailer.send_email(
        str(user["email"]),
        "Your SmartClinic password reset code",
        f"Hello {user.get('full_name') or ''},\n\n"
        f"Your verification code is {otp}. It expires in 10 minutes.\n"
        "If you did not ask for this, ignore this email. Your password stays the same.\n\n"
        "SmartClinic - CTU Argao Clinic",
    )
    return reply


def verify_password_reset(identifier: str, otp_value: str) -> dict[str, str]:
    user = _find_account(identifier)
    now = _utc(time.time())
    reset = session_repository.get_reset(user["id_number"]) if user else None
    if not user or not reset or now > reset["expires_at"]:
        raise HTTPException(status_code=400, detail="Code expired. Request a new one.")
    id_number = user["id_number"]

    if reset["attempts"] >= MAX_CODE_ATTEMPTS:
        session_repository.delete_reset(id_number)
        raise HTTPException(
            status_code=400, detail="Too many incorrect codes. Request a new one."
        )

    if not hmac.compare_digest(_sha256(otp_value.strip()), reset["otp_hash"]):
        session_repository.add_failed_attempt(id_number)
        left = MAX_CODE_ATTEMPTS - reset["attempts"] - 1
        if left <= 0:
            session_repository.delete_reset(id_number)
            raise HTTPException(
                status_code=400, detail="Too many incorrect codes. Request a new one."
            )
        raise HTTPException(
            status_code=400, detail=f"Incorrect code. {left} attempt(s) left."
        )

    reset_token = secrets.token_hex(32)
    session_repository.mark_verified(
        id_number, _sha256(reset_token), _utc(time.time() + RESET_WINDOW)
    )
    return {"resetToken": reset_token}


async def reset_password(identifier: str, reset_token: str, password: str) -> dict[str, str]:
    user = _find_account(identifier)
    reset = session_repository.get_reset(user["id_number"]) if user else None
    saved_hash = str(reset.get("reset_token_hash") or "") if reset else ""

    token_ok = bool(
        reset
        and user
        and saved_hash
        and _utc(time.time()) <= reset["expires_at"]
        and hmac.compare_digest(_sha256(reset_token), saved_hash)
    )
    if not token_ok:
        raise HTTPException(
            status_code=400, detail="Your reset session expired. Start again."
        )

    account_repository.update_password_hash(user["id_number"], _hash_password(password))
    session_repository.delete_reset(user["id_number"])
    # A new password signs the account out of every other device.
    session_repository.delete_sessions_for_id_number(user["id_number"])
    await mailer.send_email(
        str(user["email"]),
        "Your SmartClinic password was changed",
        f"Hello {user.get('full_name') or ''},\n\n"
        "The password of your SmartClinic account was just changed.\n"
        "If this was not you, ask the clinic staff for help right away.\n\n"
        "SmartClinic - CTU Argao Clinic",
    )
    return {"message": "Password updated."}
