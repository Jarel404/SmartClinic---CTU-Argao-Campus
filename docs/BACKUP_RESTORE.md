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

## D. After deployment (Azure SQL)
Azure SQL Database already keeps automatic backups with point-in-time restore (Azure portal > your database > Restore). The `.bak` scripts are for LocalDB / SQL Server on your own machine.

## E. Good practice
- Never put `.bak` files in Git (they contain patient data). `backups/` is in `.gitignore`.
- Backups hold the same private data as the live system, so keep them in a protected place (Data Privacy Act of 2012).
- A backup you have never restored is not a backup yet.
