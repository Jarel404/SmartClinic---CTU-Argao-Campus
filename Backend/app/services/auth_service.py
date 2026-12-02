"""Simple in-memory authentication for the SmartClinic demo.

The idea is the same as a small practice project:
plain dictionaries hold the data, and every endpoint calls one clear function.
Restarting the server clears all of the dictionaries below.
"""

import hashlib
import hmac
import logging
import re
import secrets
import time
from dataclasses import dataclass

import bcrypt
import httpx
from fastapi import HTTPException

from app.core.config import DEMO_OTP, MAIL_FROM, RESEND_API_KEY

logger = logging.getLogger(__name__)

MINUTE = 60
RESET_WINDOW = 10 * MINUTE
SESSION_TTL_SECONDS = 8 * 60 * MINUTE

# "Database" tables. They are just dictionaries so the flow is easy to follow.
_users_by_id: dict[str, dict] = {}
_users_by_email: dict[str, dict] = {}
_sessions: dict[str, dict] = {}
_resets_by_id: dict[str, dict] = {}


@dataclass(frozen=True)
class AuthenticatedSession:
    token_hash: str
    user: dict[str, str]


SAMPLE_USERS = [
    {
        "idNumber": "CTU-2026-0001",
        "fullName": "Demo Patient",
        "email": "patient@smartclinic.local",
        "phone": "09123456789",
        "password": "Patient123!",
        "role": "user",
    },
    {
        "idNumber": "SC-ADMIN-001",
        "fullName": "Demo Administrator",
        "email": "admin@smartclinic.local",
        "phone": "09123456780",
        "password": "Staff123!",
        "role": "admin",
    },
    {
        "idNumber": "SC-SECRETARY-001",
        "fullName": "Demo Secretary",
        "email": "secretary@smartclinic.local",
        "phone": "09123456781",
        "password": "Staff123!",
        "role": "secretary",
    },
    {
        "idNumber": "SC-NURSE-001",
        "fullName": "Demo Nurse",
        "email": "nurse@smartclinic.local",
        "phone": "09123456782",
        "password": "Staff123!",
        "role": "nurse",
    },
    {
        "idNumber": "SC-DOCTOR-001",
        "fullName": "Demo Doctor",
        "email": "doctor@smartclinic.local",
        "phone": "09123456783",
        "password": "Staff123!",
        "role": "doctor",
    },
]


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------


def _id_key(value: str) -> str:
    """ID numbers are matched without caring about spaces or letter case."""
    return value.strip().casefold()


def _clean_email(value: str) -> str:
    return value.strip().lower()


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _public_profile(user: dict) -> dict[str, str]:
    """Only send safe fields to the browser (never the password hash)."""
    return {
        "idNumber": str(user.get("id_number") or ""),
        "fullName": str(user.get("full_name") or ""),
        "email": str(user.get("email") or ""),
        "phone": str(user.get("phone") or ""),
        "role": str(user.get("role") or "user"),
    }


def _save_user(
    id_number: str,
    full_name: str,
    email: str,
    phone: str,
    password: str,
    role: str,
) -> dict:
    user = {
        "id_number": id_number.strip(),
        "full_name": full_name.strip(),
        "email": _clean_email(email),
        "phone": phone.strip(),
        "password_hash": bcrypt.hashpw(
            password.encode("utf-8"), bcrypt.gensalt(rounds=12)
        ).decode("utf-8"),
        "role": role,
    }
    _users_by_id[_id_key(user["id_number"])] = user
    _users_by_email[user["email"]] = user
    return user


# Create the demo accounts when this module is imported.
for _sample_user in SAMPLE_USERS:
    _save_user(
        id_number=_sample_user["idNumber"],
        full_name=_sample_user["fullName"],
        email=_sample_user["email"],
        phone=_sample_user["phone"],
        password=_sample_user["password"],
        role=_sample_user["role"],
    )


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

    if _id_key(id_number) in _users_by_id or email in _users_by_email:
        raise HTTPException(
            status_code=409,
            detail="An account with that ID number or email already exists.",
        )

    user = _save_user(id_number, full_name, email, phone, password, "user")
    return _public_profile(user)


def authenticate_user(
    id_number: str, password: str, requested_role: str
) -> dict[str, object]:
    user = _users_by_id.get(_id_key(id_number))
    if not user:
        raise HTTPException(status_code=401, detail="ID number or password is incorrect.")

    password_hash = str(user.get("password_hash") or "")
    password_ok = bool(
        password_hash
        and bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    )
    if not password_ok:
        raise HTTPException(status_code=401, detail="ID number or password is incorrect.")

    if user.get("role") != requested_role:
        raise HTTPException(status_code=403, detail="This account does not have that role.")

    profile = _public_profile(user)
    access_token = secrets.token_urlsafe(32)
    now = time.time()

    # Remove expired sessions so the dictionary does not grow forever.
    for token_hash, session in list(_sessions.items()):
        if now >= session["expires_at"]:
            del _sessions[token_hash]

    _sessions[_sha256(access_token)] = {
        "user": profile,
        "expires_at": now + SESSION_TTL_SECONDS,
    }
    return {
        "accessToken": access_token,
        "tokenType": "bearer",
        "expiresIn": SESSION_TTL_SECONDS,
        "user": profile,
    }


def resolve_session(access_token: str) -> AuthenticatedSession:
    token_hash = _sha256(access_token)
    session = _sessions.get(token_hash)
    if not session or time.time() >= session["expires_at"]:
        _sessions.pop(token_hash, None)
        raise HTTPException(
            status_code=401,
            detail="Your session is invalid or has expired. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return AuthenticatedSession(token_hash=token_hash, user=session["user"])


def revoke_session(session: AuthenticatedSession) -> None:
    _sessions.pop(session.token_hash, None)


# ---------------------------------------------------------------------------
# Password reset (ID number -> OTP -> new password)
# ---------------------------------------------------------------------------


async def _send_reset_email(to_email: str, otp: str) -> None:
    if not RESEND_API_KEY:
        raise HTTPException(status_code=502, detail="Could not send the code. Try again later.")

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {RESEND_API_KEY}"},
                json={
                    "from": MAIL_FROM,
                    "to": [to_email],
                    "subject": "Your SmartClinic password reset code",
                    "text": (
                        f"Your verification code is {otp}. It expires in 10 minutes.\n"
                        "If you did not request this, ignore this email."
                    ),
                },
            )
        response.raise_for_status()
    except httpx.HTTPError as error:
        logger.warning("Email send failed: %s", error.__class__.__name__)
        raise HTTPException(
            status_code=502, detail="Could not send the code. Try again later."
        ) from error


async def request_password_reset(id_number: str) -> dict[str, str]:
    key = _id_key(id_number)
    user = _users_by_id.get(key)
    otp = DEMO_OTP or str(secrets.randbelow(900_000) + 100_000)

    message = "If that ID number is registered, a code has been sent."
    if not user:
        if DEMO_OTP or not RESEND_API_KEY:
            return {"message": message, "demoOtp": otp}
        return {"message": message}

    # Demo mode: no email service is configured, so return the code to the page.
    _resets_by_id[key] = {
        "otp_hash": _sha256(otp),
        "reset_token_hash": None,
        "expires_at": time.time() + RESET_WINDOW,
    }
    if DEMO_OTP or not RESEND_API_KEY:
        return {"message": message, "demoOtp": otp}

    await _send_reset_email(str(user["email"]), otp)
    return {"message": message}


def verify_password_reset(id_number: str, otp_value: str) -> dict[str, str]:
    reset = _resets_by_id.get(_id_key(id_number))
    if not reset or time.time() > reset["expires_at"]:
        raise HTTPException(status_code=400, detail="Code expired. Request a new one.")

    if not hmac.compare_digest(
        _sha256(otp_value.strip()), str(reset["otp_hash"])
    ):
        raise HTTPException(status_code=400, detail="Incorrect or expired code.")

    reset_token = secrets.token_hex(32)
    reset["reset_token_hash"] = _sha256(reset_token)
    reset["expires_at"] = time.time() + RESET_WINDOW
    return {"resetToken": reset_token}


def reset_password(id_number: str, reset_token: str, password: str) -> dict[str, str]:
    key = _id_key(id_number)
    reset = _resets_by_id.get(key)
    user = _users_by_id.get(key)
    saved_hash = str(reset.get("reset_token_hash") or "") if reset else ""

    token_ok = bool(
        reset
        and user
        and saved_hash
        and time.time() <= reset["expires_at"]
        and hmac.compare_digest(_sha256(reset_token), saved_hash)
    )
    if not token_ok:
        raise HTTPException(
            status_code=400, detail="Your reset session expired. Start again."
        )

    user["password_hash"] = bcrypt.hashpw(
        password.encode("utf-8"), bcrypt.gensalt(rounds=12)
    ).decode("utf-8")
    reset["reset_token_hash"] = None
    return {"message": "Password updated."}
