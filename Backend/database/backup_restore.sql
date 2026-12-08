/* ============================================================================
   SmartClinic backup and restore (SQL Server / SSMS)

   Read the steps first. NOTHING here runs by accident: each part is a separate
   block, run only the one you need (highlight it, then press F5).

   Change @Folder to a folder that already exists and that SQL Server may write
   to (for LocalDB use a folder inside your own user profile, for example
   C:\Users\<you>\SmartClinicBackups).
   ============================================================================ */

/* ---------- PART 1: BACKUP (safe, run any time) ---------- */
DECLARE @Folder NVARCHAR(260) = N'C:\SmartClinicBackups';
DECLARE @File NVARCHAR(400) = @Folder + N'\SmartClinic_'
    + REPLACE(REPLACE(REPLACE(CONVERT(NVARCHAR(19), GETDATE(), 120), N'-', N''), N':', N''), N' ', N'_') + N'.bak';

BACKUP DATABASE SmartClinic
    TO DISK = @File
    WITH INIT, CHECKSUM, COMPRESSION, STATS = 10,
         NAME = N'SmartClinic full backup';

/* Check that the file can be read back (it does not change anything). */
RESTORE VERIFYONLY FROM DISK = @File WITH CHECKSUM;
PRINT N'Backup saved to: ' + @File;
GO

/* ---------- PART 2: RESTORE (REPLACES ALL CURRENT DATA, read carefully) ----------
   1. Close the backend (python -m app) so nobody is using the database.
   2. Put the real file name below, then highlight this block and press F5.
   3. Start the backend again.
   Tip: restore to a COPY first (Part 3) to look inside without touching the real data. */
/*
USE master;
ALTER DATABASE SmartClinic SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
RESTORE DATABASE SmartClinic
    FROM DISK = N'C:\SmartClinicBackups\SmartClinic_YYYYMMDD_HHMMSS.bak'
    WITH REPLACE, RECOVERY, STATS = 10;
ALTER DATABASE SmartClinic SET MULTI_USER;
*/

/* ---------- PART 3: RESTORE AS A COPY (safe way to test a backup) ----------
   Shows the file's inside names first, then restores it as SmartClinic_Test.
   Edit the paths, remove the comment marks, run, then check the tables.
   Delete the test database afterwards:  DROP DATABASE SmartClinic_Test;  */
/*
RESTORE FILELISTONLY FROM DISK = N'C:\SmartClinicBackups\SmartClinic_YYYYMMDD_HHMMSS.bak';
-- Use the LogicalName values from the result in the two MOVE lines below.
RESTORE DATABASE SmartClinic_Test
    FROM DISK = N'C:\SmartClinicBackups\SmartClinic_YYYYMMDD_HHMMSS.bak'
    WITH MOVE N'SmartClinic'     TO N'C:\SmartClinicBackups\SmartClinic_Test.mdf',
         MOVE N'SmartClinic_log' TO N'C:\SmartClinicBackups\SmartClinic_Test_log.ldf',
         STATS = 10;
*/
