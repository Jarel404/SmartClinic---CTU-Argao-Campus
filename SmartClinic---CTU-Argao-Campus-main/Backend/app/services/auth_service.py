import hashlib
import hmac
import logging
import re
import secrets
import time

import bcrypt
import httpx
from fastapi import HTTPException
from fastapi.concurrency import run_in_threadpool

from app.core.config import MAIL_FROM, RESEND_API_KEY
from app.repositories import account_repository

logger = logging.getLogger(__name__)
MINUTE = 60
RESET_WINDOW = 10 * MINUTE
_resets: dict[str, dict] = {}


def _id_key(value: str) -> str:
    return value.strip().casefold()


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def register_user(
    id_number: str,
    full_name: str,
    email_value: str,
    phone: str,
    password: str,
) -> dict[str, str]:
    email = email_value.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")

    password_hash = bcrypt.hashpw(
        password.encode("utf-8"), bcrypt.gensalt(rounds=12)
    ).decode("utf-8")
    account = account_repository.create_account(
        id_number, full_name, email, phone, password_hash, "user"
    )
    return {
        "idNumber": account["id_number"],
        "fullName": account["full_name"],
        "email": account["email"],
        "phone": account["phone"],
        "role": account["role"],
    }


def authenticate_user(
    id_number: str, password: str, requested_role: str
) -> dict[str, str]:
    account = account_repository.get_account_by_id(id_number)
    password_hash = account["password_hash"] if account else None
    if (
        not password_hash
        or not bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    ):
        raise HTTPException(status_code=401, detail="ID number or password is incorrect.")
    if account["role"] != requested_role:
        raise HTTPException(status_code=403, detail="This account does not have that role.")

    return {
        "idNumber": account["id_number"],
        "fullName": account["full_name"],
        "email": account["email"],
        "phone": account["phone"],
        "role": account["role"],
    }


async def request_password_reset(id_number: str) -> dict[str, str]:
    id_number = id_number.strip()
    key = _id_key(id_number)
    account = await run_in_threadpool(account_repository.get_account_by_id, id_number)

    now = time.time()
    previous = _resets.get(key, {})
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
    _resets[key] = {
        "id_number": id_number,
        "sends": [*sends, now],
        "expires_at": now + RESET_WINDOW,
        "attempts": 0,
        "otp_hash": _sha256(otp),
    }

    if account:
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
                        "to": [account["email"]],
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

    return {"message": "If that account exists, a code has been sent."}


def verify_password_reset(id_number: str, otp_value: str) -> dict[str, str]:
    key = _id_key(id_number)
    reset = _resets.get(key)
    if not reset or time.time() > reset["expires_at"]:
        raise HTTPException(status_code=400, detail="Code expired. Request a new one.")
    if reset["attempts"] >= 5:
        raise HTTPException(
            status_code=429, detail="Too many attempts. Request a new code."
        )

    reset["attempts"] += 1
    otp_hash = reset.get("otp_hash")
    account = account_repository.get_account_by_id(id_number)
    if (
        not account
        or not otp_hash
        or not hmac.compare_digest(_sha256(otp_value.strip()), otp_hash)
    ):
        raise HTTPException(status_code=400, detail="Incorrect or expired code.")

    reset["otp_hash"] = None
    reset_token = secrets.token_hex(32)
    reset["token_hash"] = _sha256(reset_token)
    reset["expires_at"] = time.time() + RESET_WINDOW
    return {"resetToken": reset_token}


def reset_password(
    id_number: str, reset_token: str, password: str
) -> dict[str, str]:
    if len(password) < 8:
        raise HTTPException(
            status_code=400, detail="Password must be at least 8 characters."
        )
    key = _id_key(id_number)
    reset = _resets.get(key)
    expected_hash = reset.get("token_hash") if reset else None
    if (
        not expected_hash
        or time.time() > reset["expires_at"]
        or not hmac.compare_digest(_sha256(reset_token), expected_hash)
    ):
        raise HTTPException(
            status_code=400, detail="Your reset session expired. Start again."
        )

    password_hash = bcrypt.hashpw(
        password.encode("utf-8"), bcrypt.gensalt(rounds=12)
    ).decode("utf-8")
    account_repository.update_password_hash(id_number, password_hash)
    reset["token_hash"] = None
    return {"message": "Password updated."}
