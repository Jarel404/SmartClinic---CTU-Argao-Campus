# SmartClinic---CTU-Argao-Campus
SmartClinic is a centralized digital system that helps university clinics manage consultations, appointments, medical records, medicine inventory, and follow-ups in one place, reducing waiting times and replacing manual paperwork.

## SQL Server schema

The SQL scripts are plain-text files written for Microsoft SQL Server. Open
`database/create_database.txt` in SSMS first, then run each table's `.txt` file
in this order: `Student/accounts.txt`, `Student/student_profiles.txt`,
`Student/appointments.txt`, then `Admin/patient_queue.txt`, `Admin/staff.txt`,
`Admin/clinic_schedule.txt`, and `Admin/clinic_visits.txt`. Each file creates
one table. If you already created `appointments` from an earlier version, run
`database/Migrations/appointments_backend_fields.txt` once to add the columns
used by the backend.

## Backend database setup

The backend uses SQL Server for account and appointment storage. Copy
`Backend/.env.example` to `Backend/.env`, set `SERVER` in `DB_CONNECTION_STRING`
to the server name shown in SSMS, install the ODBC Driver named in the string,
then start the backend from `Backend`.

Patient accounts are created through the registration page. Create staff login
accounts from `Backend` with `python -m app.create_account --help`; the password
is entered privately in the terminal. The profile editor and admin dashboard
still need API endpoints before their data can be saved to SQL Server.
