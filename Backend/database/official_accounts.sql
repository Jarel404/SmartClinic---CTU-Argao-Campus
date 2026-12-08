/* ============================================================================
   SmartClinic: create the official staff accounts (ready to run, no editing)

   Creates: Admin, Secretary, Nurse, Doctor.
   Passwords are stored only as bcrypt hashes (the format the backend uses).
   Staff log in with their ID number and password and pick their role on the
   login screen.

   How to run: open this file in SSMS, connect to your server, press F5.
   Safe to run again: an account whose ID number already exists is skipped.
   One transaction: it creates all four accounts or none.

   The names, emails and phone numbers below are neutral starting values.
   Replace them with the real details after the first login, or with the
   UPDATE statements in the comment at the bottom of this file.
   ============================================================================ */

USE SmartClinic;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

INSERT INTO dbo.accounts (id_number, full_name, email, phone, password_hash, account_role)
SELECT s.id_number, s.full_name, s.email, s.phone, s.password_hash, s.account_role
FROM (VALUES
    (N'7241018', N'Clinic Administrator', N'7241018@smartclinic.local', N'09000000001', N'$2b$12$79cS8A1/BL1zrf1ZmEpF0Ol8yvQ8kP5y79bktgi1oTgl76sK4w.9.', N'admin'),
    (N'7240973', N'Clinic Secretary',     N'7240973@smartclinic.local', N'09000000002', N'$2b$12$sgQBt6knKMp/ZsXl4uUkbeFbsK.UGEPKQJ/jUxE8XICwhBf/rCmJm',  N'secretary'),
    (N'7241023', N'Clinic Nurse',         N'7241023@smartclinic.local', N'09000000003', N'$2b$12$Z8mH6zl68BnWB2abTgIwJuF4Kw81lR3jm5sc9fkfKkl0PtSKxRARK', N'nurse'),
    (N'7240974', N'Clinic Doctor',        N'7240974@smartclinic.local', N'09000000004', N'$2b$12$X2EK3poMhz4x1Jgcz0VqS.ZOi1QV8CReYh.Dghpn4R2BSTCXnZjCO', N'doctor')
) AS s (id_number, full_name, email, phone, password_hash, account_role)
WHERE NOT EXISTS (SELECT 1 FROM dbo.accounts AS a WHERE a.id_number = s.id_number);

PRINT CONCAT(@@ROWCOUNT, N' official account(s) created.');

COMMIT TRANSACTION;
GO

/* Check: the four official accounts. */
SELECT id_number, full_name, email, phone, account_role, is_active
FROM dbo.accounts
WHERE id_number IN (N'7241018', N'7240973', N'7241023', N'7240974')
ORDER BY account_role;
GO

/* ----------------------------------------------------------------------------
   Later: put in the real details (remove the comment marks, edit, run).
   Password-reset codes are emailed to the email saved here, so use a real one.

   UPDATE dbo.accounts SET full_name = N'Real Name', email = N'real@email.com', phone = N'09XXXXXXXXX'
   WHERE id_number = N'7241018';
   ---------------------------------------------------------------------------- */
