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

Use the corresponding staff role on the login screen for staff accounts. Login sessions and password-reset codes are still kept in memory, so they are cleared when the backend restarts. Accounts are not.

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

Creating a booking and reading the calendar, availability, and services are public so visitors can book. Listing, reading, updating, and cancelling bookings require a staff login (`Authorization: Bearer <accessToken>`); patient accounts receive `403`. The secretary's **Bookings** tab uses these routes.
