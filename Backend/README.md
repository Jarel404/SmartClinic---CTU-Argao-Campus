# SmartClinic---CTU-Argao-Campus
SmartClinic is a centralized digital system that helps university clinics manage consultations, appointments, medical records, medicine inventory, and follow-ups in one place, reducing waiting times and replacing manual paperwork.

## Database setup (SQL Server)

Accounts and bookings are stored in SQL Server. Do this once on your computer:

1. Open `Backend/database/schema.sql` in SSMS, connect to your server (for example `(localdb)\MSSQLLocalDB`), and press **F5**.
2. Copy `Backend/.env.example` to `Backend/.env` and set `DB_CONNECTION_STRING` to **your own** server name.
3. From the `Backend` folder, install the packages and create the demo accounts:

```powershell
python -m pip install -r requirements.txt
python -m app.seed
python -m app
```

## Demo login accounts

`python -m app.seed` creates these practice accounts. It only adds the ones that are missing.

| Account | ID number | Password |
| --- | --- | --- |
| Patient | `CTU-2026-0001` | `Patient123!` |
| Admin | `SC-ADMIN-001` | `Staff123!` |
| Secretary | `SC-SECRETARY-001` | `Staff123!` |
| Nurse | `SC-NURSE-001` | `Staff123!` |
| Doctor | `SC-DOCTOR-001` | `Staff123!` |

Use the corresponding staff role on the login screen for staff accounts. Login sessions and password-reset codes are saved in SQL Server as hashes (tables `user_sessions` and `password_resets`), so a backend restart does not log anyone out. **If you update from an older copy, run `database/schema.sql` in SSMS again** (it is safe to re-run) so these two tables exist.

## Password reset

The reset page asks for the ID number, sends a 6-digit code, then lets the user set a new password.

- With `RESEND_API_KEY` set in `Backend/.env`, the code is emailed.
- Without it, the API returns `demoOtp` in the response and the page shows the code, so you can test locally.
- Set `DEMO_OTP` in `Backend/.env` if you want a fixed code during demos.

## Booking API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/services` | List bookable services |
| GET | `/api/calendar?month=2026-12` | Calendar day states for a month |
| GET | `/api/availability?date=2026-12-03` | Slots for a date (query parameter) |
| GET | `/api/availability/2026-12-03` | Same slots using a path parameter |
| POST | `/api/bookings` | Create a booking |
| GET | `/api/bookings?date=2026-12-03&service=consultation` | List/filter bookings (query parameters) |
| GET | `/api/bookings/{reference}` | Read one booking by reference (path parameter) |
| PATCH | `/api/bookings/{reference}` | Reschedule or edit service/notes |
| DELETE | `/api/bookings/{reference}` | Cancel a booking and reopen the slot |

## Patient profile API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/me/profile` | Read the signed-in patient's persisted profile |
| PATCH | `/api/me/profile` | Update account and patient profile details |

Creating a booking and reading the calendar, availability, and services are public so visitors can book. Listing, reading, updating, and cancelling bookings require a staff login (`Authorization: Bearer <accessToken>`); patient accounts receive `403`. The secretary's **Bookings** tab uses these routes.

## Clinic queue API (staff)

Everything here needs a staff login. The queue, vitals and consultations are stored in SQL Server, so every role sees the same data on any computer.

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/api/clinic/queue` | any staff | Today's patients, records and activity (the secretary gets no clinical records) |
| POST | `/api/clinic/visits` | secretary | Add a walk-in or manually registered patient |
| POST | `/api/clinic/check-in` | secretary | Check in an online booking (optional ID number links the patient's account) |
| PATCH | `/api/clinic/visits/{id}` | secretary | Edit patient details |
| POST | `/api/clinic/visits/{id}/stage` | secretary, nurse, doctor | Move one step: Check-In → With Nurse → With Doctor → Done |
| POST | `/api/clinic/visits/{id}/vitals` | nurse | Record vital signs (required before sending to the doctor) |
| POST | `/api/clinic/visits/{id}/consultation` | doctor | Save the consultation (required before completing the visit) |
| GET | `/api/me/visits` | patient | The signed-in patient's finished visits (My Results) |
| GET | `/api/health` | anyone | Checks that the backend can reach SQL Server |

Checking in a booking also marks the booking `checked_in`, so it can no longer be rescheduled or cancelled.

## Admin, hours and medicine API

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| GET / POST | `/api/admin/staff` | admin | List staff accounts / create a real login (role, ID number, email, temporary password) |
| PATCH | `/api/admin/staff/{id}/duty` | admin | Available / With patient / Off duty (saved in `accounts.duty_status`) |
| PATCH | `/api/admin/staff/{id}/active` | admin | Deactivate (refused at login, sessions ended) or reactivate |
| GET | `/api/hours` | anyone | Clinic hours from `clinic_hours` (the booking page follows them) |
| PUT | `/api/hours` | admin, secretary | Save the clinic hours |
| GET | `/api/exam-schedules` | anyone | Physical exam dates per course from `exam_schedules` (students read this) |
| POST | `/api/exam-schedules` | admin, secretary | Post a date for a course (409 if that course already has that date) |
| PUT | `/api/exam-schedules/{id}` | admin, secretary | Move or edit a posted schedule |
| DELETE | `/api/exam-schedules/{id}` | admin, secretary | Remove a posted schedule |
| GET | `/api/me/document-requests` | patient | The patient's own excuse slip and referral requests |
| POST | `/api/me/document-requests` | patient | Ask for an excuse slip or referral letter (409 if one is already pending) |
| POST | `/api/me/document-requests/{id}/cancel` | patient | Withdraw a pending request |
| GET | `/api/document-requests` | nurse, doctor | Requests to answer (the nurse sees excuse slips only) |
| GET | `/api/document-requests/issued` | secretary, nurse, doctor | Issued documents for printing (never includes the patient's reason) |
| POST | `/api/document-requests/{id}/issue` | nurse (excuse), doctor | Issue the document |
| POST | `/api/document-requests/{id}/decline` | nurse (excuse), doctor | Decline with a required reason |
| GET | `/api/me/document-requests/{id}/file` | patient | Download the signed PDF of their own issued document |
| GET | `/api/document-requests/{id}/file` | secretary, nurse (excuse), doctor | Download the signed PDF of an issued document |
| GET / POST | `/api/medicines` | admin, doctor, nurse (read) / admin (add) | Stock list |
| PATCH | `/api/medicines/{id}` | admin | Edit, or take a medicine off the list |
| POST | `/api/medicines/{id}/restock` | admin | Add stock (writes `stock_movements`) |
| GET | `/api/medicines/movements` | admin | Recent stock changes |
| GET | `/api/prescriptions/today` | nurse | Today's prescriptions to give |
| POST | `/api/prescriptions/{id}/dispense` | nurse | Give it: marks it dispensed, lowers stock, writes a movement |

Nothing clinical is kept in the browser any more.

## Running the tests

`python -m pytest` from the `Backend` folder. The tests that use the `sql_db` fixture run the real repository SQL on an in-memory SQLite copy of `database/schema.sql`; they need `sqlglot` (in `requirements-dev.txt`) and are skipped without it.

GitHub Actions runs pytest, the Vite production build, and lint on every push and pull request.

## API and reliability targets

- Export the submission OpenAPI file with `py export_openapi.py` from the `Backend` folder.
- Booking and profile routes require bearer sessions; public calendar, availability, and booking creation routes remain intentionally public.
- Target 95% of page loads within 3 seconds and 95% of API responses within 1 second on the final deployed network.
- The frontend retries transient network, timeout, and 5xx responses once and opens a 15-second UI circuit cooldown after repeated failures.
- `/api/health` reports SQL Server connectivity; the UI shows a safe retry or session-expired message when API calls fail.

## Before a demo

The whole system needs the database. Check this list first:

1. The computer that runs SQL Server is on, awake and reachable.
2. `Backend/.env` has `DB_CONNECTION_STRING` for that server.
3. Start the backend (`python -m app` in `Backend`), then open `http://127.0.0.1:3001/api/health`. It should show `{"status":"ok","database":"connected"}`.
4. Start the website (`npm run dev`) and log in as the secretary, nurse and doctor in different browsers to show the shared queue.
5. If login or booking shows "Could not connect to SQL Server", the database is unreachable. Check steps 1 to 3.

## Git branches

`main` has the latest work. `merge-backend` is out of date, so do not use it. Update with `git checkout main` and `git pull`.
