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
if DEMO_EMAIL:
    _users[DEMO_EMAIL] = {"password_hash": None}
_resets: dict[str, dict] = {}


def _clean_email(value: str) -> str:
    return value.strip().lower()


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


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
