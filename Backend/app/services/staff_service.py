"""Admin tools for staff accounts: create a login, set duty status, deactivate.

Staff are rows in dbo.accounts, so a new nurse or doctor can sign in right away.
A deactivated account is refused at login and every session it has is ended.
"""

import re

import bcrypt
from fastapi import HTTPException

from app.models.admin import StaffCreate
from app.repositories import account_repository, session_repository

DUTY_STATUSES = account_repository.DUTY_STATUSES


def _public(member: dict) -> dict:
    duty = member["duty_status"] if member["duty_status"] in DUTY_STATUSES else DUTY_STATUSES[0]
    return {
        "accountId": member["account_id"],
        "idNumber": member["id_number"],
        "name": member["full_name"],
        "email": member["email"],
        "phone": member["phone"],
        "role": member["role"],
        "duty": duty,
        "status": DUTY_STATUSES.index(duty),
        "active": member["is_active"],
    }


def list_staff() -> list[dict]:
    return [_public(member) for member in account_repository.list_staff()]


def _existing(account_id: int) -> dict:
    member = account_repository.get_staff(account_id)
    if not member:
        raise HTTPException(status_code=404, detail="Staff account not found.")
    return member


def create_staff(request: StaffCreate) -> dict:
    email = request.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    id_number = request.id_number.strip()
    name = request.full_name.strip()
    if not id_number or len(name) < 2:
        raise HTTPException(status_code=400, detail="Enter the staff member's ID number and name.")

    password_hash = bcrypt.hashpw(request.password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
    # A duplicate ID number or email comes back from the repository as a 409.
    account_repository.create_account(
        id_number, name, email, (request.phone or "").strip(), password_hash, request.role
    )
    created = next(m for m in account_repository.list_staff() if m["id_number"].lower() == id_number.lower())
    return _public(created)


def set_duty(account_id: int, duty: str) -> dict:
    member = _existing(account_id)
    if not member["is_active"]:
        raise HTTPException(status_code=409, detail="This account is deactivated.")
    account_repository.set_duty_status(account_id, duty)
    return _public({**member, "duty_status": duty})


def set_active(account_id: int, active: bool) -> dict:
    member = _existing(account_id)
    account_repository.set_active(account_id, active)
    if not active:
        # Ends every login the account has, on every device.
        session_repository.delete_sessions_for_account(account_id)
    return _public({**member, "is_active": active})
