"""Clinic data in SQL Server: patients, visits (the queue), vitals,
consultations, prescriptions and the activity feed.

Every function opens its own short connection. Dates and times come back as
plain Python values; the service layer turns them into what the website shows.
"""

from contextlib import closing
from datetime import date, time
from decimal import Decimal

from fastapi import HTTPException

from app.core.database import IntegrityError, get_connection

_VISIT_SELECT = """
    SELECT v.visit_id, v.patient_id, p.id_number, p.full_name, p.patient_type, p.phone,
           v.reason, v.stage, v.scheduled_time, a.booking_reference, a.service,
           v.visit_date, v.checked_in_at,
           CASE WHEN LEN(p.photo_url) > 0 OR EXISTS (
                    SELECT 1 FROM dbo.patients p2
                    WHERE (p2.account_id = p.account_id OR LOWER(p2.id_number) = LOWER(p.id_number))
                      AND LEN(p2.photo_url) > 0
                ) THEN 1 ELSE 0 END, p.updated_at,
           v.outcome, v.outcome_note
    FROM dbo.visits v
    JOIN dbo.patients p ON p.patient_id = v.patient_id
    LEFT JOIN dbo.appointments a ON a.appointment_id = v.appointment_id
"""


def _visit_from_row(row) -> dict:
    return {
        "visit_id": row[0],
        "patient_id": row[1],
        "id_number": row[2],
        "name": row[3],
        "type": row[4],
        "phone": row[5] or "",
        "reason": row[6] or "",
        "stage": row[7],
        "scheduled_time": row[8].strftime("%H:%M") if row[8] else None,
        "appointment_reference": row[9],
        "service": row[10],
        "visit_date": row[11].isoformat(),
        "checked_in_at": row[12],
        # The photo itself is not sent with the queue; staff fetch it once per version.
        "has_photo": bool(row[13]),
        "photo_version": row[14].isoformat() if row[14] else "",
        "outcome": row[15] or "",
        "outcome_note": row[16] or "",
    }


def _text(value) -> str:
    """Numbers from the database as the plain text a person typed."""
    if value is None:
        return ""
    if isinstance(value, Decimal):
        return format(value.normalize(), "f")
    return str(value)


def _ids(visit_ids: list[int]) -> str:
    return ",".join("?" * len(visit_ids))


# ---------------------------------------------------------------- patients


def _patient_from_row(row) -> dict:
    return {
        "patient_id": row[0], "id_number": row[1], "name": row[2],
        "type": row[3], "phone": row[4] or "",
    }


def find_patient_by_id_number(id_number: str) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT patient_id, id_number, full_name, patient_type, phone "
            "FROM dbo.patients WHERE id_number = ?",
            id_number.strip(),
        )
        row = cursor.fetchone()
        return _patient_from_row(row) if row else None


def find_patient_by_contact(name: str, phone_digits: str) -> dict | None:
    """Same full name and same phone number (digits only): the same person."""
    if not phone_digits:
        return None
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT patient_id, id_number, full_name, patient_type, phone "
            "FROM dbo.patients WHERE LOWER(full_name) = LOWER(?) AND phone IS NOT NULL",
            name.strip(),
        )
        for row in cursor.fetchall():
            digits = "".join(ch for ch in (row[4] or "") if ch.isdigit())
            if digits == phone_digits:
                return _patient_from_row(row)
    return None


def create_patient(id_number: str | None, name: str, patient_type: str, phone: str) -> int:
    """Add a patient. If the ID number belongs to a login account, link them."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                INSERT INTO dbo.patients (id_number, account_id, full_name, patient_type, phone)
                OUTPUT INSERTED.patient_id
                VALUES (?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?), ?, ?, ?)
                """,
                id_number or None, id_number or None, name, patient_type, phone or None,
            )
            return cursor.fetchone()[0]


def update_patient(patient_id: int, name: str, patient_type: str, phone: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "UPDATE dbo.patients SET full_name = ?, patient_type = ?, phone = ?, "
                "updated_at = SYSUTCDATETIME() WHERE patient_id = ?",
                name, patient_type, phone or None, patient_id,
            )


def link_account(id_number: str) -> None:
    """Attach patient records to the login account with the same ID number."""
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "UPDATE dbo.patients "
                "SET account_id = (SELECT account_id FROM dbo.accounts WHERE id_number = ?) "
                "WHERE id_number = ? AND account_id IS NULL",
                id_number, id_number,
            )


def get_profile(id_number: str) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT p.full_name, p.patient_type, p.phone, p.email, p.sex, p.birthdate,
                   p.year_level, p.home_address, p.course, p.section, p.department,
                   p.position, p.emergency_name, p.emergency_relationship,
                   p.emergency_phone, p.blood_type, p.priority_category, p.allergies,
                   p.current_medications, p.medical_conditions, p.photo_url
            FROM dbo.patients p
            JOIN dbo.accounts a ON a.account_id = p.account_id
            WHERE LOWER(a.id_number) = LOWER(?)
            """,
            id_number.strip(),
        )
        row = cursor.fetchone()
        if not row:
            return None
        return {
            "fullName": row[0] or "", "patientType": row[1] or "Other",
            "phone": row[2] or "", "email": row[3] or "",
            "sex": row[4] or "",
            "birthdate": row[5].isoformat() if hasattr(row[5], "isoformat") else (row[5] or ""),
            "yearLevel": row[6] or "", "homeAddress": row[7] or "",
            "course": row[8] or "", "section": row[9] or "",
            "department": row[10] or "", "position": row[11] or "",
            "emergencyName": row[12] or "", "emergencyRelationship": row[13] or "",
            "emergencyPhone": row[14] or "", "bloodType": row[15] or "",
            "priorityCategory": row[16] or "None", "allergies": row[17] or "",
            "medications": row[18] or "", "conditions": row[19] or "",
            "photoUrl": row[20] or "",
        }


def upsert_profile(id_number: str, profile: dict) -> None:
    from datetime import date

    birthdate = profile["birthdate"] or None
    try:
        birthdate = date.fromisoformat(birthdate) if birthdate else None
    except ValueError:
        birthdate = None

    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.patients
                SET full_name = ?, patient_type = ?, phone = ?, email = ?, sex = ?,
                    birthdate = ?, year_level = ?, home_address = ?, course = ?, section = ?,
                    department = ?, position = ?, emergency_name = ?, emergency_relationship = ?,
                    emergency_phone = ?, blood_type = ?, priority_category = ?, allergies = ?,
                    current_medications = ?, medical_conditions = ?, photo_url = ?,
                    account_id = COALESCE(account_id, (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))),
                    updated_at = SYSUTCDATETIME()
                WHERE account_id = (SELECT account_id FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?))
                   OR LOWER(id_number) = LOWER(?)
                """,
                profile["fullName"], profile["patientType"], profile["phone"], profile["email"],
                profile["sex"], birthdate, profile["yearLevel"], profile["homeAddress"],
                profile["course"], profile["section"], profile["department"], profile["position"],
                profile["emergencyName"], profile["emergencyRelationship"], profile["emergencyPhone"],
                profile["bloodType"], profile["priorityCategory"], profile["allergies"],
                profile["medications"], profile["conditions"], profile["photoUrl"],
                id_number.strip(), id_number.strip(), id_number.strip(),
            )
            if cursor.rowcount == 0:
                cursor.execute(
                    """
                    INSERT INTO dbo.patients
                      (id_number, account_id, full_name, patient_type, phone, email, sex, birthdate,
                       year_level, home_address, course, section, department, position,
                       emergency_name, emergency_relationship, emergency_phone, blood_type,
                       priority_category, allergies, current_medications, medical_conditions, photo_url)
                    SELECT ?, account_id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                    FROM dbo.accounts WHERE LOWER(id_number) = LOWER(?)
                    """,
                    id_number.strip(), profile["fullName"], profile["patientType"], profile["phone"],
                    profile["email"], profile["sex"], birthdate, profile["yearLevel"],
                    profile["homeAddress"], profile["course"], profile["section"], profile["department"],
                    profile["position"], profile["emergencyName"], profile["emergencyRelationship"],
                    profile["emergencyPhone"], profile["bloodType"], profile["priorityCategory"],
                    profile["allergies"], profile["medications"], profile["conditions"], profile["photoUrl"],
                    id_number.strip(),
                )


# ------------------------------------------------------------------ visits


def find_active_visit(patient_id: int, visit_date: str) -> int | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT TOP 1 visit_id FROM dbo.visits "
            "WHERE patient_id = ? AND visit_date = ? AND stage <> N'Done' AND removed_at IS NULL",
            patient_id, date.fromisoformat(visit_date),
        )
        row = cursor.fetchone()
        return row[0] if row else None


def create_visit(
    patient_id: int, visit_date: str, scheduled_time: str | None, reason: str,
    stage: str, registered_by: str | None, appointment_id: int | None = None,
) -> int:
    """Create the visit. For an online booking, also mark it checked in (one transaction)."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                INSERT INTO dbo.visits
                  (patient_id, appointment_id, visit_date, scheduled_time, reason, stage, registered_by)
                OUTPUT INSERTED.visit_id
                VALUES (?, ?, ?, ?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                """,
                patient_id, appointment_id, date.fromisoformat(visit_date),
                time.fromisoformat(scheduled_time) if scheduled_time else None,
                reason or None, stage, registered_by,
            )
            visit_id = cursor.fetchone()[0]
            if appointment_id:
                cursor.execute(
                    "UPDATE dbo.appointments SET status = N'checked_in' WHERE appointment_id = ?",
                    appointment_id,
                )
            return visit_id


def get_visit(visit_id: int) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(f"{_VISIT_SELECT} WHERE v.visit_id = ? AND v.removed_at IS NULL", visit_id)
        row = cursor.fetchone()
        return _visit_from_row(row) if row else None


def list_visits(visit_date: str) -> list[dict]:
    """Everyone in the clinic on a day, first come first served."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"{_VISIT_SELECT} WHERE v.visit_date = ? AND v.removed_at IS NULL ORDER BY v.checked_in_at, v.visit_id",
            date.fromisoformat(visit_date),
        )
        return [_visit_from_row(row) for row in cursor.fetchall()]


def list_finished_visits_for(id_number: str) -> list[dict]:
    """A patient's completed visits, newest first (matched by ID number or linked account)."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"""{_VISIT_SELECT}
            WHERE v.stage = N'Done' AND v.removed_at IS NULL
              AND (p.id_number = ?
                   OR p.account_id = (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
            ORDER BY v.visit_date DESC, v.visit_id DESC""",
            id_number, id_number,
        )
        return [_visit_from_row(row) for row in cursor.fetchall()]


def update_visit(visit_id: int, reason: str, scheduled_time: str | None) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "UPDATE dbo.visits SET reason = ?, scheduled_time = ? WHERE visit_id = ?",
                reason or None,
                time.fromisoformat(scheduled_time) if scheduled_time else None,
                visit_id,
            )


def visit_durations(first_day: str) -> list[tuple]:
    """(checked in, completed) times of finished visits since first_day, for the wait-time estimate."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT checked_in_at, completed_at FROM dbo.visits "
            "WHERE stage = N'Done' AND completed_at IS NOT NULL AND removed_at IS NULL AND visit_date >= ?",
            first_day,
        )
        return [(row[0], row[1]) for row in cursor.fetchall()]


def set_stage(visit_id: int, stage: str) -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "UPDATE dbo.visits SET stage = ?, "
                "completed_at = CASE WHEN ? = N'Done' THEN SYSUTCDATETIME() ELSE NULL END "
                "WHERE visit_id = ?",
                stage, stage, visit_id,
            )


def complete_by_nurse(visit_id: int, outcome: str, note: str) -> bool:
    """Closes a visit the nurse handled alone. False when it is no longer With Nurse."""
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                "UPDATE dbo.visits SET stage = N'Done', completed_at = SYSUTCDATETIME(), outcome = ?, outcome_note = ? "
                "WHERE visit_id = ? AND stage = N'With Nurse' AND removed_at IS NULL",
                outcome, note, visit_id,
            )
            return cursor.rowcount == 1


def remove_visit(visit_id: int) -> bool:
    """Hides a patient who has not been seen yet. The row stays in the database.

    Only a visit still at Check-In, with no vitals or consultation, can go. A booking that was
    checked in becomes bookable-for-check-in again, so the patient is not lost.
    """
    with closing(get_connection()) as connection:
        with connection:
            cursor = connection.cursor()
            cursor.execute(
                """
                UPDATE dbo.visits SET removed_at = SYSUTCDATETIME()
                WHERE visit_id = ? AND removed_at IS NULL AND stage = N'Check-In'
                  AND NOT EXISTS (SELECT 1 FROM dbo.vitals WHERE visit_id = ?)
                  AND NOT EXISTS (SELECT 1 FROM dbo.consultations WHERE visit_id = ?)
                """,
                visit_id, visit_id, visit_id,
            )
            if cursor.rowcount == 0:
                return False
            cursor.execute(
                """
                UPDATE dbo.appointments SET status = N'booked'
                WHERE status = N'checked_in'
                  AND appointment_id = (SELECT appointment_id FROM dbo.visits WHERE visit_id = ?)
                """,
                visit_id,
            )
            return True


def get_appointment(reference: str) -> dict | None:
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT appointment_id, booking_reference, service, appointment_date, "
            "appointment_time, patient_name, phone, notes, status, id_number "
            "FROM dbo.appointments WHERE booking_reference = ?",
            reference.strip().upper(),
        )
        row = cursor.fetchone()
        if not row:
            return None
        return {
            "appointment_id": row[0], "reference": row[1], "service": row[2],
            "date": row[3].isoformat(), "time": row[4].strftime("%H:%M"),
            "name": row[5], "phone": row[6], "notes": row[7] or "", "status": row[8],
            "id_number": row[9] or "",
        }


# ------------------------------------------------------ vitals, consultations


def add_vitals(visit_id: int, vitals: dict, notes: str, recorded_by: str) -> None:
    """vitals holds numbers (or None) under bloodPressure, temperature, ..."""
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                """
                INSERT INTO dbo.vitals
                  (visit_id, blood_pressure, temperature_c, pulse_rate, respiratory_rate,
                   weight_kg, height_cm, notes, recorded_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?))
                """,
                visit_id, vitals.get("bloodPressure"), vitals.get("temperature"),
                vitals.get("pulseRate"), vitals.get("respiratoryRate"),
                vitals.get("weight"), vitals.get("height"), notes or None, recorded_by,
            )


def list_vitals(visit_ids: list[int]) -> list[dict]:
    """Every vitals reading for these visits, newest first."""
    if not visit_ids:
        return []
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"""
            SELECT t.vitals_id, t.visit_id, t.blood_pressure, t.temperature_c, t.pulse_rate,
                   t.respiratory_rate, t.weight_kg, t.height_cm, t.notes, t.recorded_at, a.full_name
            FROM dbo.vitals t LEFT JOIN dbo.accounts a ON a.account_id = t.recorded_by
            WHERE t.visit_id IN ({_ids(visit_ids)})
            ORDER BY t.recorded_at DESC, t.vitals_id DESC
            """,
            *visit_ids,
        )
        return [
            {
                "vitals_id": r[0], "visit_id": r[1],
                "vitals": {
                    "bloodPressure": _text(r[2]), "temperature": _text(r[3]),
                    "pulseRate": _text(r[4]), "respiratoryRate": _text(r[5]),
                    "weight": _text(r[6]), "height": _text(r[7]),
                },
                "notes": r[8] or "", "recorded_at": r[9], "by": r[10] or "",
            }
            for r in cursor.fetchall()
        ]


def has_vitals(visit_id: int) -> bool:
    return bool(list_vitals([visit_id]))


def add_consultation(visit_id: int, doctor: str, fields: dict, medications: list[dict]) -> None:
    """`medications`: dicts with instructions, and optionally medicine_id and quantity."""
    try:
        with closing(get_connection()) as connection:
            with connection:
                cursor = connection.cursor()
                cursor.execute(
                    """
                    INSERT INTO dbo.consultations
                      (visit_id, doctor_id, diagnosis, follow_up, self_care, warning_signs, notes)
                    OUTPUT INSERTED.consultation_id
                    VALUES (?, (SELECT account_id FROM dbo.accounts WHERE id_number = ?), ?, ?, ?, ?, ?)
                    """,
                    visit_id, doctor, fields["diagnosis"], fields["followUp"] or None,
                    fields["selfCare"] or None, fields["warningSigns"] or None,
                    fields["notes"] or None,
                )
                consultation_id = cursor.fetchone()[0]
                for item in medications:
                    cursor.execute(
                        "INSERT INTO dbo.prescriptions (consultation_id, medicine_id, instructions, quantity) "
                        "VALUES (?, ?, ?, ?)",
                        consultation_id, item.get("medicine_id"), item["instructions"], item.get("quantity"),
                    )
    except IntegrityError as error:  # the unique rule allows one consultation per visit
        raise HTTPException(
            status_code=409, detail="A consultation was already saved for this visit."
        ) from error


def list_consultations(visit_ids: list[int]) -> list[dict]:
    if not visit_ids:
        return []
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            f"""
            SELECT c.consultation_id, c.visit_id, c.diagnosis, c.follow_up, c.self_care,
                   c.warning_signs, c.notes, c.created_at, d.full_name
            FROM dbo.consultations c LEFT JOIN dbo.accounts d ON d.account_id = c.doctor_id
            WHERE c.visit_id IN ({_ids(visit_ids)})
            ORDER BY c.created_at DESC
            """,
            *visit_ids,
        )
        rows = cursor.fetchall()
        found: dict[int, dict] = {
            r[0]: {
                "consultation_id": r[0], "visit_id": r[1], "diagnosis": r[2],
                "followUp": r[3] or "", "selfCare": r[4] or "", "warningSigns": r[5] or "",
                "notes": r[6] or "", "created_at": r[7], "doctor": r[8] or "", "medications": [],
            }
            for r in rows
        }
        if found:
            cursor.execute(
                f"SELECT consultation_id, instructions FROM dbo.prescriptions "
                f"WHERE consultation_id IN ({_ids(list(found))}) ORDER BY prescription_id",
                *found,
            )
            for consultation_id, instructions in cursor.fetchall():
                found[consultation_id]["medications"].append(instructions)
        return list(found.values())


# ---------------------------------------------------------------- activity


def add_activity(text: str, role: str, id_number: str | None, category: str = "activity") -> None:
    with closing(get_connection()) as connection:
        with connection:
            connection.cursor().execute(
                "INSERT INTO dbo.activity_log (account_id, actor_role, action, category) "
                "VALUES ((SELECT account_id FROM dbo.accounts WHERE id_number = ?), ?, ?, ?)",
                id_number, role, text, category,
            )


def list_activity(limit: int = 8) -> list[dict]:
    """The recent-activity feed on the dashboards. Logins and account changes are not shown there."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT TOP (?) log_id, action, actor_role, created_at FROM dbo.activity_log "
            "WHERE category IS NULL OR category NOT IN (N'login', N'account') "
            "ORDER BY created_at DESC, log_id DESC",
            limit,
        )
        return [
            {"log_id": r[0], "text": r[1], "role": r[2], "created_at": r[3]}
            for r in cursor.fetchall()
        ]


def search_audit(category: str, role: str, query: str, since, until,
                 before: int | None, limit: int) -> list[dict]:
    """Audit entries, newest first. `since`/`until` are UTC times, `before` the last id shown (for "load more")."""
    where, args = [], []
    if category:
        where.append("COALESCE(l.category, N'activity') = ?")
        args.append(category)
    if role:
        where.append("l.actor_role = ?")
        args.append(role)
    if query:
        where.append("(l.action LIKE ? OR a.full_name LIKE ? OR a.id_number LIKE ?)")
        args += [f"%{query}%"] * 3
    if since:
        where.append("l.created_at >= ?")
        args.append(since)
    if until:
        where.append("l.created_at < ?")
        args.append(until)
    if before:
        where.append("l.log_id < ?")
        args.append(before)
    sql = (
        "SELECT TOP (?) l.log_id, l.action, COALESCE(l.category, N'activity'), l.actor_role, l.created_at, "
        "a.full_name, a.id_number FROM dbo.activity_log l LEFT JOIN dbo.accounts a ON a.account_id = l.account_id"
        + (" WHERE " + " AND ".join(where) if where else "")
        + " ORDER BY l.log_id DESC"
    )
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(sql, limit, *args)
        return [
            {"log_id": r[0], "text": r[1], "category": r[2], "role": r[3], "created_at": r[4],
             "actor_name": r[5] or "", "actor_id": r[6] or ""}
            for r in cursor.fetchall()
        ]


def get_photo_by_id_number(id_number: str, visit_date: str) -> str:
    """The profile photo of an account, only if it has a visit today, a document request or a clearance."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT p.photo_url
            FROM dbo.accounts a
            JOIN dbo.patients p ON p.account_id = a.account_id OR LOWER(p.id_number) = LOWER(a.id_number)
            WHERE LOWER(a.id_number) = LOWER(?)
              AND (
                EXISTS (SELECT 1 FROM dbo.document_requests r WHERE r.patient_id = a.account_id)
                OR EXISTS (SELECT 1 FROM dbo.medical_clearances c WHERE c.patient_id = a.account_id)
                OR EXISTS (SELECT 1 FROM dbo.appointments b WHERE LOWER(b.id_number) = LOWER(a.id_number))
                OR EXISTS (SELECT 1 FROM dbo.visits v WHERE v.patient_id = p.patient_id AND v.visit_date = ?)
              )
            """,
            id_number.strip(), date.fromisoformat(visit_date),
        )
        for row in cursor.fetchall():
            if row[0]:
                return row[0]
        return ""


def get_queue_photo(patient_id: int, visit_date: str) -> str:
    """A patient's profile photo, only if they have a visit on this day."""
    with closing(get_connection()) as connection:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT p.photo_url FROM dbo.patients p WHERE p.patient_id = ? "
            "AND EXISTS (SELECT 1 FROM dbo.visits v WHERE v.patient_id = p.patient_id AND v.visit_date = ?)",
            patient_id, date.fromisoformat(visit_date),
        )
        row = cursor.fetchone()
        if not row:
            return ""
        if row[0]:
            return row[0]
        # The visit's row may have no photo while the same person's profile row has one.
        cursor.execute(
            "SELECT p2.photo_url FROM dbo.patients p "
            "JOIN dbo.patients p2 ON p2.account_id = p.account_id OR LOWER(p2.id_number) = LOWER(p.id_number) "
            "WHERE p.patient_id = ? AND LEN(p2.photo_url) > 0 ORDER BY p2.updated_at DESC",
            patient_id,
        )
        other = cursor.fetchone()
        return (other[0] or "") if other else ""
