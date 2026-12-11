"""Test setup: replace the SQL Server repositories with in-memory fakes.

The tests then run on any computer, with no database or ODBC driver needed.
Each test starts with fresh data: the five demo accounts and no bookings.
"""

import bcrypt
import os

import pytest
from fastapi import HTTPException

from datetime import datetime, timezone

from app.repositories import account_repository, booking_repository, clinic_repository, document_repository, doctor_schedule_repository, exam_schedule_repository, hours_repository, notification_repository, session_repository
import app.repositories as _repositories

def _utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


DEMO_ACCOUNTS = [
    ("CTU-2026-0001", "Demo Patient", "patient@smartclinic.local", "09123456789", "Patient123!", "user"),
    ("SC-ADMIN-001", "Demo Administrator", "admin@smartclinic.local", "09123456780", "Staff123!", "admin"),
    ("SC-SECRETARY-001", "Demo Secretary", "secretary@smartclinic.local", "09123456781", "Staff123!", "secretary"),
    ("SC-NURSE-001", "Demo Nurse", "nurse@smartclinic.local", "09123456782", "Staff123!", "nurse"),
    ("SC-DOCTOR-001", "Demo Doctor", "doctor@smartclinic.local", "09123456783", "Staff123!", "doctor"),
]


@pytest.fixture(autouse=True)
def fake_database(monkeypatch):
    from app.core import rate_limit

    rate_limit.reset()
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

    def update_profile(id_number, full_name, email, phone):
        account = accounts.get(id_number.strip().casefold())
        if not account:
            raise HTTPException(status_code=404, detail="Account not found.")
        if any(a["email"] == email and a is not account for a in accounts.values()):
            raise HTTPException(status_code=409, detail="That email is already in use.")
        account["full_name"] = full_name
        account["email"] = email
        account["phone"] = phone

    monkeypatch.setattr(account_repository, "create_account", add_account)
    monkeypatch.setattr(account_repository, "get_account_by_id", get_by_id)
    monkeypatch.setattr(account_repository, "get_account_by_email", get_by_email)
    monkeypatch.setattr(account_repository, "update_password_hash", update_hash)
    monkeypatch.setattr(account_repository, "update_profile", update_profile)

    def list_staff():
        return [
            {"account_id": index, "id_number": a["id_number"], "full_name": a["full_name"],
             "email": a["email"], "phone": a["phone"], "role": a["role"],
             "duty_status": "Available", "is_active": a.get("is_active", True)}
            for index, a in enumerate(accounts.values(), start=1)
            if a["role"] in ("secretary", "nurse", "doctor")
        ]

    monkeypatch.setattr(account_repository, "list_staff", list_staff)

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
        bookings.append({"status": "booked", **booking})

    def update_booking(reference, booking):
        stored = next((b for b in bookings if b["reference"] == reference.strip().upper()), None)
        if not stored:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if slot_is_taken(booking["date"], booking["time"], ignore=stored["reference"]):
            raise HTTPException(status_code=409, detail="Sorry, that time was just booked. Choose another.")
        stored.update({k: v for k, v in booking.items() if k != "status"})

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


    # ---------------------------------------------------------------- clinic
    patients: list[dict] = []
    visits: list[dict] = []
    vitals_rows: list[dict] = []
    consultations: list[dict] = []
    activity: list[dict] = []
    counter = {"patient": 0, "visit": 0, "vitals": 0, "consultation": 0, "activity": 0}

    def next_id(kind):
        counter[kind] += 1
        return counter[kind]

    def patient_view(p):
        return {"patient_id": p["patient_id"], "id_number": p["id_number"], "name": p["name"],
                "type": p["type"], "phone": p["phone"]}

    def find_by_id_number(id_number):
        found = next((p for p in patients if p["id_number"] and p["id_number"].lower() == id_number.strip().lower()), None)
        return patient_view(found) if found else None

    def find_by_contact(name, digits):
        if not digits:
            return None
        found = next((p for p in patients if p["name"].lower() == name.strip().lower()
                      and "".join(c for c in p["phone"] if c.isdigit()) == digits), None)
        return patient_view(found) if found else None

    def create_patient(id_number, name, patient_type, phone):
        patient = {"patient_id": next_id("patient"), "id_number": id_number or None, "name": name,
                   "type": patient_type, "phone": phone or "",
                   "account_id": id_number if id_number and id_number.strip().casefold() in accounts else None}
        patients.append(patient)
        return patient["patient_id"]

    def update_patient(patient_id, name, patient_type, phone):
        patient = next(p for p in patients if p["patient_id"] == patient_id)
        patient.update(name=name, type=patient_type, phone=phone or "")

    def link_account(id_number):
        for patient in patients:
            if patient["id_number"] == id_number and not patient["account_id"]:
                patient["account_id"] = id_number

    def get_profile(id_number):
        patient = next((p for p in patients if p["id_number"] == id_number.strip().casefold()
                        or p["id_number"] == id_number), None)
        if not patient:
            account = accounts.get(id_number.strip().casefold())
            if not account:
                return None
            return {
                "fullName": account["full_name"], "patientType": "Other",
                "phone": account["phone"], "email": account["email"],
                "priorityCategory": "None",
            }
        return {key: patient.get(key, "") for key in (
            "fullName", "patientType", "phone", "email", "sex", "birthdate",
            "yearLevel", "homeAddress", "course", "section", "department", "position",
            "emergencyName", "emergencyRelationship", "emergencyPhone", "bloodType",
            "priorityCategory", "allergies", "medications", "conditions", "photoUrl",
        )}

    def upsert_profile(id_number, profile):
        patient = next((p for p in patients if p["id_number"] == id_number), None)
        if patient:
            patient.update(profile)
            patient["id_number"] = id_number
            return
        account = accounts.get(id_number.strip().casefold())
        patients.append({
            "patient_id": next_id("patient"), "id_number": id_number,
            "account_id": id_number if account else None,
            "name": profile["fullName"], "type": profile["patientType"], "phone": profile["phone"],
            **profile,
        })

    def visit_view(v):
        patient = next(p for p in patients if p["patient_id"] == v["patient_id"])
        booking = next((b for b in bookings if b["reference"] == v["appointment_id"]), None)
        return {
            "visit_id": v["visit_id"], "patient_id": patient["patient_id"], "id_number": patient["id_number"],
            "name": patient["name"], "type": patient["type"], "phone": patient["phone"],
            "reason": v["reason"] or "", "stage": v["stage"], "scheduled_time": v["scheduled_time"],
            "appointment_reference": booking["reference"] if booking else None,
            "service": booking["service"] if booking else None,
            "visit_date": v["visit_date"], "checked_in_at": v["checked_in_at"],
            "has_photo": bool(patient.get("photoUrl")), "photo_version": "v1" if patient.get("photoUrl") else "",
            "outcome": v.get("outcome", ""), "outcome_note": v.get("outcome_note", ""),
        }

    def get_queue_photo(patient_id, visit_date):
        patient = next((p for p in patients if p["patient_id"] == patient_id), None)
        today_visit = any(v["patient_id"] == patient_id and v["visit_date"] == visit_date and not v.get("removed") for v in visits)
        return (patient.get("photoUrl") or "") if patient and today_visit else ""

    def find_active_visit(patient_id, visit_date):
        found = next((v for v in visits if v["patient_id"] == patient_id
                      and v["visit_date"] == visit_date and v["stage"] != "Done" and not v.get("removed")), None)
        return found["visit_id"] if found else None

    def create_visit(patient_id, visit_date, scheduled_time, reason, stage, registered_by, appointment_id=None):
        visit = {"visit_id": next_id("visit"), "patient_id": patient_id, "appointment_id": appointment_id,
                 "visit_date": visit_date, "scheduled_time": scheduled_time, "reason": reason,
                 "stage": stage, "checked_in_at": _utcnow()}
        visits.append(visit)
        if appointment_id:
            next(b for b in bookings if b["reference"] == appointment_id)["status"] = "checked_in"
        return visit["visit_id"]

    def get_visit(visit_id):
        found = next((v for v in visits if v["visit_id"] == visit_id and not v.get("removed")), None)
        return visit_view(found) if found else None

    def remove_visit(visit_id):
        found = next((v for v in visits if v["visit_id"] == visit_id and not v.get("removed")), None)
        if not found or found["stage"] != "Check-In" or any(x["visit_id"] == visit_id for x in vitals_rows):
            return False
        found["removed"] = True
        return True

    def list_visits(visit_date):
        return [visit_view(v) for v in visits if v["visit_date"] == visit_date and not v.get("removed")]

    def list_finished(id_number):
        return [visit_view(v) for v in reversed(visits) if v["stage"] == "Done"
                and next(p for p in patients if p["patient_id"] == v["patient_id"])["id_number"] == id_number]

    def update_visit(visit_id, reason, scheduled_time):
        visit = next(v for v in visits if v["visit_id"] == visit_id)
        visit.update(reason=reason, scheduled_time=scheduled_time)

    def set_stage(visit_id, stage):
        visit = next(v for v in visits if v["visit_id"] == visit_id)
        visit["stage"] = stage
        visit["completed_at"] = _utcnow() if stage == "Done" else None

    def complete_by_nurse(visit_id, outcome, note):
        visit = next(v for v in visits if v["visit_id"] == visit_id)
        if visit["stage"] != "With Nurse" or visit.get("removed"):
            return False
        visit.update(stage="Done", completed_at=_utcnow(), outcome=outcome, outcome_note=note)
        return True

    def visit_durations(first_day):
        return [(v["checked_in_at"], v["completed_at"]) for v in visits
                if v["stage"] == "Done" and v.get("completed_at") and not v.get("removed") and v["visit_date"] >= first_day]

    def get_appointment(reference):
        booking = next((b for b in bookings if b["reference"] == reference.strip().upper()), None)
        if not booking:
            return None
        return {"appointment_id": booking["reference"], "reference": booking["reference"],
                "service": booking["service"], "date": booking["date"], "time": booking["time"],
                "name": booking["name"], "phone": booking["phone"], "notes": booking["notes"],
                "status": booking["status"], "id_number": booking.get("idNumber", "")}

    def add_vitals(visit_id, values, notes, recorded_by):
        vitals_rows.append({"vitals_id": next_id("vitals"), "visit_id": visit_id,
                            "vitals": {k: str(values.get(k, "")) for k in
                                       ("bloodPressure", "temperature", "pulseRate", "respiratoryRate", "weight", "height")},
                            "notes": notes, "recorded_at": _utcnow(),
                            "by": accounts[recorded_by.casefold()]["full_name"]})

    def list_vitals(visit_ids):
        return [dict(r) for r in reversed(vitals_rows) if r["visit_id"] in visit_ids]

    def has_vitals(visit_id):
        return any(r["visit_id"] == visit_id for r in vitals_rows)

    def add_consultation(visit_id, doctor, fields, medications):
        if any(c["visit_id"] == visit_id for c in consultations):
            raise HTTPException(status_code=409, detail="A consultation was already saved for this visit.")
        consultations.append({"consultation_id": next_id("consultation"), "visit_id": visit_id,
                              "diagnosis": fields["diagnosis"], "followUp": fields["followUp"],
                              "selfCare": fields["selfCare"], "warningSigns": fields["warningSigns"],
                              "notes": fields["notes"], "created_at": _utcnow(),
                              "doctor": accounts[doctor.casefold()]["full_name"],
                              "medications": [m["instructions"] if isinstance(m, dict) else m for m in medications]})

    def list_consultations(visit_ids):
        return [dict(c) for c in reversed(consultations) if c["visit_id"] in visit_ids]

    def add_activity(text, role, id_number, category="activity"):
        activity.append({"log_id": next_id("activity"), "text": text, "role": role, "created_at": _utcnow(),
                         "category": category, "id_number": id_number or ""})

    def list_activity(limit=8):
        return [dict(a) for a in reversed(activity) if a["category"] not in ("login", "account")][:limit]

    def search_audit(category, role, query, since, until, before, limit):
        rows = []
        for a in reversed(activity):
            owner = accounts.get((a["id_number"] or "").casefold(), {})
            name = owner.get("full_name", "")
            if category and a["category"] != category: continue
            if role and a["role"] != role: continue
            if query and query.lower() not in f"{a['text']} {name} {a['id_number']}".lower(): continue
            if since and a["created_at"] < since: continue
            if until and a["created_at"] >= until: continue
            if before and a["log_id"] >= before: continue
            rows.append({"log_id": a["log_id"], "text": a["text"], "category": a["category"], "role": a["role"],
                         "created_at": a["created_at"], "actor_name": name, "actor_id": a["id_number"]})
        return rows[:limit]

    for name, function in {
        "find_patient_by_id_number": find_by_id_number, "find_patient_by_contact": find_by_contact,
        "create_patient": create_patient, "update_patient": update_patient, "link_account": link_account,
        "get_profile": get_profile, "upsert_profile": upsert_profile,
        "get_queue_photo": get_queue_photo, "find_active_visit": find_active_visit, "create_visit": create_visit, "get_visit": get_visit,
        "list_visits": list_visits, "list_finished_visits_for": list_finished, "update_visit": update_visit,
        "set_stage": set_stage, "complete_by_nurse": complete_by_nurse, "visit_durations": visit_durations, "remove_visit": remove_visit, "get_appointment": get_appointment, "add_vitals": add_vitals,
        "list_vitals": list_vitals, "has_vitals": has_vitals, "add_consultation": add_consultation,
        "list_consultations": list_consultations, "add_activity": add_activity, "list_activity": list_activity,
        "search_audit": search_audit,
    }.items():
        monkeypatch.setattr(clinic_repository, name, function)

    # ------------------------------------------------- sessions and reset codes
    sessions: dict[str, dict] = {}
    resets: dict[str, dict] = {}

    def create_session(token_hash, id_number, expires_at, now):
        for key in [k for k, v in sessions.items() if v["expires_at"] <= now]:
            del sessions[key]
        sessions[token_hash] = {"id_number": id_number.strip().casefold(), "expires_at": expires_at}

    def get_session_user(token_hash, now):
        found = sessions.get(token_hash)
        if not found or found["expires_at"] <= now:
            return None
        account = accounts.get(found["id_number"])
        if not account or account.get("is_active", True) is False:
            return None
        return dict(account)

    def delete_session(token_hash):
        sessions.pop(token_hash, None)

    def delete_for_id(id_number):
        for key in [k for k, v in sessions.items() if v["id_number"] == id_number.strip().casefold()]:
            del sessions[key]

    def save_reset_code(id_number, otp_hash, expires_at, now):
        resets[id_number.strip().casefold()] = {
            "otp_hash": otp_hash, "reset_token_hash": None, "attempts": 0, "expires_at": expires_at,
        }

    def get_reset(id_number):
        found = resets.get(id_number.strip().casefold())
        return dict(found) if found else None

    def add_failed_attempt(id_number):
        resets[id_number.strip().casefold()]["attempts"] += 1

    def mark_verified(id_number, reset_token_hash, expires_at):
        resets[id_number.strip().casefold()].update(reset_token_hash=reset_token_hash, expires_at=expires_at)

    def delete_reset(id_number):
        resets.pop(id_number.strip().casefold(), None)

    email_changes: dict[str, dict] = {}

    def save_email_change(id_number, new_email, otp_hash, expires_at, now):
        email_changes[id_number.strip().casefold()] = {
            "new_email": new_email, "otp_hash": otp_hash, "attempts": 0, "expires_at": expires_at,
        }

    def get_email_change(id_number):
        found = email_changes.get(id_number.strip().casefold())
        return dict(found) if found else None

    def add_email_change_attempt(id_number):
        email_changes[id_number.strip().casefold()]["attempts"] += 1

    def delete_email_change(id_number):
        email_changes.pop(id_number.strip().casefold(), None)

    throttle: dict[str, dict] = {}

    def get_login_lock(id_key, now):
        found = throttle.get(id_key)
        return found["locked_until"] if found and found["locked_until"] and found["locked_until"] > now else None

    def record_login_failure(id_key, now, window_start, max_failures, lock_until):
        found = throttle.get(id_key)
        count = found["count"] + 1 if found and found["last"] >= window_start else 1
        locked = count >= max_failures
        throttle[id_key] = {"count": 0 if locked else count, "last": now, "locked_until": lock_until if locked else None}
        return locked

    def clear_login_failures(id_key):
        throttle.pop(id_key, None)

    for name, function in {
        "get_login_lock": get_login_lock, "record_login_failure": record_login_failure,
        "clear_login_failures": clear_login_failures,
        "create_session": create_session, "get_session_user": get_session_user,
        "delete_session": delete_session, "delete_sessions_for_id_number": delete_for_id,
        "save_reset_code": save_reset_code, "get_reset": get_reset,
        "add_failed_attempt": add_failed_attempt, "mark_verified": mark_verified,
        "delete_reset": delete_reset,
        "save_email_change": save_email_change, "get_email_change": get_email_change,
        "add_email_change_attempt": add_email_change_attempt, "delete_email_change": delete_email_change,
    }.items():
        monkeypatch.setattr(session_repository, name, function)

    # ------------------------------------------------------------ opening hours
    saved_hours: list[dict] = [
        {"label": label, "day": day, "open": opens, "close": closes}
        for label, day, opens, closes in [
            ("Weekdays", d, "08:00", "17:00") for d in (1, 2, 3, 4, 5)
        ] + [
            ("Weekday evenings", d, "18:00", "21:00") for d in (1, 2, 3, 4, 5)
        ] + [("Saturday morning", 6, "08:00", "12:00"), ("Saturday afternoon", 6, "13:00", "17:00")]
    ]

    def replace_sessions(rows):
        saved_hours[:] = [dict(r) for r in rows]

    monkeypatch.setattr(hours_repository, "list_sessions", lambda: sorted((dict(r) for r in saved_hours), key=lambda r: (r["day"], r["open"])))
    monkeypatch.setattr(hours_repository, "replace_sessions", replace_sessions)

    # ------------------------------------------------------------ exam schedule
    exam_rows: list[dict] = []
    exam_next = [1]

    def exam_clash(exam_date, course, ignore=None):
        return any(
            r["date"] == exam_date and r["course"].casefold() == course.casefold() and r["id"] != ignore
            for r in exam_rows
        )

    def exam_create(exam_date, course, note, created_by):
        if exam_clash(exam_date, course):
            raise exam_schedule_repository._taken()
        exam_rows.append({"id": exam_next[0], "date": exam_date, "course": course, "note": note or ""})
        exam_next[0] += 1
        return exam_rows[-1]["id"]

    def exam_update(schedule_id, exam_date, course, note):
        if exam_clash(exam_date, course, schedule_id):
            raise exam_schedule_repository._taken()
        for r in exam_rows:
            if r["id"] == schedule_id:
                r.update(date=exam_date, course=course, note=note or "")
                return True
        return False

    def exam_delete(schedule_id):
        before = len(exam_rows)
        exam_rows[:] = [r for r in exam_rows if r["id"] != schedule_id]
        return len(exam_rows) < before

    monkeypatch.setattr(exam_schedule_repository, "list_schedules", lambda: sorted((dict(r) for r in exam_rows), key=lambda r: (r["date"], r["course"])))
    monkeypatch.setattr(exam_schedule_repository, "get_schedule", lambda sid: next((dict(r) for r in exam_rows if r["id"] == sid), None))
    monkeypatch.setattr(exam_schedule_repository, "create_schedule", exam_create)
    monkeypatch.setattr(exam_schedule_repository, "update_schedule", exam_update)
    monkeypatch.setattr(exam_schedule_repository, "delete_schedule", exam_delete)

    # ------------------------------------------------------ doctor availability
    avail_rows: list[dict] = []
    avail_next = [1]

    def avail_clash(day, ignore=None):
        return any(r["date"] == day and r["id"] != ignore for r in avail_rows)

    def avail_create(day, start, end, note, created_by):
        if avail_clash(day):
            raise doctor_schedule_repository._taken()
        avail_rows.append({"id": avail_next[0], "date": day, "start": start, "end": end, "note": note or ""})
        avail_next[0] += 1
        return avail_rows[-1]["id"]

    def avail_update(availability_id, day, start, end, note):
        if avail_clash(day, availability_id):
            raise doctor_schedule_repository._taken()
        for r in avail_rows:
            if r["id"] == availability_id:
                r.update(date=day, start=start, end=end, note=note or "")
                return True
        return False

    def avail_delete(availability_id):
        before = len(avail_rows)
        avail_rows[:] = [r for r in avail_rows if r["id"] != availability_id]
        return len(avail_rows) < before

    monkeypatch.setattr(doctor_schedule_repository, "list_from", lambda first: sorted((dict(r) for r in avail_rows if r["date"] >= first), key=lambda r: r["date"]))
    monkeypatch.setattr(doctor_schedule_repository, "get", lambda aid: next((dict(r) for r in avail_rows if r["id"] == aid), None))
    monkeypatch.setattr(doctor_schedule_repository, "create", avail_create)
    monkeypatch.setattr(doctor_schedule_repository, "update", avail_update)
    monkeypatch.setattr(doctor_schedule_repository, "delete", avail_delete)

    # -------------------------------------------------------- document requests
    doc_rows: list[dict] = []
    doc_next = [1]

    def doc_account(id_number):
        return accounts[id_number.strip().casefold()]

    def doc_view(row):
        view = dict(row)
        view["has_visit"] = any(p["id_number"] and p["id_number"].lower() == row["id_number"].lower()
                                and any(v["patient_id"] == p["patient_id"] for v in visits) for p in patients)
        return view

    def doc_create(id_number, doc_type, reason, absent_from, absent_to):
        account = doc_account(id_number)
        doc_rows.append({
            "id": doc_next[0], "id_number": account["id_number"], "patient_name": account["full_name"],
            "type": doc_type, "reason": reason, "absent_from": absent_from, "absent_to": absent_to,
            "status": "pending", "handled_by": None, "handled_role": None, "response": "",
            "issue_from": None, "issue_to": None, "referred_to": "", "remarks": "",
            "created_at": _utcnow(), "handled_at": None,
            "file_name": "", "file_size": 0, "file_data": None,
        })
        doc_next[0] += 1
        return doc_rows[-1]["id"]

    def doc_resolve(request_id, status, handler_id_number, response, issue_from, issue_to, referred_to, remarks,
                    file_name=None, file_data=None):
        row = next((r for r in doc_rows if r["id"] == request_id), None)
        if not row or row["status"] != "pending":
            return False
        handler = doc_account(handler_id_number)
        row.update(status=status, handled_by=handler["full_name"], handled_role=handler["role"],
                   response=response or "", issue_from=issue_from, issue_to=issue_to,
                   referred_to=referred_to or "", remarks=remarks or "", handled_at=_utcnow(),
                   file_name=file_name or "", file_size=len(file_data) if file_data else 0, file_data=file_data)
        return True

    def doc_cancel(request_id, id_number):
        row = next((r for r in doc_rows if r["id"] == request_id), None)
        if not row or row["status"] != "pending" or row["id_number"].lower() != id_number.lower():
            return False
        row.update(status="cancelled", handled_at=_utcnow())
        return True

    def doc_for_staff(types, status=None, include_hidden=False):
        rows = [r for r in reversed(doc_rows) if r["type"] in types and (status is None or r["status"] == status)
                and (include_hidden or not r.get("hidden_staff"))]
        return [doc_view(r) for r in rows]

    monkeypatch.setattr(document_repository, "get_request", lambda rid: next((doc_view(r) for r in doc_rows if r["id"] == rid), None))
    monkeypatch.setattr(document_repository, "create_request", doc_create)
    monkeypatch.setattr(document_repository, "has_pending", lambda idn, t: any(
        r["id_number"].lower() == idn.lower() and r["type"] == t and r["status"] == "pending" for r in doc_rows))
    monkeypatch.setattr(document_repository, "list_for_patient", lambda idn: [doc_view(r) for r in reversed(doc_rows) if r["id_number"].lower() == idn.lower() and not r.get("hidden_patient")])
    monkeypatch.setattr(document_repository, "list_for_staff", doc_for_staff)
    def doc_hide(flag, request_id, id_number=None):
        row = next((r for r in doc_rows if r["id"] == request_id), None)
        allowed = ("declined", "cancelled") if flag == "hidden_patient" else ("issued", "declined", "cancelled")
        if not row or row["status"] not in allowed:
            return False
        if id_number is not None and row["id_number"].lower() != id_number.lower():
            return False
        row[flag] = True
        return True

    monkeypatch.setattr(document_repository, "hide_for_patient", lambda rid, idn: doc_hide("hidden_patient", rid, idn))
    monkeypatch.setattr(document_repository, "hide_for_staff", lambda rid: doc_hide("hidden_staff", rid))
    monkeypatch.setattr(document_repository, "resolve", doc_resolve)
    monkeypatch.setattr(document_repository, "cancel", doc_cancel)
    monkeypatch.setattr(document_repository, "get_attachment", lambda rid: next((
        {"id_number": r["id_number"], "type": r["type"], "status": r["status"], "name": r["file_name"], "data": r["file_data"]}
        for r in doc_rows if r["id"] == rid and r["file_data"] is not None), None))


    # ---- notifications
    notes: list[dict] = []

    def note_add(id_number, kind, message):
        notes.append({"id": len(notes) + 1, "owner": id_number.lower(), "kind": kind, "message": message,
                      "read": False, "created_at": _utcnow()})

    def note_add_role(role, kind, message):
        for a in accounts.values():
            if a["role"] == role and a.get("is_active", True):
                note_add(a["id_number"], kind, message)

    def note_list(id_number, limit):
        return [dict(n) for n in reversed(notes) if n["owner"] == id_number.lower()][:limit]

    def note_unread(id_number):
        return sum(1 for n in notes if n["owner"] == id_number.lower() and not n["read"])

    def note_read(id_number, notification_id):
        for n in notes:
            if n["owner"] == id_number.lower() and (notification_id is None or n["id"] == notification_id):
                n["read"] = True

    monkeypatch.setattr(notification_repository, "add_for_person", note_add)
    monkeypatch.setattr(notification_repository, "add_for_role", note_add_role)
    monkeypatch.setattr(notification_repository, "list_for", note_list)
    monkeypatch.setattr(notification_repository, "count_unread", note_unread)
    monkeypatch.setattr(notification_repository, "mark_read", note_read)


# ---------------------------------------------------------------------------
# Optional: run the real SQL (translated to SQLite) instead of the fakes above
# ---------------------------------------------------------------------------

import importlib
import inspect
import pkgutil

# Taken at import time, before any test replaces them with fakes.
_REAL_FUNCTIONS = {}
for _info in pkgutil.iter_modules(_repositories.__path__):
    _module = importlib.import_module(f"app.repositories.{_info.name}")
    _REAL_FUNCTIONS[_module] = {
        name: function
        for name, function in vars(_module).items()
        if inspect.isfunction(function) and function.__module__ == _module.__name__
    }


@pytest.fixture
def sql_db(monkeypatch, fake_database):
    """Real repository SQL on an in-memory SQLite copy of database/schema.sql."""
    pytest.importorskip("sqlglot")
    from tests import sql_support

    dsn = os.environ.get("TEST_POSTGRES_DSN", "")
    if dsn:  # optional: the same tests on a real PostgreSQL database
        from app.core import database as database_module

        database = sql_support.PostgresTestDb(dsn)
        connect = lambda: database_module.connect_postgres(dsn)  # noqa: E731
    else:
        database = sql_support.create_database()
        connect = lambda: sql_support.Connection(database)  # noqa: E731
    for module, functions in _REAL_FUNCTIONS.items():
        for name, function in functions.items():
            monkeypatch.setattr(module, name, function)
        if hasattr(module, "get_connection"):
            monkeypatch.setattr(module, "get_connection", connect)

    from app.services import auth_service

    for id_number, name, email, phone, password, role in DEMO_ACCOUNTS:
        hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=4)).decode()
        account_repository.create_account(id_number, name, email, phone, hashed, role)
    return database
