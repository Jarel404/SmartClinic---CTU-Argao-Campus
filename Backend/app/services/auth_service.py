import hashlib
import hmac
import logging
import re
import secrets
import time

import bcrypt
import httpx
from fastapi import HTTPException

from app.core.config import DEMO_EMAIL, MAIL_FROM, RESEND_API_KEY

logger = logging.getLogger(__name__)
MINUTE = 60
RESET_WINDOW = 10 * MINUTE
_users: dict[str, dict[str, str | None]] = {}
_users_by_id: dict[str, dict[str, str | None]] = {}
if DEMO_EMAIL:
    _users[DEMO_EMAIL] = {"password_hash": None}
_resets: dict[str, dict] = {}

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


def _clean_email(value: str) -> str:
    return value.strip().lower()


def _id_key(value: str) -> str:
    return value.strip().casefold()


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _save_user(
    id_number: str,
    full_name: str,
    email: str,
    phone: str,
    password: str,
    role: str,
) -> dict[str, str | None]:
    user: dict[str, str | None] = {
        "id_number": id_number.strip(),
        "full_name": full_name.strip(),
        "email": _clean_email(email),
        "phone": phone.strip(),
        "password_hash": bcrypt.hashpw(
            password.encode("utf-8"), bcrypt.gensalt(rounds=12)
        ).decode("utf-8"),
        "role": role,
    }
    _users[user["email"]] = user
    _users_by_id[_id_key(user["id_number"])] = user
    return user


for _sample_user in SAMPLE_USERS:
    _save_user(**{
        "id_number": _sample_user["idNumber"],
        "full_name": _sample_user["fullName"],
        "email": _sample_user["email"],
        "phone": _sample_user["phone"],
        "password": _sample_user["password"],
        "role": _sample_user["role"],
    })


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
    if _id_key(id_number) in _users_by_id or email in _users:
        raise HTTPException(
            status_code=409, detail="An account with that ID number or email already exists."
        )

    user = _save_user(id_number, full_name, email, phone, password, "user")
    return {
        "idNumber": user["id_number"],
        "fullName": user["full_name"],
        "email": user["email"],
        "phone": user["phone"],
        "role": "user",
    }


def authenticate_user(
    id_number: str, password: str, requested_role: str
) -> dict[str, str]:
    user = _users_by_id.get(_id_key(id_number))
    password_hash = user.get("password_hash") if user else None
    if (
        not password_hash
        or not bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    ):
        raise HTTPException(status_code=401, detail="ID number or password is incorrect.")
    if user.get("role") != requested_role:
        raise HTTPException(status_code=403, detail="This account does not have that role.")

    return {
        "idNumber": user["id_number"],
        "fullName": user["full_name"],
        "email": user["email"],
        "phone": user["phone"],
        "role": user["role"],
    }


async def request_password_reset(email_value: str) -> dict[str, str]:
    email = _clean_email(email_value)
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")

    now = time.time()
    previous = _resets.get(email, {})
    sends = [
        sent_at
        for sent_at in previous.get("sends", [])
        if now - sent_at < 60 * MINUTE
    ]
    if sends and now - sends[-1] < MINUTE:
        raise HTTPException(
            status_code=429,
            detail="Please wait a minute before requesting another code.",
        )
    if len(sends) >= 5:
        raise HTTPException(
            status_code=429, detail="Too many requests. Try again in an hour."
        )

    otp = str(secrets.randbelow(900_000) + 100_000)
    _resets[email] = {
        "sends": [*sends, now],
        "expires_at": now + RESET_WINDOW,
        "attempts": 0,
        "otp_hash": _sha256(otp),
    }

    if email in _users:
        if not RESEND_API_KEY:
            raise HTTPException(
                status_code=502, detail="Could not send the code. Try again later."
            )
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                response = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {RESEND_API_KEY}"},
                    json={
                        "from": MAIL_FROM,
                        "to": [email],
                        "subject": "Your SmartClinic password reset code",
                        "text": (
                            f"Your verification code is {otp}. It expires in 10 minutes.\n"
                            "If you did not request this, ignore this email."
                        ),
                    },
                )
            response.raise_for_status()
        except httpx.HTTPError as error:
            logger.warning("Resend email request failed: %s", error.__class__.__name__)
            raise HTTPException(
                status_code=502, detail="Could not send the code. Try again later."
            ) from error

    return {"message": "If that email is registered, a code has been sent."}


def verify_password_reset(email_value: str, otp_value: str) -> dict[str, str]:
    email = _clean_email(email_value)
    otp = otp_value.strip()
    reset = _resets.get(email)
    if not reset or time.time() > reset["expires_at"]:
        raise HTTPException(status_code=400, detail="Code expired. Request a new one.")
    if reset["attempts"] >= 5:
        raise HTTPException(
            status_code=429, detail="Too many attempts. Request a new code."
        )

    reset["attempts"] += 1
    otp_hash = reset.get("otp_hash")
    if (
        email not in _users
        or not otp_hash
        or not hmac.compare_digest(_sha256(otp), otp_hash)
    ):
        raise HTTPException(status_code=400, detail="Incorrect or expired code.")

    reset["otp_hash"] = None
    reset_token = secrets.token_hex(32)
    reset["token_hash"] = _sha256(reset_token)
    reset["expires_at"] = time.time() + RESET_WINDOW
    return {"resetToken": reset_token}


def reset_password(
    email_value: str, reset_token: str, password: str
) -> dict[str, str]:
    email = _clean_email(email_value)
    if len(password) < 8:
        raise HTTPException(
            status_code=400, detail="Password must be at least 8 characters."
        )
    reset = _resets.get(email)
    expected_hash = reset.get("token_hash") if reset else None
    if (
        not expected_hash
        or time.time() > reset["expires_at"]
        or not hmac.compare_digest(_sha256(reset_token), expected_hash)
    ):
        raise HTTPException(
            status_code=400, detail="Your reset session expired. Start again."
        )

    reset["token_hash"] = None
    _users[email]["password_hash"] = bcrypt.hashpw(
        password.encode("utf-8"), bcrypt.gensalt(rounds=12)
    ).decode("utf-8")
    return {"message": "Password updated."}
