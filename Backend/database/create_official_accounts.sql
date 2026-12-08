/* ============================================================================
   SmartClinic: create the official staff accounts before going live

   Accounts created: Admin, Secretary, Nurse, Doctor.
   Passwords are stored only as bcrypt hashes (the same format the backend
   uses), never as plain text. Staff log in with their ID number and password,
   choosing their role on the login screen.

   BEFORE YOU RUN IT:
     1. Fill in the real full name, email and phone of each person in the
        "EDIT THIS PART" block below. The name is shown in the system and on
        printed documents. The email is where password-reset codes are sent.
     2. Open this file in SSMS, connect to your server, and press F5.

   The script stops with an error if the placeholders are still there. It is
   safe to run again: an account whose ID number already exists is skipped.
   Everything runs in one transaction, so it all succeeds or nothing changes.
   ============================================================================ */

USE SmartClinic;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

/* ------------------------------ EDIT THIS PART ----------------------------- */
DECLARE @staff TABLE (
    id_number     NVARCHAR(50)  PRIMARY KEY,
    full_name     NVARCHAR(120) NOT NULL,
    email         NVARCHAR(254) NOT NULL,
    phone         NVARCHAR(30)  NOT NULL,
    password_hash NVARCHAR(100) NOT NULL,
    account_role  NVARCHAR(20)  NOT NULL
);

INSERT INTO @staff (id_number, full_name, email, phone, password_hash, account_role) VALUES
 (N'7241018', N'CHANGE ME - Admin name',     N'admin@change-me.invalid',     N'CHANGE ME', N'$2b$12$79cS8A1/BL1zrf1ZmEpF0Ol8yvQ8kP5y79bktgi1oTgl76sK4w.9.', N'admin'),
 (N'7240973', N'CHANGE ME - Secretary name', N'secretary@change-me.invalid', N'CHANGE ME', N'$2b$12$sgQBt6knKMp/ZsXl4uUkbeFbsK.UGEPKQJ/jUxE8XICwhBf/rCmJm',  N'secretary'),
 (N'7241023', N'CHANGE ME - Nurse name',     N'nurse@change-me.invalid',     N'CHANGE ME', N'$2b$12$Z8mH6zl68BnWB2abTgIwJuF4Kw81lR3jm5sc9fkfKkl0PtSKxRARK', N'nurse'),
 (N'7240974', N'CHANGE ME - Doctor name',    N'doctor@change-me.invalid',    N'CHANGE ME', N'$2b$12$X2EK3poMhz4x1Jgcz0VqS.ZOi1QV8CReYh.Dghpn4R2BSTCXnZjCO', N'doctor');
/* --------------------------- END OF THE EDIT PART -------------------------- */

IF EXISTS (SELECT 1 FROM @staff
           WHERE full_name LIKE N'CHANGE ME%' OR email LIKE N'%.invalid' OR phone LIKE N'CHANGE ME%')
    THROW 50001, N'Fill in the real name, email and phone of each person in the EDIT THIS PART block first.', 1;

INSERT INTO dbo.accounts (id_number, full_name, email, phone, password_hash, account_role)
SELECT s.id_number, LTRIM(RTRIM(s.full_name)), LOWER(LTRIM(RTRIM(s.email))), LTRIM(RTRIM(s.phone)),
       s.password_hash, s.account_role
FROM @staff AS s
WHERE NOT EXISTS (SELECT 1 FROM dbo.accounts AS a WHERE a.id_number = s.id_number);

PRINT CONCAT(@@ROWCOUNT, N' official account(s) created.');

COMMIT TRANSACTION;
GO

/* Check: the four official accounts. */
SELECT id_number, full_name, email, account_role, is_active
FROM dbo.accounts
WHERE id_number IN (N'7241018', N'7240973', N'7241023', N'7240974');
GO
