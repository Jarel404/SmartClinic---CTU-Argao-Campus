"""Verification codes for released documents (the QR code printed on each one).

The code is the record's number plus a short signature made with a secret key that only
the server knows, for example "D12-9f3a1c5b7e". Nobody can invent a valid code or count
through record numbers, and nothing extra is stored in the database. The public page only
says whether the document is genuine and shows the minimum needed to match it to a person.
"""

import hashlib
import hmac
import re

from app.core import config
from app.repositories import clearance_repository, document_repository

KINDS = {"D": "document", "M": "clearance"}
_CODE = re.compile(r"^([dm])(\d{1,9})-([0-9a-f]{10})$")
_NOT_FOUND = {"valid": False, "message": "This code is not a document issued by the CTU Argao Campus Medical Clinic."}


def _key() -> bytes:
    # VERIFY_SECRET is best; otherwise reuse the database connection string, which is already secret.
    secret = config.VERIFY_SECRET or config.DB_CONNECTION_STRING or "smartclinic-development-only"
    return hashlib.sha256(("verify:" + secret).encode()).digest()


def _sign(prefix: str, number: int) -> str:
    return hmac.new(_key(), f"{prefix}{number}".encode(), hashlib.sha256).hexdigest()[:10]


def code_for(prefix: str, number: int) -> str:
    return f"{prefix}{number}-{_sign(prefix, number)}"


def _short_name(full_name: str) -> str:
    """Enough to match the paper to a student, not enough to identify a stranger: 'Maria S.'"""
    parts = full_name.split()
    if len(parts) < 2:
        return parts[0] if parts else ""
    return f"{parts[0]} {parts[-1][0]}."


def _short_id(id_number: str) -> str:
    return f"ending {id_number[-4:]}" if len(id_number) > 4 else id_number


def _day(value) -> str:
    return value.date().isoformat() if hasattr(value, "date") else str(value or "")[:10]


def verify(code: str) -> dict:
    match = _CODE.match(code.strip().lower() if code else "")
    if not match:
        return dict(_NOT_FOUND)
    prefix, number = match.group(1).upper(), int(match.group(2))
    if not hmac.compare_digest(match.group(3), _sign(prefix, number)):
        return dict(_NOT_FOUND)

    if prefix == "D":
        item = document_repository.get_request(number)
        if not item or item["status"] != "issued":
            return dict(_NOT_FOUND)
        result = {
            "valid": True, "kind": item["type"],
            "title": "Excuse slip" if item["type"] == "excuse" else "Referral letter",
            "reference": f"DOC-{number:05d}",
            "issuedOn": _day(item["handled_at"]),
            "issuedBy": "Clinic Doctor" if item["handled_role"] == "doctor" else "Clinic Nurse",
        }
        if item["type"] == "excuse":
            result["coversFrom"], result["coversTo"] = _day(item["issue_from"]), _day(item["issue_to"])
    else:
        item = clearance_repository.get(number)
        if not item or item["status"] != "issued":
            return dict(_NOT_FOUND)
        result = {
            "valid": True, "kind": "clearance", "title": "Medical clearance",
            "reference": f"MC-{item['school_year'][:4]}-{number:05d}",
            "issuedOn": _day(item["decided_at"]), "issuedBy": "Clinic Doctor",
            "schoolYear": item["school_year"],
        }
    result["issuedTo"] = _short_name(item["patient_name"])
    result["studentId"] = _short_id(item["id_number"])
    result["message"] = "This document was issued by the CTU Argao Campus Medical Clinic."
    return result
