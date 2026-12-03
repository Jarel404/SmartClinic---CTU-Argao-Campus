"""Test setup: replace the SQL Server repositories with in-memory fakes.

The tests then run on any computer, with no database or ODBC driver needed.
Each test starts with fresh data: the five demo accounts and no bookings.
"""

import bcrypt
import pytest
from fastapi import HTTPException

from app.repositories import account_repository, booking_repository

DEMO_ACCOUNTS = [
    ("CTU-2026-0001", "Demo Patient", "patient@smartclinic.local", "09123456789", "Patient123!", "user"),
    ("SC-ADMIN-001", "Demo Administrator", "admin@smartclinic.local", "09123456780", "Staff123!", "admin"),
    ("SC-SECRETARY-001", "Demo Secretary", "secretary@smartclinic.local", "09123456781", "Staff123!", "secretary"),
    ("SC-NURSE-001", "Demo Nurse", "nurse@smartclinic.local", "09123456782", "Staff123!", "nurse"),
    ("SC-DOCTOR-001", "Demo Doctor", "doctor@smartclinic.local", "09123456783", "Staff123!", "doctor"),
]


@pytest.fixture(autouse=True)
def fake_database(monkeypatch):
    accounts: dict[str, dict] = {}
    bookings: list[dict] = []

    def add_account(id_number, full_name, email, phone, password_hash, role):
        key = id_number.strip().casefold()
        if key in accounts or any(a["email"] == email.strip().lower() for a in accounts.values()):
            raise HTTPException(
                status_code=409,
                detail="An account with that ID number or email already exists.",
            )
        accounts[key] = {
            "id_number": id_number.strip(),
            "full_name": full_name.strip(),
            "email": email.strip().lower(),
            "phone": phone.strip(),
            "password_hash": password_hash,
            "role": role,
        }
        return dict(accounts[key])

    for id_number, name, email, phone, password, role in DEMO_ACCOUNTS:
        hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=4)).decode()
        add_account(id_number, name, email, phone, hashed, role)

    def get_by_id(id_number):
        account = accounts.get(id_number.strip().casefold())
        return dict(account) if account else None

    def get_by_email(email):
        return next((dict(a) for a in accounts.values() if a["email"] == email.strip().lower()), None)

    def update_hash(id_number, password_hash):
        account = accounts.get(id_number.strip().casefold())
        if not account:
            raise HTTPException(status_code=404, detail="Account not found.")
        account["password_hash"] = password_hash

    monkeypatch.setattr(account_repository, "create_account", add_account)
    monkeypatch.setattr(account_repository, "get_account_by_id", get_by_id)
    monkeypatch.setattr(account_repository, "get_account_by_email", get_by_email)
    monkeypatch.setattr(account_repository, "update_password_hash", update_hash)

    def list_bookings(start_date=None, end_date=None):
        found = [
            dict(b) for b in bookings
            if (not start_date or b["date"] >= start_date) and (not end_date or b["date"] <= end_date)
        ]
        return sorted(found, key=lambda b: (b["date"], b["time"]))

    def get_booking(reference):
        return next((dict(b) for b in bookings if b["reference"] == reference.strip().upper()), None)

    def slot_is_taken(date, time, ignore=None):
        return any(b["date"] == date and b["time"] == time and b["reference"] != ignore for b in bookings)

    def create_booking(booking):
        if slot_is_taken(booking["date"], booking["time"]):
            raise HTTPException(status_code=409, detail="Sorry, that time was just booked. Choose another.")
        bookings.append(dict(booking))

    def update_booking(reference, booking):
        stored = next((b for b in bookings if b["reference"] == reference.strip().upper()), None)
        if not stored:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if slot_is_taken(booking["date"], booking["time"], ignore=stored["reference"]):
            raise HTTPException(status_code=409, detail="Sorry, that time was just booked. Choose another.")
        stored.update(booking)

    def delete_booking(reference):
        stored = next((b for b in bookings if b["reference"] == reference.strip().upper()), None)
        if stored:
            bookings.remove(stored)
        return stored is not None

    monkeypatch.setattr(booking_repository, "list_bookings", list_bookings)
    monkeypatch.setattr(booking_repository, "get_booking", get_booking)
    monkeypatch.setattr(booking_repository, "create_booking", create_booking)
    monkeypatch.setattr(booking_repository, "update_booking", update_booking)
    monkeypatch.setattr(booking_repository, "delete_booking", delete_booking)
