/* ============================================================================
   SmartClinic: remove the demo accounts created by the old `python -m app.seed`

   How to run:
     1. Open this file in SSMS and connect to your server.
     2. Press F5 (Execute). It is safe to run again: if the demo accounts are
        already gone, nothing happens.

   Only accounts where BOTH the ID number and the email match a demo account
   are removed, so a real person who happens to share one of the values is not
   touched. Everything runs in one transaction: it all succeeds or nothing changes.

   What happens to related rows:
     - Sessions, reset codes, email changes and notifications: deleted
       (ON DELETE CASCADE).
     - Activity log, exam schedules, doctor availability, announcements and
       patients.account_id: kept, the account link is set to NULL
       (ON DELETE SET NULL).
     - Visits, vitals, consultations, documents, stock movements and the
       "handled by / checked by / decided by" fields: kept, the account link
       is set to NULL here (these foreign keys do not cascade by themselves).
     - Document requests and medical clearances that BELONG to a demo patient
       account: deleted, because they cannot exist without that account.
   ============================================================================ */

USE SmartClinic;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @demo TABLE (account_id INT PRIMARY KEY);

INSERT INTO @demo (account_id)
SELECT a.account_id
FROM dbo.accounts AS a
WHERE (a.id_number = N'CTU-2026-0001'    AND a.email = N'patient@smartclinic.local')
   OR (a.id_number = N'SC-ADMIN-001'     AND a.email = N'admin@smartclinic.local')
   OR (a.id_number = N'SC-SECRETARY-001' AND a.email = N'secretary@smartclinic.local')
   OR (a.id_number = N'SC-NURSE-001'     AND a.email = N'nurse@smartclinic.local')
   OR (a.id_number = N'SC-DOCTOR-001'    AND a.email = N'doctor@smartclinic.local');

/* Keep the clinical records, only remove the link to the demo account. */
UPDATE dbo.visits            SET registered_by = NULL WHERE registered_by IN (SELECT account_id FROM @demo);
UPDATE dbo.vitals            SET recorded_by   = NULL WHERE recorded_by   IN (SELECT account_id FROM @demo);
UPDATE dbo.consultations     SET doctor_id     = NULL WHERE doctor_id     IN (SELECT account_id FROM @demo);
UPDATE dbo.patient_documents SET created_by    = NULL WHERE created_by    IN (SELECT account_id FROM @demo);
UPDATE dbo.stock_movements   SET created_by    = NULL WHERE created_by    IN (SELECT account_id FROM @demo);
UPDATE dbo.document_requests SET handled_by    = NULL WHERE handled_by    IN (SELECT account_id FROM @demo);
UPDATE dbo.medical_clearances SET checked_by   = NULL WHERE checked_by    IN (SELECT account_id FROM @demo);
UPDATE dbo.medical_clearances SET decided_by   = NULL WHERE decided_by    IN (SELECT account_id FROM @demo);

/* Requests and clearances that belong to a demo patient account. */
DELETE FROM dbo.document_requests  WHERE patient_id IN (SELECT account_id FROM @demo);
DELETE FROM dbo.medical_clearances WHERE patient_id IN (SELECT account_id FROM @demo);

/* Login lockout counters for the demo ID numbers. */
DELETE FROM dbo.login_throttle
WHERE id_key IN (N'ctu-2026-0001', N'sc-admin-001', N'sc-secretary-001', N'sc-nurse-001', N'sc-doctor-001');

/* Finally the accounts themselves. */
DELETE FROM dbo.accounts WHERE account_id IN (SELECT account_id FROM @demo);

PRINT CONCAT(@@ROWCOUNT, N' demo account(s) removed.');

COMMIT TRANSACTION;
GO

/* Check: should return no rows. */
SELECT account_id, id_number, full_name, email, account_role
FROM dbo.accounts
WHERE email LIKE N'%@smartclinic.local' AND full_name LIKE N'Demo %';
GO
