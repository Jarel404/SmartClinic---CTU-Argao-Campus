/* ============================================================================
   SmartClinic database schema (PostgreSQL / Supabase)

   The same tables as database/schema.sql (SQL Server), written for PostgreSQL.
   Keep the two files in step: a test compares their tables and columns.

   How to run (Supabase): Dashboard > SQL Editor > New query > paste this whole
   file > Run. It is safe to run again: nothing is dropped, and every table or
   column is only created when it does not exist yet.

   Text columns use CITEXT so that ID numbers, emails and searches ignore upper
   and lower case, exactly like SQL Server does.
   ============================================================================ */

CREATE EXTENSION IF NOT EXISTS citext;
CREATE SCHEMA IF NOT EXISTS dbo;

/* ---------------------------------------------------------------------------
   Part 1: accounts and online bookings
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.accounts (
    account_id     INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_accounts PRIMARY KEY,
    id_number      CITEXT  NOT NULL CONSTRAINT UQ_accounts_id_number UNIQUE,
    full_name      CITEXT NOT NULL,
    email          CITEXT NOT NULL CONSTRAINT UQ_accounts_email UNIQUE,
    phone          CITEXT  NOT NULL,
    password_hash  CITEXT NOT NULL,          -- bcrypt hash, never the password
    account_role   CITEXT  NOT NULL
        CONSTRAINT CK_accounts_role CHECK (account_role IN ('user', 'admin', 'secretary', 'nurse', 'doctor')),
    duty_status    CITEXT  NOT NULL
        DEFAULT ('Available')
        CONSTRAINT CK_accounts_duty CHECK (duty_status IN ('Available', 'With patient', 'Off duty')),
    is_active      SMALLINT           NOT NULL DEFAULT (1),
    created_at     TIMESTAMP(3)  NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
CREATE TABLE IF NOT EXISTS dbo.appointments (
    appointment_id     INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_appointments PRIMARY KEY,
    booking_reference  CITEXT  NOT NULL CONSTRAINT UQ_appointments_reference UNIQUE,   -- SC-A1B2C3D4
    service            CITEXT  NOT NULL
        CONSTRAINT CK_appointments_service CHECK (service IN ('consultation', 'referral', 'physical')),
    appointment_date   DATE          NOT NULL,
    appointment_time   TIME(0)       NOT NULL,
    end_time           TIME(0)       NOT NULL,
    patient_name       CITEXT  NOT NULL,
    phone              CITEXT  NOT NULL,
    notes              CITEXT NULL,
    id_number          CITEXT  NULL,   -- the signed-in patient who booked (for the profile photo)
    status             CITEXT  NOT NULL
        DEFAULT ('booked')
        CONSTRAINT CK_appointments_status CHECK (status IN ('booked', 'checked_in', 'completed', 'no_show')),
    created_at         TIMESTAMP(3)  NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    -- Two people cannot hold the same time slot. The API turns this into
    -- "Sorry, that time was just booked."
    CONSTRAINT UQ_appointments_slot UNIQUE (appointment_date, appointment_time),
    CONSTRAINT CK_appointments_times CHECK (end_time > appointment_time)
);
CREATE INDEX IF NOT EXISTS IX_appointments_phone ON dbo.appointments (phone);
/* ---------------------------------------------------------------------------
   Part 2: patients and visits (the queue)
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.patients (
    patient_id              INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_patients PRIMARY KEY,
    id_number               CITEXT  NULL,      -- school or staff ID; walk-ins may not have one
    account_id              INT           NULL
        CONSTRAINT FK_patients_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
    full_name               CITEXT NOT NULL,
    patient_type            CITEXT  NOT NULL DEFAULT ('Other')
        CONSTRAINT CK_patients_type CHECK (patient_type IN ('Student', 'Teacher', 'Worker', 'Other')),
    phone                   CITEXT  NULL,
    email                   CITEXT NULL,
    sex                     CITEXT  NULL,
    birthdate               DATE          NULL,
    course                  CITEXT  NULL,
    year_level              CITEXT  NULL,
    section                 CITEXT  NULL,
    department              CITEXT  NULL,
    position                CITEXT  NULL,
    home_address            CITEXT NULL,
    emergency_name          CITEXT NULL,
    emergency_relationship  CITEXT  NULL,
    emergency_phone         CITEXT  NULL,
    blood_type              CITEXT   NULL,
    priority_category       CITEXT  NULL,
    allergies               CITEXT NULL,
    current_medications     CITEXT NULL,
    medical_conditions      CITEXT NULL,
    photo_url               TEXT NULL,
    created_at              TIMESTAMP(3)  NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    updated_at              TIMESTAMP(3)  NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
-- ID numbers are unique, but many walk-ins can have none (NULL).
CREATE UNIQUE INDEX IF NOT EXISTS UX_patients_id_number ON dbo.patients (id_number) WHERE id_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS IX_patients_name ON dbo.patients (full_name);
/* Profile columns for existing SmartClinic databases. */
ALTER TABLE dbo.appointments ADD COLUMN IF NOT EXISTS id_number CITEXT NULL;
ALTER TABLE dbo.patients ADD COLUMN IF NOT EXISTS sex CITEXT NULL;
ALTER TABLE dbo.patients ADD COLUMN IF NOT EXISTS birthdate DATE NULL;
ALTER TABLE dbo.patients ADD COLUMN IF NOT EXISTS year_level CITEXT NULL;
ALTER TABLE dbo.patients ADD COLUMN IF NOT EXISTS blood_type CITEXT NULL;
ALTER TABLE dbo.patients ADD COLUMN IF NOT EXISTS priority_category CITEXT NULL;
ALTER TABLE dbo.patients ADD COLUMN IF NOT EXISTS photo_url TEXT NULL;
CREATE TABLE IF NOT EXISTS dbo.visits (
    visit_id               INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_visits PRIMARY KEY,
    patient_id             INT NOT NULL CONSTRAINT FK_visits_patient REFERENCES dbo.patients (patient_id),
    appointment_id         INT NULL
        CONSTRAINT FK_visits_appointment REFERENCES dbo.appointments (appointment_id) ON DELETE SET NULL,
    visit_date             DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'utc' + interval '8 hours')::date),   -- today in Manila (UTC+8)
    scheduled_time         TIME(0) NULL,                -- NULL means walk-in
    reason                 CITEXT NULL,
    stage                  CITEXT NOT NULL DEFAULT ('Check-In')
        CONSTRAINT CK_visits_stage CHECK (stage IN ('Check-In', 'With Nurse', 'With Doctor', 'Done')),
    registered_by          INT NULL CONSTRAINT FK_visits_registered_by REFERENCES dbo.accounts (account_id),
    checked_in_at          TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    completed_at           TIMESTAMP(3) NULL
);
CREATE INDEX IF NOT EXISTS IX_visits_date_stage ON dbo.visits (visit_date, stage);
CREATE INDEX IF NOT EXISTS IX_visits_patient ON dbo.visits (patient_id, visit_date DESC);
/* ---------------------------------------------------------------------------
   Part 3: vitals (nurse) and consultations (doctor)
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.vitals (
    vitals_id         INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_vitals PRIMARY KEY,
    visit_id          INT NOT NULL CONSTRAINT FK_vitals_visit REFERENCES dbo.visits (visit_id) ON DELETE CASCADE,
    blood_pressure    CITEXT  NULL,                                                  -- 120/80
    temperature_c     DECIMAL(4,1)  NULL CONSTRAINT CK_vitals_temp   CHECK (temperature_c   BETWEEN 30 AND 45),
    pulse_rate        SMALLINT      NULL CONSTRAINT CK_vitals_pulse  CHECK (pulse_rate      BETWEEN 20 AND 250),
    respiratory_rate  SMALLINT      NULL CONSTRAINT CK_vitals_resp   CHECK (respiratory_rate BETWEEN 4 AND 80),
    weight_kg         DECIMAL(5,1)  NULL CONSTRAINT CK_vitals_weight CHECK (weight_kg       BETWEEN 1 AND 400),
    height_cm         DECIMAL(4,1)  NULL CONSTRAINT CK_vitals_height CHECK (height_cm       BETWEEN 30 AND 260),
    notes             CITEXT NULL,      -- complaints and observations
    recorded_by       INT NULL CONSTRAINT FK_vitals_recorded_by REFERENCES dbo.accounts (account_id),
    recorded_at       TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
CREATE INDEX IF NOT EXISTS IX_vitals_visit ON dbo.vitals (visit_id);
CREATE TABLE IF NOT EXISTS dbo.consultations (
    consultation_id  INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_consultations PRIMARY KEY,
    visit_id         INT NOT NULL
        CONSTRAINT FK_consultations_visit REFERENCES dbo.visits (visit_id) ON DELETE CASCADE,
    doctor_id        INT NULL CONSTRAINT FK_consultations_doctor REFERENCES dbo.accounts (account_id),
    diagnosis        CITEXT NOT NULL,
    follow_up        CITEXT NULL,
    self_care        CITEXT NULL,
    warning_signs    CITEXT NULL,
    notes            CITEXT NULL,
    created_at       TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    CONSTRAINT UQ_consultations_visit UNIQUE (visit_id)      -- one consultation per visit
);
CREATE TABLE IF NOT EXISTS dbo.patient_documents (
    document_id  INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_patient_documents PRIMARY KEY,
    patient_id   INT NOT NULL CONSTRAINT FK_documents_patient REFERENCES dbo.patients (patient_id) ON DELETE CASCADE,
    visit_id     INT NULL CONSTRAINT FK_documents_visit REFERENCES dbo.visits (visit_id),
    doc_type     CITEXT NOT NULL DEFAULT ('Other')
        CONSTRAINT CK_documents_type CHECK (doc_type IN ('Referral', 'Result', 'Certificate', 'Prescription', 'Other')),
    title        CITEXT NOT NULL,
    file_url     CITEXT NULL,
    created_by   INT NULL CONSTRAINT FK_documents_created_by REFERENCES dbo.accounts (account_id),
    created_at   TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
CREATE INDEX IF NOT EXISTS IX_documents_patient ON dbo.patient_documents (patient_id, created_at DESC);
/* ---------------------------------------------------------------------------
   Part 4: medicine inventory and prescriptions
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.medicines (
    medicine_id     INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_medicines PRIMARY KEY,
    name            CITEXT NOT NULL CONSTRAINT UQ_medicines_name UNIQUE,   -- Paracetamol 500 mg
    unit            CITEXT  NOT NULL DEFAULT ('tablet'),
    stock_quantity  INT NOT NULL DEFAULT (0)
        CONSTRAINT CK_medicines_stock CHECK (stock_quantity >= 0),
    reorder_level   INT NOT NULL DEFAULT (20)
        CONSTRAINT CK_medicines_reorder CHECK (reorder_level >= 0),
    expiry_date     DATE NULL,
    is_active       SMALLINT NOT NULL DEFAULT (1),
    updated_at      TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
CREATE TABLE IF NOT EXISTS dbo.prescriptions (
    prescription_id  INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_prescriptions PRIMARY KEY,
    consultation_id  INT NOT NULL
        CONSTRAINT FK_prescriptions_consultation REFERENCES dbo.consultations (consultation_id) ON DELETE CASCADE,
    medicine_id      INT NULL CONSTRAINT FK_prescriptions_medicine REFERENCES dbo.medicines (medicine_id),
    instructions     CITEXT NOT NULL,       -- "Paracetamol 500 mg, every 6 hours"
    quantity         INT NULL CONSTRAINT CK_prescriptions_qty CHECK (quantity > 0),
    dispensed        SMALLINT NOT NULL DEFAULT (0)
);
CREATE INDEX IF NOT EXISTS IX_prescriptions_consultation ON dbo.prescriptions (consultation_id);
CREATE TABLE IF NOT EXISTS dbo.stock_movements (
    movement_id      INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_stock_movements PRIMARY KEY,
    medicine_id      INT NOT NULL CONSTRAINT FK_stock_medicine REFERENCES dbo.medicines (medicine_id),
    change_quantity  INT NOT NULL CONSTRAINT CK_stock_change CHECK (change_quantity <> 0),   -- + restock, - dispensed
    reason           CITEXT NOT NULL,
    prescription_id  INT NULL
        CONSTRAINT FK_stock_prescription REFERENCES dbo.prescriptions (prescription_id) ON DELETE SET NULL,
    created_by       INT NULL CONSTRAINT FK_stock_created_by REFERENCES dbo.accounts (account_id),
    created_at       TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
CREATE INDEX IF NOT EXISTS IX_stock_medicine ON dbo.stock_movements (medicine_id, created_at DESC);
/* ---------------------------------------------------------------------------
   Part 5: clinic hours and activity log
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.clinic_hours (
    hours_id     INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_clinic_hours PRIMARY KEY,
    label        CITEXT NOT NULL,             -- "Weekdays", "Saturday morning"
    day_of_week  SMALLINT NOT NULL CONSTRAINT CK_hours_day CHECK (day_of_week BETWEEN 0 AND 6),   -- 0 = Sunday
    open_time    TIME(0) NOT NULL,
    close_time   TIME(0) NOT NULL,
    CONSTRAINT CK_hours_range CHECK (close_time > open_time),
    CONSTRAINT UQ_hours_session UNIQUE (day_of_week, open_time)
);
-- Same hours the booking page uses today (Mon to Fri 8-5 and 6-9 PM, Sat 8-12 and 1-5).
INSERT INTO dbo.clinic_hours (label, day_of_week, open_time, close_time)
SELECT v.label, v.day_no, v.open_time::time, v.close_time::time
FROM (VALUES
    ('Weekdays', 1, '08:00', '17:00'), ('Weekdays', 2, '08:00', '17:00'), ('Weekdays', 3, '08:00', '17:00'),
    ('Weekdays', 4, '08:00', '17:00'), ('Weekdays', 5, '08:00', '17:00'),
    ('Weekday evenings', 1, '18:00', '21:00'), ('Weekday evenings', 2, '18:00', '21:00'),
    ('Weekday evenings', 3, '18:00', '21:00'), ('Weekday evenings', 4, '18:00', '21:00'),
    ('Weekday evenings', 5, '18:00', '21:00'),
    ('Saturday morning', 6, '08:00', '12:00'), ('Saturday afternoon', 6, '13:00', '17:00')
) AS v (label, day_no, open_time, close_time)
WHERE NOT EXISTS (SELECT 1 FROM dbo.clinic_hours);
CREATE TABLE IF NOT EXISTS dbo.activity_log (
    log_id      INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_activity_log PRIMARY KEY,
    account_id  INT NULL CONSTRAINT FK_activity_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
    actor_role  CITEXT  NOT NULL,
    action      CITEXT NOT NULL,
    created_at  TIMESTAMP(3)  NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
CREATE INDEX IF NOT EXISTS IX_activity_created ON dbo.activity_log (created_at DESC);
/* In-app notifications: one row per person who should see the message. */
CREATE TABLE IF NOT EXISTS dbo.notifications (
    notification_id INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_notifications PRIMARY KEY,
    account_id      INT NOT NULL CONSTRAINT FK_notifications_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
    kind            CITEXT  NOT NULL DEFAULT ('info'),
    message         CITEXT NOT NULL,
    is_read         SMALLINT           NOT NULL DEFAULT (0),
    created_at      TIMESTAMP(3)  NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
CREATE INDEX IF NOT EXISTS IX_notifications_account ON dbo.notifications (account_id, is_read, created_at DESC);
/* ---------------------------------------------------------------------------
   Part 6: login sessions and password-reset codes
   Only SHA-256 hashes are stored, never the token or the 6-digit code itself.
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.user_sessions (
    session_id   INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_user_sessions PRIMARY KEY,
    token_hash   CHAR(64) NOT NULL CONSTRAINT UQ_user_sessions_token UNIQUE,
    account_id   INT NOT NULL
        CONSTRAINT FK_user_sessions_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
    created_at   TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    expires_at   TIMESTAMP(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS IX_user_sessions_account ON dbo.user_sessions (account_id);
CREATE INDEX IF NOT EXISTS IX_user_sessions_expires ON dbo.user_sessions (expires_at);
CREATE TABLE IF NOT EXISTS dbo.password_resets (
    account_id        INT NOT NULL CONSTRAINT PK_password_resets PRIMARY KEY
        CONSTRAINT FK_password_resets_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
    otp_hash          CHAR(64) NOT NULL,
    reset_token_hash  CHAR(64) NULL,                   -- set after the code is verified
    attempts          INT NOT NULL DEFAULT (0),
    expires_at        TIMESTAMP(3) NOT NULL
);
/* A patient who changes their email gets a code at the NEW address. The new address is only
   saved to the account after the code is entered. One change in progress per account. */
CREATE TABLE IF NOT EXISTS dbo.email_changes (
    account_id  INT NOT NULL CONSTRAINT PK_email_changes PRIMARY KEY
        CONSTRAINT FK_email_changes_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
    new_email   CITEXT NOT NULL,
    otp_hash    CHAR(64) NOT NULL,
    attempts    INT NOT NULL DEFAULT (0),
    expires_at  TIMESTAMP(3) NOT NULL
);
/* ---------------------------------------------------------------------------
   Part 7: physical examination schedule (posted by the secretary, read by students)
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.exam_schedules (
    schedule_id  INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_exam_schedules PRIMARY KEY,
    exam_date    DATE NOT NULL,
    course       CITEXT NOT NULL,              -- "BS-Information Technology 1"
    note         CITEXT NULL,                 -- "Kahimsug Center, 8 AM to 4 PM"
    created_by   INT NULL CONSTRAINT FK_exam_schedules_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
    created_at   TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    CONSTRAINT UQ_exam_schedules_day_course UNIQUE (exam_date, course)
);
/* Days the clinic doctor is on campus. The secretary posts them; patients read them. */
CREATE TABLE IF NOT EXISTS dbo.doctor_availability (
    availability_id INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_doctor_availability PRIMARY KEY,
    avail_date      DATE NOT NULL CONSTRAINT UQ_doctor_availability_date UNIQUE,
    start_time      CITEXT NOT NULL,            -- "09:00"
    end_time        CITEXT NOT NULL,            -- "15:00"
    note            CITEXT NULL,              -- "Physical examination day"
    created_by      INT NULL CONSTRAINT FK_doctor_availability_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
    created_at      TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'))
);
/* ---------------------------------------------------------------------------
   Part 8: document requests (patients ask, nurse and doctor answer)
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.document_requests (
    request_id     INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_document_requests PRIMARY KEY,
    patient_id     INT NOT NULL CONSTRAINT FK_docreq_patient REFERENCES dbo.accounts (account_id),
    doc_type       CITEXT NOT NULL
        CONSTRAINT CK_docreq_type CHECK (doc_type IN ('excuse', 'referral')),
    reason         CITEXT NOT NULL,           -- why the patient needs it (private)
    absent_from    DATE NULL,                        -- excuse slip: days the patient asks to be excused
    absent_to      DATE NULL,
    status         CITEXT NOT NULL DEFAULT ('pending')
        CONSTRAINT CK_docreq_status CHECK (status IN ('pending', 'issued', 'declined', 'cancelled')),
    handled_by     INT NULL CONSTRAINT FK_docreq_handler REFERENCES dbo.accounts (account_id),
    response       CITEXT NULL,               -- optional message when issued, required when declined
    issue_from     DATE NULL,                        -- what is printed on the issued document
    issue_to       DATE NULL,
    referred_to    CITEXT NULL,
    remarks        CITEXT NULL,
    created_at     TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    handled_at     TIMESTAMP(3) NULL,
    attachment_name CITEXT NULL,              -- the signed PDF the staff uploaded (optional)
    attachment_size INT NULL,
    attachment_data BYTEA NULL
);
-- For databases that already have the table from an earlier run of this script.
ALTER TABLE dbo.document_requests ADD COLUMN IF NOT EXISTS attachment_name CITEXT NULL;
ALTER TABLE dbo.document_requests ADD COLUMN IF NOT EXISTS attachment_size INT NULL;
ALTER TABLE dbo.document_requests ADD COLUMN IF NOT EXISTS attachment_data BYTEA NULL;
/* ---------------------------------------------------------------------------
   Part 9: "delete" hides a row but keeps it for the record
   --------------------------------------------------------------------------- */

ALTER TABLE dbo.visits ADD COLUMN IF NOT EXISTS removed_at TIMESTAMP(3) NULL;
ALTER TABLE dbo.medicines ADD COLUMN IF NOT EXISTS removed_at TIMESTAMP(3) NULL;
-- A visit the nurse finished without a doctor keeps what happened (outcome) and a short note.
ALTER TABLE dbo.visits ADD COLUMN IF NOT EXISTS outcome CITEXT NULL;
ALTER TABLE dbo.visits ADD COLUMN IF NOT EXISTS outcome_note CITEXT NULL;
ALTER TABLE dbo.document_requests ADD COLUMN IF NOT EXISTS hidden_by_patient SMALLINT NOT NULL DEFAULT (0);
ALTER TABLE dbo.document_requests ADD COLUMN IF NOT EXISTS hidden_by_staff SMALLINT NOT NULL DEFAULT (0);
/* Audit log: what kind of event each activity_log row is (login, document, queue ...). */
ALTER TABLE dbo.activity_log ADD COLUMN IF NOT EXISTS category CITEXT NULL;
/* ---------------------------------------------------------------------------
   Part 10: announcements (posted by the secretary, shown on the home page)
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.announcements (
    announcement_id INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_announcements PRIMARY KEY,
    title           CITEXT NOT NULL,
    body            CITEXT NOT NULL,
    show_until      DATE NULL,                       -- last day it is shown; NULL = until removed
    created_by      INT NULL CONSTRAINT FK_announcements_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
    created_at      TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    removed_at      TIMESTAMP(3) NULL                -- "delete" hides it but keeps the row
);
/* ---------------------------------------------------------------------------
   Part 11: too many wrong passwords lock the ID number for a while
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.login_throttle (
    id_key          CITEXT NOT NULL CONSTRAINT PK_login_throttle PRIMARY KEY,  -- the ID number, lower case
    failed_count    INT NOT NULL DEFAULT (0),
    last_failed_at  TIMESTAMP(3) NOT NULL,
    locked_until    TIMESTAMP(3) NULL
);
/* ---------------------------------------------------------------------------
   Part 12: medical clearance (nurse checks the requirements, doctor decides)
   --------------------------------------------------------------------------- */

CREATE TABLE IF NOT EXISTS dbo.medical_clearances (
    clearance_id       INT GENERATED ALWAYS AS IDENTITY NOT NULL CONSTRAINT PK_medical_clearances PRIMARY KEY,
    patient_id         INT NOT NULL CONSTRAINT FK_clearances_patient REFERENCES dbo.accounts (account_id),
    school_year        CITEXT NOT NULL,                -- "2026-2027"
    course             CITEXT NULL,                   -- copied from the profile when it was opened
    year_level         CITEXT NULL,
    requirement_group  CITEXT NOT NULL,               -- general / food / marine
    received           TEXT NOT NULL DEFAULT ('[]'),  -- JSON list of items the nurse ticked
    nurse_notes        CITEXT NULL,
    status             CITEXT NOT NULL DEFAULT ('screening')
                       CONSTRAINT CK_clearances_status CHECK (status IN ('screening', 'ready', 'issued')),
    checked_by         INT NULL CONSTRAINT FK_clearances_nurse REFERENCES dbo.accounts (account_id),
    sent_at            TIMESTAMP(3) NULL,
    decision           CITEXT NULL
                       CONSTRAINT CK_clearances_decision CHECK (decision IS NULL OR decision IN ('fit', 'fit_with_remarks', 'not_cleared')),
    remarks            CITEXT NULL,
    decided_by         INT NULL CONSTRAINT FK_clearances_doctor REFERENCES dbo.accounts (account_id),
    decided_at         TIMESTAMP(3) NULL,
    created_at         TIMESTAMP(3) NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')),
    CONSTRAINT UQ_clearances_patient_year UNIQUE (patient_id, school_year)
);
