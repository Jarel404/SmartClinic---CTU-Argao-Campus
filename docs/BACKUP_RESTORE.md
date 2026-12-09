# SmartClinic backup and restore

Patient records are the most valuable thing in the system. Keep at least one recent backup that is **not on the same computer** as the database.

> The scripts were written for SQL Server / LocalDB and could not be run on the build machine. **Do one full practice restore (Part C) before you rely on them.**

## A. Make a backup (SSMS)
1. Open `Backend\database\backup_restore.sql` in SSMS.
2. Change `@Folder` to a folder that exists (for example `C:\SmartClinicBackups`).
3. Highlight **Part 1** and press F5. It writes a `.bak` file and checks it can be read back.

## B. Make a backup every day (Windows)
1. Open **Task Scheduler** > Create Basic Task > Daily.
2. Action: Start a program. Program: `python`. Arguments: `backup_db.py C:\SmartClinicBackups --keep 14`. Start in: the `Backend` folder.
3. Copy the `.bak` files to a USB drive or cloud drive weekly.

## C. Restore (and practise it)
- **Practice (safe):** Part 3 of the script restores a backup as `SmartClinic_Test`. Open its tables, check the data, then `DROP DATABASE SmartClinic_Test;`.
- **Real restore:** close the backend, run Part 2 with the real file name, start the backend. This **replaces all current data** with the backup.

## D. After deployment (Supabase / PostgreSQL)
The scripts above are for SQL Server. On Supabase use `pg_dump`:
1. Install the PostgreSQL client tools on your computer (they include `pg_dump` and `pg_restore`).
2. Put the Supabase connection string in `Backend\.env` as `DB_CONNECTION_STRING` (or set it for one run), then run `python backup_db.py C:\SmartClinicBackups --keep 14` in the `Backend` folder. It saves a `.dump` file and checks it can be read back.
3. Restore into an empty database with `pg_restore --no-owner -d "<connection string>" file.dump` (run `schema_postgres.sql`'s first two lines, `CREATE EXTENSION citext;`, first). Practise on a spare database before you ever need it.
4. Supabase's free plan has no automatic backups you can rely on, so run this before every demo and weekly.

## E. Good practice
- Never put `.bak` or `.dump` files in Git (they contain patient data). `backups/` is in `.gitignore`.
- Backups hold the same private data as the live system, so keep them in a protected place (Data Privacy Act of 2012).
- A backup you have never restored is not a backup yet.
