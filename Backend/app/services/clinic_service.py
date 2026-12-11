"""Clinic rules: the shared queue, vitals, consultations and what each role may do.

Who moves a patient (one step each, in order):
    secretary  Check-In    -> With Nurse
    nurse      With Nurse  -> With Doctor   (after vitals are recorded)
    doctor     With Doctor -> Done          (after the consultation is saved)
"""

import math
import re
import statistics
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

from fastapi import HTTPException

from app.services.notification_service import notify
from app.repositories import account_repository, medicine_repository
from app.repositories import clinic_repository as repo
from app.repositories.booking_repository import SERVICE_NAMES

MANILA = timezone(timedelta(hours=8))
CHECKUP = "Initial checkup"
CONSULT = "Consultation"
NEXT_STEP = {
    "secretary": ("Check-In", "With Nurse"),
    "nurse": ("With Nurse", "With Doctor"),
    "doctor": ("With Doctor", "Done"),
}
# key, label, lowest, highest, whole number only
VITAL_RULES = [
    ("temperature", "Temperature", Decimal(30), Decimal(45), False),
    ("pulseRate", "Pulse rate", Decimal(20), Decimal(250), True),
    ("respiratoryRate", "Respiratory rate", Decimal(4), Decimal(80), True),
    ("weight", "Weight", Decimal(1), Decimal(400), False),
    ("height", "Height", Decimal(30), Decimal(260), False),
]


# ----------------------------------------------------------------- helpers


def _today() -> str:
    return datetime.now(MANILA).date().isoformat()


def _to_manila(moment: datetime) -> datetime:
    return moment.replace(tzinfo=timezone.utc).astimezone(MANILA)


def _time_label(hhmm: str) -> str:
    hour, minute = int(hhmm[:2]), int(hhmm[3:5])
    return f"{hour % 12 or 12}:{minute:02d} {'AM' if hour < 12 else 'PM'}"


def _stamp(moment: datetime) -> tuple[str, str]:
    local = _to_manila(moment)
    return f"{local.month}/{local.day}/{local.year}", _time_label(local.strftime("%H:%M"))


def _digits(value: str) -> str:
    return re.sub(r"\D", "", value or "")


def _clean_time(value: str | None) -> str | None:
    value = (value or "").strip()
    if not value:
        return None
    match = re.fullmatch(r"([01]\d|2[0-3]):([0-5]\d)", value)
    if not match:
        raise HTTPException(status_code=400, detail="Enter the time like 09:30.")
    return value


def _role_label(role: str) -> str:
    return role.capitalize()


def get_profile(user: dict) -> dict:
    profile = repo.get_profile(user["idNumber"])
    if not profile:
        profile = {
            "fullName": user["fullName"], "patientType": "Other",
            "phone": user["phone"], "email": user["email"],
        }
    profile["idNumber"] = user["idNumber"]
    # The account email is the one the person registered with and confirmed. The copy saved on the
    # profile row can be empty or old, so it never overrides it.
    profile["email"] = user["email"]
    profile.setdefault("role", "user")
    return profile


def update_profile(user: dict, profile: dict) -> dict:
    email = str(profile["email"]).strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")

    # A different email must first be confirmed with the code sent to it (see /me/email/code).
    if email != str(user["email"]).strip().lower():
        raise HTTPException(
            status_code=400,
            detail="Confirm your new email address with the code we sent before saving it.",
        )

    account_repository.update_profile(
        user["idNumber"], str(profile["fullName"]).strip(), email, str(profile["phone"]).strip()
    )
    repo.upsert_profile(user["idNumber"], profile)
    profile["email"] = email
    profile["idNumber"] = user["idNumber"]
    profile.setdefault("role", "user")
    return profile


def sync_profile_email(user: dict, email: str) -> None:
    """After an email change is confirmed, the saved profile shows the new address too."""
    profile = repo.get_profile(user["idNumber"])
    if profile:
        profile["email"] = email
        repo.upsert_profile(user["idNumber"], profile)


_PROFILE_DEFAULTS = {
    "patientType": "Other", "sex": "", "birthdate": "", "homeAddress": "", "course": "",
    "yearLevel": "", "section": "", "department": "", "position": "", "emergencyName": "",
    "emergencyRelationship": "", "emergencyPhone": "", "bloodType": "", "priorityCategory": "",
    "allergies": "", "medications": "", "conditions": "", "photoUrl": "",
}


def update_photo(user: dict, photo_url: str) -> dict:
    """Save only the profile picture. The other saved fields are written back unchanged."""
    profile = {
        **_PROFILE_DEFAULTS,
        "fullName": user["fullName"], "email": user["email"], "phone": user["phone"],
        **(repo.get_profile(user["idNumber"]) or {}),
    }
    profile["photoUrl"] = photo_url
    repo.upsert_profile(user["idNumber"], profile)
    repo.add_activity("Profile photo changed", user["role"], user["idNumber"], "account")
    profile["idNumber"] = user["idNumber"]
    profile.setdefault("role", "user")
    return profile


def _log(user: dict, text: str) -> None:
    repo.add_activity(text, user["role"], user["idNumber"], "queue")


def _visit_or_404(visit_id: int) -> dict:
    visit = repo.get_visit(visit_id)
    if not visit:
        raise HTTPException(status_code=404, detail="That visit was not found.")
    return visit


def _resolve_patient(id_number: str | None, name: str, patient_type: str | None, phone: str) -> int:
    """Find the patient record for this person, or create one."""
    patient = (
        repo.find_patient_by_id_number(id_number)
        if id_number
        else repo.find_patient_by_contact(name, _digits(phone))
    )
    if patient:
        repo.update_patient(
            patient["patient_id"], name, patient_type or patient["type"], phone or patient["phone"]
        )
        return patient["patient_id"]
    return repo.create_patient(id_number, name, patient_type or "Other", phone)


# ----------------------------------------------------------------- reading


def _display_id(visit: dict) -> str:
    return visit["id_number"] or visit["appointment_reference"] or "Walk-in"


# ------------------------------------------------------- wait-time estimate
DEFAULT_VISIT_MINUTES = 15   # used until enough visits have been finished to learn from
MIN_SAMPLES = 3
HISTORY_DAYS = 14
SANE_VISIT_MINUTES = (1, 240)  # a visit left open all day should not skew the average


def _as_dt(value):
    return value if isinstance(value, datetime) else datetime.fromisoformat(str(value))


def visit_minutes() -> dict:
    """How long a visit usually takes, from check-in to Done.

    Uses today's finished visits once there are at least three, then the last two weeks, and
    a fixed 15 minutes before that. The middle value (median) is used so one forgotten visit
    left open does not distort the estimate.
    """
    today = _today()
    first = (date.fromisoformat(today) - timedelta(days=HISTORY_DAYS)).isoformat()
    todays: list[float] = []
    recent: list[float] = []
    for started, finished in repo.visit_durations(first):
        minutes = (_as_dt(finished) - _as_dt(started)).total_seconds() / 60
        if not SANE_VISIT_MINUTES[0] <= minutes <= SANE_VISIT_MINUTES[1]:
            continue
        recent.append(minutes)
        if (_as_dt(started) + timedelta(hours=8)).date().isoformat() == today:
            todays.append(minutes)
    if len(todays) >= MIN_SAMPLES:
        basis, sample = "today", todays
    elif len(recent) >= MIN_SAMPLES:
        basis, sample = "recent", recent
    else:
        return {"minutes": DEFAULT_VISIT_MINUTES, "basis": "typical", "samples": len(recent)}
    return {"minutes": max(1, round(statistics.median(sample))), "basis": basis, "samples": len(sample)}


def _servers() -> int:
    """Nurses and doctors who are on duty: patients are seen in parallel, so the line moves faster."""
    on_duty = [m for m in account_repository.list_staff()
               if m["is_active"] and m["role"] in ("nurse", "doctor") and m["duty_status"] != "Off duty"]
    return min(3, max(1, len(on_duty)))


def _round5(minutes: float) -> int:
    return int(5 * math.ceil(minutes / 5)) if minutes > 0 else 0


def _with_waits(entries: list[dict]) -> dict:
    """Adds position and estimated wait to each person still waiting at check-in; returns the basis."""
    info = visit_minutes()
    servers = _servers()
    ahead = 0
    for entry in entries:
        if entry["assigned"] == "Check-In":
            entry["position"] = ahead + 1
            entry["waitMinutes"] = _round5(ahead * info["minutes"] / servers)
            ahead += 1
    return {"visitMinutes": info["minutes"], "basis": info["basis"], "samples": info["samples"], "staffOnDuty": servers}


def my_queue(user: dict) -> dict:
    """A patient's own place in today's line and about how long until it is their turn."""
    visits = repo.list_visits(_today())
    entries = [_queue_entry(v) for v in visits]
    wait = _with_waits(entries)
    for visit, entry in zip(visits, entries):
        if visit["id_number"] and visit["id_number"].lower() == user["idNumber"].lower() and entry["assigned"] != "Done":
            return {
                "inQueue": True, "stage": entry["assigned"], "position": entry.get("position"),
                "waitMinutes": entry.get("waitMinutes"), "basis": wait["basis"],
                "waiting": sum(1 for e in entries if e["assigned"] == "Check-In"),
            }
    return {"inQueue": False}


def _queue_entry(visit: dict) -> dict:
    scheduled = visit["scheduled_time"]
    return {
        "id": str(visit["visit_id"]),
        "visitId": visit["visit_id"],
        "patientId": visit["patient_id"],
        "idNumber": visit["id_number"] or "",
        "displayId": _display_id(visit),
        "name": visit["name"],
        "type": visit["type"],
        "phone": visit["phone"],
        "reason": visit["reason"],
        "time": _time_label(scheduled) if scheduled else "Walk-In",
        "assigned": visit["stage"],
        "appointmentReference": visit["appointment_reference"],
        "hasPhoto": visit.get("has_photo", False),
        "photoVersion": visit.get("photo_version", ""),
        "outcome": visit.get("outcome", ""),
        "outcomeNote": visit.get("outcome_note", ""),
    }


def _documents(visits: list[dict]) -> list[dict]:
    by_visit = {visit["visit_id"]: visit for visit in visits}
    ids = list(by_visit)
    documents: list[tuple[datetime, dict]] = []

    for item in repo.list_vitals(ids):
        visit = by_visit[item["visit_id"]]
        date_text, time_text = _stamp(item["recorded_at"])
        documents.append((item["recorded_at"], {
            "id": f"chk-{item['vitals_id']}", "patientId": str(visit["visit_id"]),
            "displayId": _display_id(visit),
            "name": visit["name"], "type": CHECKUP, "by": "nurse", "reason": visit["reason"],
            "vitals": {key: value for key, value in item["vitals"].items() if value},
            "notes": item["notes"], "date": date_text, "time": time_text,
        }))
    for item in repo.list_consultations(ids):
        visit = by_visit[item["visit_id"]]
        date_text, time_text = _stamp(item["created_at"])
        documents.append((item["created_at"], {
            "id": f"con-{item['consultation_id']}", "patientId": str(visit["visit_id"]),
            "displayId": _display_id(visit),
            "name": visit["name"], "type": CONSULT, "by": "doctor", "reason": visit["reason"],
            "diagnosis": item["diagnosis"], "medications": item["medications"],
            "followUp": item["followUp"], "selfCare": item["selfCare"],
            "warningSigns": item["warningSigns"], "notes": item["notes"],
            "date": date_text, "time": time_text,
        }))
    documents.sort(key=lambda pair: pair[0], reverse=True)
    return [document for _, document in documents]


CLINICAL_FIELDS = ("reason", "vitals", "notes", "diagnosis", "medications", "followUp", "selfCare", "warningSigns")


def _without_clinical_details(documents: list[dict]) -> list[dict]:
    """The admin sees that a record exists (who, what, when) but never its contents."""
    return [{k: v for k, v in doc.items() if k not in CLINICAL_FIELDS} for doc in documents]


def get_queue(user: dict) -> dict:
    """Today's patients, their records, and the recent activity."""
    today = _today()
    visits = repo.list_visits(today)
    patients = [_queue_entry(visit) for visit in visits]
    wait = _with_waits(patients)
    return {
        "today": today,
        "wait": wait,
        "patients": patients,
        "documents": (
            _documents(visits) if user["role"] in ("nurse", "doctor")
            else _without_clinical_details(_documents(visits)) if user["role"] == "admin"
            else []
        ),
        "staff": [
            {
                "key": member["account_id"], "name": member["full_name"],
                "role": member["role"].capitalize(),
                "status": account_repository.DUTY_STATUSES.index(member["duty_status"])
                if member["duty_status"] in account_repository.DUTY_STATUSES else 0,
            }
            for member in account_repository.list_staff() if member["is_active"]
        ],
        "activity": [
            {"key": item["log_id"], "text": item["text"], "by": _role_label(item["role"]),
             "stamp": _stamp(item["created_at"])[1]}
            for item in repo.list_activity(8)
        ],
    }


# ---------------------------------------------------------- front desk work


def register_visit(user: dict, request) -> dict:
    name = request.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Enter the patient's full name.")
    id_number = (request.idNumber or "").strip() or None
    phone = (request.phone or "").strip()
    scheduled = _clean_time(request.time)

    patient_id = _resolve_patient(id_number, name, request.type, phone)
    today = _today()
    if repo.find_active_visit(patient_id, today):
        raise HTTPException(status_code=409, detail=f"{name} is already in today's queue.")

    visit_id = repo.create_visit(
        patient_id, today, scheduled, (request.reason or "").strip(), request.stage, user["idNumber"]
    )
    _log(user, f"{name} was added to the queue")
    return {"message": f"{name} was added to the queue.", "visitId": visit_id}


def check_in_booking(user: dict, request) -> dict:
    """Bring an online booking into today's queue, linked to the patient's record."""
    appointment = repo.get_appointment(request.reference)
    if not appointment:
        raise HTTPException(status_code=404, detail="Booking not found.")
    if appointment["status"] != "booked":
        raise HTTPException(status_code=409, detail="This booking was already checked in.")
    if appointment["date"] != _today():
        raise HTTPException(status_code=409, detail="Only today's bookings can be checked in.")

    name = appointment["name"].strip()
    # Use the ID typed at check-in, otherwise the one saved when the patient booked while logged in,
    # so the visit is linked to the patient's account and shows in My Results.
    id_number = (request.idNumber or "").strip() or appointment.get("id_number") or None
    patient_id = _resolve_patient(id_number, name, request.type, appointment["phone"])
    if repo.find_active_visit(patient_id, appointment["date"]):
        raise HTTPException(status_code=409, detail=f"{name} is already in today's queue.")

    service = SERVICE_NAMES.get(appointment["service"], appointment["service"])
    reason = f"{service}: {appointment['notes']}" if appointment["notes"] else service
    visit_id = repo.create_visit(
        patient_id, appointment["date"], appointment["time"], reason, "Check-In",
        user["idNumber"], appointment["appointment_id"],
    )
    _log(user, f"{name} checked in from an online booking")
    notify((repo.get_visit(visit_id) or {}).get("id_number"), "You are checked in. Please wait for your turn.", "queue")
    return {"message": f"{name} checked in.", "visitId": visit_id}


def edit_visit(user: dict, visit_id: int, request) -> dict:
    visit = _visit_or_404(visit_id)
    name = visit["name"] if request.name is None else request.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Enter the patient's full name.")
    phone = visit["phone"] if request.phone is None else request.phone.strip()
    reason = visit["reason"] if request.reason is None else request.reason.strip()
    scheduled = visit["scheduled_time"] if request.time is None else _clean_time(request.time)

    repo.update_patient(visit["patient_id"], name, request.type or visit["type"], phone)
    repo.update_visit(visit_id, reason, scheduled)
    _log(user, f"{name}'s details were updated")
    return {"message": f"{name}'s details were updated."}


def remove_visit(user: dict, visit_id: int) -> dict:
    visit = _visit_or_404(visit_id)
    if visit["stage"] != "Check-In" or repo.has_vitals(visit_id) or repo.list_consultations([visit_id]):
        raise HTTPException(
            status_code=409,
            detail=f"{visit['name']} has already been seen, so the visit is kept in the record.",
        )
    if not repo.remove_visit(visit_id):
        raise HTTPException(status_code=409, detail="That patient can no longer be removed. Refresh the queue.")
    _log(user, f"{visit['name']} was removed from the queue")
    return {"message": f"{visit['name']} was removed from the queue."}


# ------------------------------------------------------ moving along the path


def change_stage(user: dict, visit_id: int, stage: str) -> dict:
    rule = NEXT_STEP.get(user["role"])
    if not rule:
        raise HTTPException(status_code=403, detail="Your role cannot move patients.")
    visit = _visit_or_404(visit_id)
    if (visit["stage"], stage) != rule:
        raise HTTPException(
            status_code=409,
            detail=f"{visit['name']} is now at {visit['stage']}. Refresh to see the latest queue.",
        )
    if user["role"] == "nurse" and not repo.has_vitals(visit_id):
        raise HTTPException(status_code=409, detail="Record the patient's vitals first.")
    if user["role"] == "doctor" and not repo.list_consultations([visit_id]):
        raise HTTPException(status_code=409, detail="Write the consultation first.")

    repo.set_stage(visit_id, stage)
    text = f"{visit['name']}'s visit is complete" if stage == "Done" else f"{visit['name']} moved to {stage}"
    _log(user, text)
    notify(visit["id_number"], "Your visit is complete. Thank you!" if stage == "Done" else f"Your turn: please proceed to the {stage.lower()}.", "queue")
    return {"message": text}


def complete_visit(user: dict, visit_id: int, outcome: str, note: str) -> dict:
    """The nurse closes a visit that needs no doctor. Vitals must be on record first."""
    visit = _visit_or_404(visit_id)
    if visit["stage"] != "With Nurse":
        raise HTTPException(
            status_code=409,
            detail=f"{visit['name']} is now at {visit['stage']}. Refresh to see the latest queue.",
        )
    if not repo.has_vitals(visit_id):
        raise HTTPException(status_code=409, detail="Record the patient's vitals first.")
    note = note.strip()
    if len(note) < 3:
        raise HTTPException(status_code=400, detail="Write a short note about what was done.")
    if not repo.complete_by_nurse(visit_id, outcome, note):
        raise HTTPException(status_code=409, detail="That visit changed. Refresh the queue.")
    text = f"{visit['name']}'s visit was completed by the nurse ({outcome})"
    _log(user, text)
    notify(visit["id_number"], "Your visit is complete. Thank you!", "queue")
    return {"message": f"{visit['name']}'s visit is complete."}


def _read_vitals(request) -> dict:
    values: dict = {}
    pressure = (request.bloodPressure or "").strip()
    if pressure:
        if not re.fullmatch(r"\d{2,3}\s*/\s*\d{2,3}", pressure):
            raise HTTPException(status_code=400, detail="Blood pressure should look like 120/80.")
        values["bloodPressure"] = re.sub(r"\s+", "", pressure)

    for key, label, low, high, whole in VITAL_RULES:
        raw = (getattr(request, key) or "").strip()
        if not raw:
            continue
        try:
            number = Decimal(raw)
        except InvalidOperation:
            number = None
        if number is None or not number.is_finite() or not low <= number <= high:
            raise HTTPException(
                status_code=400, detail=f"{label} should be a number between {low} and {high}."
            )
        values[key] = int(number.to_integral_value()) if whole else number.quantize(Decimal("0.1"))

    if not values:
        raise HTTPException(status_code=400, detail="Enter at least one vital sign.")
    return values


def record_vitals(user: dict, visit_id: int, request) -> dict:
    visit = _visit_or_404(visit_id)
    if visit["stage"] != "With Nurse":
        raise HTTPException(status_code=409, detail=f"{visit['name']} is not with the nurse right now.")
    values = _read_vitals(request)
    repo.add_vitals(visit_id, values, (request.notes or "").strip(), user["idNumber"])
    _log(user, f"Checkup recorded for {visit['name']}")
    return {"message": f"Checkup recorded for {visit['name']}."}


def _prescriptions(items) -> list[dict]:
    """Turns what the doctor entered into prescription rows.

    A medicine picked from the stock list needs a quantity, so the nurse can
    dispense it later. Free text (old style) is still accepted.
    """
    rows: list[dict] = []
    for item in items:
        if isinstance(item, str):
            text = item.strip()[:200]
            if text:
                rows.append({"instructions": text})
            continue
        directions = (item.instructions or "").strip()
        if item.medicineId is None:
            if directions:
                rows.append({"instructions": directions[:200]})
            continue
        medicine = medicine_repository.get_medicine(item.medicineId)
        if not medicine or not medicine["is_active"]:
            raise HTTPException(status_code=400, detail="Choose a medicine from the stock list.")
        if not item.quantity:
            raise HTTPException(
                status_code=400, detail=f"Enter how many {medicine['unit']}s of {medicine['name']} to give."
            )
        text = f"{medicine['name']}: {directions}" if directions else medicine["name"]
        rows.append({
            "instructions": text[:200], "medicine_id": medicine["medicine_id"], "quantity": item.quantity,
        })
    return rows


def save_consultation(user: dict, visit_id: int, request) -> dict:
    visit = _visit_or_404(visit_id)
    if visit["stage"] != "With Doctor":
        raise HTTPException(status_code=409, detail=f"{visit['name']} is not with the doctor right now.")
    diagnosis = request.diagnosis.strip()
    if not diagnosis:
        raise HTTPException(status_code=400, detail="Enter the diagnosis or assessment.")
    medications = _prescriptions(request.medications)
    fields = {
        "diagnosis": diagnosis,
        "followUp": (request.followUp or "").strip(),
        "selfCare": (request.selfCare or "").strip(),
        "warningSigns": (request.warningSigns or "").strip(),
        "notes": (request.notes or "").strip(),
    }
    repo.add_consultation(visit_id, user["idNumber"], fields, medications)
    _log(user, f"Consultation saved for {visit['name']}")
    return {"message": f"Consultation saved for {visit['name']}."}


# --------------------------------------------------------- the patient's view


def my_visits(user: dict) -> dict:
    """The signed-in patient's finished visits, in the shape the My Results page reads."""
    repo.link_account(user["idNumber"])
    visits = repo.list_finished_visits_for(user["idNumber"])
    ids = [visit["visit_id"] for visit in visits]

    latest_vitals: dict[int, dict] = {}
    for item in repo.list_vitals(ids):  # newest first, so keep the first one seen
        latest_vitals.setdefault(item["visit_id"], item)
    consultations = {item["visit_id"]: item for item in repo.list_consultations(ids)}

    result = []
    for visit in visits:
        vitals = latest_vitals.get(visit["visit_id"])
        consult = consultations.get(visit["visit_id"])
        arrived = _stamp(visit["checked_in_at"])[1]
        result.append({
            "id": visit["visit_id"],
            "date": visit["visit_date"],
            "time": _time_label(visit["scheduled_time"]) if visit["scheduled_time"] else arrived,
            "service": SERVICE_NAMES.get(visit["service"], "Consultation and Treatment"),
            "reason": visit["reason"],
            "diagnosis": consult["diagnosis"] if consult else "",
            "provider": consult["doctor"] if consult else (vitals["by"] if vitals else ""),
            "vitals": {k: v for k, v in vitals["vitals"].items() if v} if vitals else {},
            "medications": consult["medications"] if consult else [],
            "results": [],
            "followUp": consult["followUp"] if consult else "",
            "selfCare": consult["selfCare"] if consult else "",
            "warningSigns": consult["warningSigns"] if consult else "",
            "documents": [],
        })
    return {"visits": result}


def person_photo(id_number: str) -> dict:
    """Profile photo for the lists of document requests and clearances (staff only)."""
    photo = repo.get_photo_by_id_number(id_number, _today())
    if not photo:
        raise HTTPException(status_code=404, detail="No photo for this person.")
    return {"photoUrl": photo}


def queue_photo(patient_id: int) -> dict:
    """The profile photo of someone in today's clinic, for the avatars in the queue."""
    photo = repo.get_queue_photo(patient_id, _today())
    if not photo:
        raise HTTPException(status_code=404, detail="No photo for this patient.")
    return {"photoUrl": photo}
