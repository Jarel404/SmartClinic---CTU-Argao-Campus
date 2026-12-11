/* ============================================================================
   SmartClinic database schema (SQL Server / SSMS)

   How to run:
     1. Open this file in SSMS and connect to your server
        (for example (localdb)\MSSQLLocalDB).
     2. Press F5 (Execute). It is safe to run again: nothing is dropped,
        and every table is only created when it does not exist yet.

   Part 1  accounts, appointments   -> what the backend code already uses
   Part 2  patients and visits      -> the clinic queue
   Part 3  vitals and consultations -> nurse and doctor records
   Part 4  medicines                -> inventory and prescriptions
   Part 5  clinic hours, activity   -> admin and secretary tools
   Part 6  login sessions, reset codes -> kept in the database (hashes only)
   ============================================================================ */

IF DB_ID(N'SmartClinic') IS NULL
    CREATE DATABASE SmartClinic;
GO

USE SmartClinic;
GO

/* ---------------------------------------------------------------------------
   Part 1: accounts and online bookings
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.accounts', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.accounts (
        account_id     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_accounts PRIMARY KEY,
        id_number      NVARCHAR(50)  NOT NULL CONSTRAINT UQ_accounts_id_number UNIQUE,
        full_name      NVARCHAR(120) NOT NULL,
        email          NVARCHAR(254) NOT NULL CONSTRAINT UQ_accounts_email UNIQUE,
        phone          NVARCHAR(30)  NOT NULL,
        password_hash  NVARCHAR(100) NOT NULL,          -- bcrypt hash, never the password
        account_role   NVARCHAR(20)  NOT NULL
            CONSTRAINT CK_accounts_role CHECK (account_role IN (N'user', N'admin', N'secretary', N'nurse', N'doctor')),
        duty_status    NVARCHAR(20)  NOT NULL
            CONSTRAINT DF_accounts_duty DEFAULT (N'Available')
            CONSTRAINT CK_accounts_duty CHECK (duty_status IN (N'Available', N'With patient', N'Off duty')),
        is_active      BIT           NOT NULL CONSTRAINT DF_accounts_active DEFAULT (1),
        created_at     DATETIME2(3)  NOT NULL CONSTRAINT DF_accounts_created DEFAULT (SYSUTCDATETIME())
    );
END
GO

IF OBJECT_ID(N'dbo.appointments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.appointments (
        appointment_id     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_appointments PRIMARY KEY,
        booking_reference  NVARCHAR(20)  NOT NULL CONSTRAINT UQ_appointments_reference UNIQUE,   -- SC-A1B2C3D4
        service            NVARCHAR(20)  NOT NULL
            CONSTRAINT CK_appointments_service CHECK (service IN (N'consultation', N'referral', N'physical')),
        appointment_date   DATE          NOT NULL,
        appointment_time   TIME(0)       NOT NULL,
        end_time           TIME(0)       NOT NULL,
        patient_name       NVARCHAR(80)  NOT NULL,
        phone              NVARCHAR(30)  NOT NULL,
        notes              NVARCHAR(300) NULL,
        id_number          NVARCHAR(50)  NULL,   -- the signed-in patient who booked (for the profile photo)
        status             NVARCHAR(20)  NOT NULL
            CONSTRAINT DF_appointments_status DEFAULT (N'booked')
            CONSTRAINT CK_appointments_status CHECK (status IN (N'booked', N'checked_in', N'completed', N'no_show')),
        created_at         DATETIME2(3)  NOT NULL CONSTRAINT DF_appointments_created DEFAULT (SYSUTCDATETIME()),
        -- Two people cannot hold the same time slot. The API turns this into
        -- "Sorry, that time was just booked."
        CONSTRAINT UQ_appointments_slot UNIQUE (appointment_date, appointment_time),
        CONSTRAINT CK_appointments_times CHECK (end_time > appointment_time)
    );
    CREATE INDEX IX_appointments_phone ON dbo.appointments (phone);
END
GO

/* ---------------------------------------------------------------------------
   Part 2: patients and visits (the queue)
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.patients', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.patients (
        patient_id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patients PRIMARY KEY,
        id_number               NVARCHAR(50)  NULL,      -- school or staff ID; walk-ins may not have one
        account_id              INT           NULL
            CONSTRAINT FK_patients_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
        full_name               NVARCHAR(120) NOT NULL,
        patient_type            NVARCHAR(20)  NOT NULL CONSTRAINT DF_patients_type DEFAULT (N'Other')
            CONSTRAINT CK_patients_type CHECK (patient_type IN (N'Student', N'Teacher', N'Worker', N'Other')),
        phone                   NVARCHAR(30)  NULL,
        email                   NVARCHAR(254) NULL,
        sex                     NVARCHAR(20)  NULL,
        birthdate               DATE          NULL,
        course                  NVARCHAR(80)  NULL,
        year_level              NVARCHAR(20)  NULL,
        section                 NVARCHAR(40)  NULL,
        department              NVARCHAR(80)  NULL,
        position                NVARCHAR(80)  NULL,
        home_address            NVARCHAR(255) NULL,
        emergency_name          NVARCHAR(120) NULL,
        emergency_relationship  NVARCHAR(60)  NULL,
        emergency_phone         NVARCHAR(30)  NULL,
        blood_type              NVARCHAR(5)   NULL,
        priority_category       NVARCHAR(30)  NULL,
        allergies               NVARCHAR(500) NULL,
        current_medications     NVARCHAR(500) NULL,
        medical_conditions      NVARCHAR(500) NULL,
        photo_url               NVARCHAR(MAX) NULL,
        created_at              DATETIME2(3)  NOT NULL CONSTRAINT DF_patients_created DEFAULT (SYSUTCDATETIME()),
        updated_at              DATETIME2(3)  NOT NULL CONSTRAINT DF_patients_updated DEFAULT (SYSUTCDATETIME())
    );
    -- ID numbers are unique, but many walk-ins can have none (NULL).
    CREATE UNIQUE INDEX UX_patients_id_number ON dbo.patients (id_number) WHERE id_number IS NOT NULL;
    CREATE INDEX IX_patients_name ON dbo.patients (full_name);
END
GO

/* Profile columns for existing SmartClinic databases. */
IF COL_LENGTH(N'dbo.appointments', N'id_number') IS NULL ALTER TABLE dbo.appointments ADD id_number NVARCHAR(50) NULL;
IF COL_LENGTH(N'dbo.patients', N'sex') IS NULL ALTER TABLE dbo.patients ADD sex NVARCHAR(20) NULL;
IF COL_LENGTH(N'dbo.patients', N'birthdate') IS NULL ALTER TABLE dbo.patients ADD birthdate DATE NULL;
IF COL_LENGTH(N'dbo.patients', N'year_level') IS NULL ALTER TABLE dbo.patients ADD year_level NVARCHAR(20) NULL;
IF COL_LENGTH(N'dbo.patients', N'blood_type') IS NULL ALTER TABLE dbo.patients ADD blood_type NVARCHAR(5) NULL;
IF COL_LENGTH(N'dbo.patients', N'priority_category') IS NULL ALTER TABLE dbo.patients ADD priority_category NVARCHAR(30) NULL;
IF COL_LENGTH(N'dbo.patients', N'photo_url') IS NULL ALTER TABLE dbo.patients ADD photo_url NVARCHAR(MAX) NULL;
GO

IF OBJECT_ID(N'dbo.visits', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.visits (
        visit_id               INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_visits PRIMARY KEY,
        patient_id             INT NOT NULL CONSTRAINT FK_visits_patient REFERENCES dbo.patients (patient_id),
        appointment_id         INT NULL
            CONSTRAINT FK_visits_appointment REFERENCES dbo.appointments (appointment_id) ON DELETE SET NULL,
        visit_date             DATE NOT NULL CONSTRAINT DF_visits_date DEFAULT (CONVERT(date, DATEADD(HOUR, 8, SYSUTCDATETIME()))),   -- today in Manila (UTC+8)
        scheduled_time         TIME(0) NULL,                -- NULL means walk-in
        reason                 NVARCHAR(300) NULL,
        stage                  NVARCHAR(20) NOT NULL CONSTRAINT DF_visits_stage DEFAULT (N'Check-In')
            CONSTRAINT CK_visits_stage CHECK (stage IN (N'Check-In', N'With Nurse', N'With Doctor', N'Done')),
        registered_by          INT NULL CONSTRAINT FK_visits_registered_by REFERENCES dbo.accounts (account_id),
        checked_in_at          DATETIME2(3) NOT NULL CONSTRAINT DF_visits_checkin DEFAULT (SYSUTCDATETIME()),
        completed_at           DATETIME2(3) NULL
    );
    CREATE INDEX IX_visits_date_stage ON dbo.visits (visit_date, stage);
    CREATE INDEX IX_visits_patient ON dbo.visits (patient_id, visit_date DESC);
END
GO

/* ---------------------------------------------------------------------------
   Part 3: vitals (nurse) and consultations (doctor)
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.vitals', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.vitals (
        vitals_id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_vitals PRIMARY KEY,
        visit_id          INT NOT NULL CONSTRAINT FK_vitals_visit REFERENCES dbo.visits (visit_id) ON DELETE CASCADE,
        blood_pressure    NVARCHAR(10)  NULL,                                                  -- 120/80
        temperature_c     DECIMAL(4,1)  NULL CONSTRAINT CK_vitals_temp   CHECK (temperature_c   BETWEEN 30 AND 45),
        pulse_rate        SMALLINT      NULL CONSTRAINT CK_vitals_pulse  CHECK (pulse_rate      BETWEEN 20 AND 250),
        respiratory_rate  SMALLINT      NULL CONSTRAINT CK_vitals_resp   CHECK (respiratory_rate BETWEEN 4 AND 80),
        weight_kg         DECIMAL(5,1)  NULL CONSTRAINT CK_vitals_weight CHECK (weight_kg       BETWEEN 1 AND 400),
        height_cm         DECIMAL(4,1)  NULL CONSTRAINT CK_vitals_height CHECK (height_cm       BETWEEN 30 AND 260),
        notes             NVARCHAR(500) NULL,      -- complaints and observations
        recorded_by       INT NULL CONSTRAINT FK_vitals_recorded_by REFERENCES dbo.accounts (account_id),
        recorded_at       DATETIME2(3) NOT NULL CONSTRAINT DF_vitals_recorded DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_vitals_visit ON dbo.vitals (visit_id);
END
GO

IF OBJECT_ID(N'dbo.consultations', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.consultations (
        consultation_id  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_consultations PRIMARY KEY,
        visit_id         INT NOT NULL
            CONSTRAINT FK_consultations_visit REFERENCES dbo.visits (visit_id) ON DELETE CASCADE,
        doctor_id        INT NULL CONSTRAINT FK_consultations_doctor REFERENCES dbo.accounts (account_id),
        diagnosis        NVARCHAR(500) NOT NULL,
        follow_up        NVARCHAR(300) NULL,
        self_care        NVARCHAR(500) NULL,
        warning_signs    NVARCHAR(500) NULL,
        notes            NVARCHAR(1000) NULL,
        created_at       DATETIME2(3) NOT NULL CONSTRAINT DF_consultations_created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_consultations_visit UNIQUE (visit_id)      -- one consultation per visit
    );
END
GO

IF OBJECT_ID(N'dbo.patient_documents', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.patient_documents (
        document_id  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_patient_documents PRIMARY KEY,
        patient_id   INT NOT NULL CONSTRAINT FK_documents_patient REFERENCES dbo.patients (patient_id) ON DELETE CASCADE,
        visit_id     INT NULL CONSTRAINT FK_documents_visit REFERENCES dbo.visits (visit_id),
        doc_type     NVARCHAR(30) NOT NULL CONSTRAINT DF_documents_type DEFAULT (N'Other')
            CONSTRAINT CK_documents_type CHECK (doc_type IN (N'Referral', N'Result', N'Certificate', N'Prescription', N'Other')),
        title        NVARCHAR(150) NOT NULL,
        file_url     NVARCHAR(500) NULL,
        created_by   INT NULL CONSTRAINT FK_documents_created_by REFERENCES dbo.accounts (account_id),
        created_at   DATETIME2(3) NOT NULL CONSTRAINT DF_documents_created DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_documents_patient ON dbo.patient_documents (patient_id, created_at DESC);
END
GO

/* ---------------------------------------------------------------------------
   Part 4: medicine inventory and prescriptions
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.medicines', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.medicines (
        medicine_id     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_medicines PRIMARY KEY,
        name            NVARCHAR(120) NOT NULL CONSTRAINT UQ_medicines_name UNIQUE,   -- Paracetamol 500 mg
        unit            NVARCHAR(30)  NOT NULL CONSTRAINT DF_medicines_unit DEFAULT (N'tablet'),
        stock_quantity  INT NOT NULL CONSTRAINT DF_medicines_stock DEFAULT (0)
            CONSTRAINT CK_medicines_stock CHECK (stock_quantity >= 0),
        reorder_level   INT NOT NULL CONSTRAINT DF_medicines_reorder DEFAULT (20)
            CONSTRAINT CK_medicines_reorder CHECK (reorder_level >= 0),
        expiry_date     DATE NULL,
        is_active       BIT NOT NULL CONSTRAINT DF_medicines_active DEFAULT (1),
        updated_at      DATETIME2(3) NOT NULL CONSTRAINT DF_medicines_updated DEFAULT (SYSUTCDATETIME())
    );
END
GO

IF OBJECT_ID(N'dbo.prescriptions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.prescriptions (
        prescription_id  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_prescriptions PRIMARY KEY,
        consultation_id  INT NOT NULL
            CONSTRAINT FK_prescriptions_consultation REFERENCES dbo.consultations (consultation_id) ON DELETE CASCADE,
        medicine_id      INT NULL CONSTRAINT FK_prescriptions_medicine REFERENCES dbo.medicines (medicine_id),
        instructions     NVARCHAR(200) NOT NULL,       -- "Paracetamol 500 mg, every 6 hours"
        quantity         INT NULL CONSTRAINT CK_prescriptions_qty CHECK (quantity > 0),
        dispensed        BIT NOT NULL CONSTRAINT DF_prescriptions_dispensed DEFAULT (0)
    );
    CREATE INDEX IX_prescriptions_consultation ON dbo.prescriptions (consultation_id);
END
GO

IF OBJECT_ID(N'dbo.stock_movements', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.stock_movements (
        movement_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_stock_movements PRIMARY KEY,
        medicine_id      INT NOT NULL CONSTRAINT FK_stock_medicine REFERENCES dbo.medicines (medicine_id),
        change_quantity  INT NOT NULL CONSTRAINT CK_stock_change CHECK (change_quantity <> 0),   -- + restock, - dispensed
        reason           NVARCHAR(100) NOT NULL,
        prescription_id  INT NULL
            CONSTRAINT FK_stock_prescription REFERENCES dbo.prescriptions (prescription_id) ON DELETE SET NULL,
        created_by       INT NULL CONSTRAINT FK_stock_created_by REFERENCES dbo.accounts (account_id),
        created_at       DATETIME2(3) NOT NULL CONSTRAINT DF_stock_created DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_stock_medicine ON dbo.stock_movements (medicine_id, created_at DESC);
END
GO

/* ---------------------------------------------------------------------------
   Part 5: clinic hours and activity log
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.clinic_hours', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.clinic_hours (
        hours_id     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_clinic_hours PRIMARY KEY,
        label        NVARCHAR(40) NOT NULL,             -- "Weekdays", "Saturday morning"
        day_of_week  TINYINT NOT NULL CONSTRAINT CK_hours_day CHECK (day_of_week BETWEEN 0 AND 6),   -- 0 = Sunday
        open_time    TIME(0) NOT NULL,
        close_time   TIME(0) NOT NULL,
        CONSTRAINT CK_hours_range CHECK (close_time > open_time),
        CONSTRAINT UQ_hours_session UNIQUE (day_of_week, open_time)
    );
END
GO

-- Same hours the booking page uses today (Mon to Fri 8-5 and 6-9 PM, Sat 8-12 and 1-5).
IF NOT EXISTS (SELECT 1 FROM dbo.clinic_hours)
BEGIN
    INSERT INTO dbo.clinic_hours (label, day_of_week, open_time, close_time)
    SELECT N'Weekdays', d.day_no, '08:00', '17:00' FROM (VALUES (1),(2),(3),(4),(5)) AS d(day_no)
    UNION ALL
    SELECT N'Weekday evenings', d.day_no, '18:00', '21:00' FROM (VALUES (1),(2),(3),(4),(5)) AS d(day_no)
    UNION ALL SELECT N'Saturday morning', 6, '08:00', '12:00'
    UNION ALL SELECT N'Saturday afternoon', 6, '13:00', '17:00';
END
GO

IF OBJECT_ID(N'dbo.activity_log', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.activity_log (
        log_id      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_activity_log PRIMARY KEY,
        account_id  INT NULL CONSTRAINT FK_activity_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
        actor_role  NVARCHAR(20)  NOT NULL,
        action      NVARCHAR(300) NOT NULL,
        created_at  DATETIME2(3)  NOT NULL CONSTRAINT DF_activity_created DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_activity_created ON dbo.activity_log (created_at DESC);
END
GO

/* In-app notifications: one row per person who should see the message. */
IF OBJECT_ID(N'dbo.notifications', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.notifications (
        notification_id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_notifications PRIMARY KEY,
        account_id      INT NOT NULL CONSTRAINT FK_notifications_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
        kind            NVARCHAR(30)  NOT NULL CONSTRAINT DF_notifications_kind DEFAULT (N'info'),
        message         NVARCHAR(300) NOT NULL,
        is_read         BIT           NOT NULL CONSTRAINT DF_notifications_read DEFAULT (0),
        created_at      DATETIME2(3)  NOT NULL CONSTRAINT DF_notifications_created DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_notifications_account ON dbo.notifications (account_id, is_read, created_at DESC);
END
GO

/* ---------------------------------------------------------------------------
   Part 6: login sessions and password-reset codes
   Only SHA-256 hashes are stored, never the token or the 6-digit code itself.
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.user_sessions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.user_sessions (
        session_id   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_user_sessions PRIMARY KEY,
        token_hash   CHAR(64) NOT NULL CONSTRAINT UQ_user_sessions_token UNIQUE,
        account_id   INT NOT NULL
            CONSTRAINT FK_user_sessions_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
        created_at   DATETIME2(3) NOT NULL CONSTRAINT DF_user_sessions_created DEFAULT (SYSUTCDATETIME()),
        expires_at   DATETIME2(3) NOT NULL
    );
    CREATE INDEX IX_user_sessions_account ON dbo.user_sessions (account_id);
    CREATE INDEX IX_user_sessions_expires ON dbo.user_sessions (expires_at);
END
GO

IF OBJECT_ID(N'dbo.password_resets', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.password_resets (
        account_id        INT NOT NULL CONSTRAINT PK_password_resets PRIMARY KEY
            CONSTRAINT FK_password_resets_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
        otp_hash          CHAR(64) NOT NULL,
        reset_token_hash  CHAR(64) NULL,                   -- set after the code is verified
        attempts          INT NOT NULL CONSTRAINT DF_password_resets_attempts DEFAULT (0),
        expires_at        DATETIME2(3) NOT NULL
    );
END
GO

/* A patient who changes their email gets a code at the NEW address. The new address is only
   saved to the account after the code is entered. One change in progress per account. */
IF OBJECT_ID(N'dbo.email_changes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.email_changes (
        account_id  INT NOT NULL CONSTRAINT PK_email_changes PRIMARY KEY
            CONSTRAINT FK_email_changes_account REFERENCES dbo.accounts (account_id) ON DELETE CASCADE,
        new_email   NVARCHAR(254) NOT NULL,
        otp_hash    CHAR(64) NOT NULL,
        attempts    INT NOT NULL CONSTRAINT DF_email_changes_attempts DEFAULT (0),
        expires_at  DATETIME2(3) NOT NULL
    );
END
GO

/* ---------------------------------------------------------------------------
   Part 7: physical examination schedule (posted by the secretary, read by students)
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.exam_schedules', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.exam_schedules (
        schedule_id  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_exam_schedules PRIMARY KEY,
        exam_date    DATE NOT NULL,
        course       NVARCHAR(80) NOT NULL,              -- "BS-Information Technology 1"
        note         NVARCHAR(200) NULL,                 -- "Kahimsug Center, 8 AM to 4 PM"
        created_by   INT NULL CONSTRAINT FK_exam_schedules_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
        created_at   DATETIME2(3) NOT NULL CONSTRAINT DF_exam_schedules_created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_exam_schedules_day_course UNIQUE (exam_date, course)
    );
END
GO

/* Days the clinic doctor is on campus. The secretary posts them; patients read them. */
IF OBJECT_ID(N'dbo.doctor_availability', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.doctor_availability (
        availability_id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_doctor_availability PRIMARY KEY,
        avail_date      DATE NOT NULL CONSTRAINT UQ_doctor_availability_date UNIQUE,
        start_time      NVARCHAR(5) NOT NULL,            -- "09:00"
        end_time        NVARCHAR(5) NOT NULL,            -- "15:00"
        note            NVARCHAR(200) NULL,              -- "Physical examination day"
        created_by      INT NULL CONSTRAINT FK_doctor_availability_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
        created_at      DATETIME2(3) NOT NULL CONSTRAINT DF_doctor_availability_created DEFAULT (SYSUTCDATETIME())
    );
END
GO

/* ---------------------------------------------------------------------------
   Part 8: document requests (patients ask, nurse and doctor answer)
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.document_requests', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.document_requests (
        request_id     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_document_requests PRIMARY KEY,
        patient_id     INT NOT NULL CONSTRAINT FK_docreq_patient REFERENCES dbo.accounts (account_id),
        doc_type       NVARCHAR(10) NOT NULL
            CONSTRAINT CK_docreq_type CHECK (doc_type IN (N'excuse', N'referral')),
        reason         NVARCHAR(500) NOT NULL,           -- why the patient needs it (private)
        absent_from    DATE NULL,                        -- excuse slip: days the patient asks to be excused
        absent_to      DATE NULL,
        status         NVARCHAR(10) NOT NULL CONSTRAINT DF_docreq_status DEFAULT (N'pending')
            CONSTRAINT CK_docreq_status CHECK (status IN (N'pending', N'issued', N'declined', N'cancelled')),
        handled_by     INT NULL CONSTRAINT FK_docreq_handler REFERENCES dbo.accounts (account_id),
        response       NVARCHAR(500) NULL,               -- optional message when issued, required when declined
        issue_from     DATE NULL,                        -- what is printed on the issued document
        issue_to       DATE NULL,
        referred_to    NVARCHAR(150) NULL,
        remarks        NVARCHAR(500) NULL,
        created_at     DATETIME2(3) NOT NULL CONSTRAINT DF_docreq_created DEFAULT (SYSUTCDATETIME()),
        handled_at     DATETIME2(3) NULL,
        attachment_name NVARCHAR(200) NULL,              -- the signed PDF the staff uploaded (optional)
        attachment_size INT NULL,
        attachment_data VARBINARY(MAX) NULL
    );
END
GO

-- For databases that already have the table from an earlier run of this script.
IF COL_LENGTH(N'dbo.document_requests', N'attachment_name') IS NULL
BEGIN
    ALTER TABLE dbo.document_requests ADD
        attachment_name NVARCHAR(200) NULL,
        attachment_size INT NULL,
        attachment_data VARBINARY(MAX) NULL;
END
GO

/* ---------------------------------------------------------------------------
   Part 9: "delete" hides a row but keeps it for the record
   --------------------------------------------------------------------------- */

IF COL_LENGTH(N'dbo.visits', N'removed_at') IS NULL ALTER TABLE dbo.visits ADD removed_at DATETIME2(3) NULL;
GO
IF COL_LENGTH(N'dbo.medicines', N'removed_at') IS NULL ALTER TABLE dbo.medicines ADD removed_at DATETIME2(3) NULL;
GO
/* A visit the nurse finished without a doctor keeps what happened (outcome) and a short note. */
IF COL_LENGTH(N'dbo.visits', N'outcome') IS NULL ALTER TABLE dbo.visits ADD outcome NVARCHAR(40) NULL;
GO
IF COL_LENGTH(N'dbo.visits', N'outcome_note') IS NULL ALTER TABLE dbo.visits ADD outcome_note NVARCHAR(500) NULL;
GO
IF COL_LENGTH(N'dbo.document_requests', N'hidden_by_patient') IS NULL
    ALTER TABLE dbo.document_requests ADD hidden_by_patient BIT NOT NULL CONSTRAINT DF_docreq_hide_patient DEFAULT (0);
GO
IF COL_LENGTH(N'dbo.document_requests', N'hidden_by_staff') IS NULL
    ALTER TABLE dbo.document_requests ADD hidden_by_staff BIT NOT NULL CONSTRAINT DF_docreq_hide_staff DEFAULT (0);
GO
/* Audit log: what kind of event each activity_log row is (login, document, queue ...). */
IF COL_LENGTH(N'dbo.activity_log', N'category') IS NULL ALTER TABLE dbo.activity_log ADD category NVARCHAR(30) NULL;
GO

/* ---------------------------------------------------------------------------
   Part 10: announcements (posted by the secretary, shown on the home page)
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.announcements', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.announcements (
        announcement_id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_announcements PRIMARY KEY,
        title           NVARCHAR(100) NOT NULL,
        body            NVARCHAR(600) NOT NULL,
        show_until      DATE NULL,                       -- last day it is shown; NULL = until removed
        created_by      INT NULL CONSTRAINT FK_announcements_account REFERENCES dbo.accounts (account_id) ON DELETE SET NULL,
        created_at      DATETIME2(3) NOT NULL CONSTRAINT DF_announcements_created DEFAULT (SYSUTCDATETIME()),
        removed_at      DATETIME2(3) NULL                -- "delete" hides it but keeps the row
    );
END
GO

/* ---------------------------------------------------------------------------
   Part 11: too many wrong passwords lock the ID number for a while
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.login_throttle', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.login_throttle (
        id_key          NVARCHAR(40) NOT NULL CONSTRAINT PK_login_throttle PRIMARY KEY,  -- the ID number, lower case
        failed_count    INT NOT NULL CONSTRAINT DF_login_throttle_count DEFAULT (0),
        last_failed_at  DATETIME2(3) NOT NULL,
        locked_until    DATETIME2(3) NULL
    );
END
GO

/* ---------------------------------------------------------------------------
   Part 12: medical clearance (nurse checks the requirements, doctor decides)
   --------------------------------------------------------------------------- */

IF OBJECT_ID(N'dbo.medical_clearances', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.medical_clearances (
        clearance_id       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_medical_clearances PRIMARY KEY,
        patient_id         INT NOT NULL CONSTRAINT FK_clearances_patient REFERENCES dbo.accounts (account_id),
        school_year        NVARCHAR(9) NOT NULL,                -- "2026-2027"
        course             NVARCHAR(80) NULL,                   -- copied from the profile when it was opened
        year_level         NVARCHAR(20) NULL,
        requirement_group  NVARCHAR(20) NOT NULL,               -- general / food / marine
        received           NVARCHAR(MAX) NOT NULL CONSTRAINT DF_clearances_received DEFAULT (N'[]'),  -- JSON list of items the nurse ticked
        nurse_notes        NVARCHAR(300) NULL,
        status             NVARCHAR(12) NOT NULL CONSTRAINT DF_clearances_status DEFAULT (N'screening')
                           CONSTRAINT CK_clearances_status CHECK (status IN (N'screening', N'ready', N'issued')),
        checked_by         INT NULL CONSTRAINT FK_clearances_nurse REFERENCES dbo.accounts (account_id),
        sent_at            DATETIME2(3) NULL,
        decision           NVARCHAR(20) NULL
                           CONSTRAINT CK_clearances_decision CHECK (decision IS NULL OR decision IN (N'fit', N'fit_with_remarks', N'not_cleared')),
        remarks            NVARCHAR(500) NULL,
        decided_by         INT NULL CONSTRAINT FK_clearances_doctor REFERENCES dbo.accounts (account_id),
        decided_at         DATETIME2(3) NULL,
        created_at         DATETIME2(3) NOT NULL CONSTRAINT DF_clearances_created DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_clearances_patient_year UNIQUE (patient_id, school_year)
    );
END
GO

/* ---------------------------------------------------------------------------
   Check: list every table that now exists
   --------------------------------------------------------------------------- */
SELECT t.name AS table_name,
       (SELECT COUNT(*) FROM sys.columns c WHERE c.object_id = t.object_id) AS columns_count
FROM sys.tables t
ORDER BY t.name;
GO