# SmartClinic---CTU-Argao-Campus
SmartClinic is a centralized digital system that helps university clinics manage consultations, appointments, medical records, medicine inventory, and follow-ups in one place, reducing waiting times and replacing manual paperwork.

## Creating logins

There are no built-in demo accounts. Patients register on the sign-up page. Create the first staff login from the
`Backend` folder, then add further staff from the admin dashboard:

```powershell
python -m app.create_account --id-number SC-ADMIN-001 --name "Your Name" --email you@example.com --phone 09XXXXXXXXX --role admin
```

If your database still has the old demo accounts, run `Backend/database/remove_demo_accounts.sql` in SSMS to remove
them.

After 5 wrong passwords within 15 minutes, that ID number is locked for 15 minutes (the answer is the same for ID
numbers that do not exist).

## Password reset

The reset page asks for the account's email or ID number, emails a 6-digit code to the email saved on the account,
then lets the user set a new password.

- Set `SMTP_USER` and `SMTP_PASSWORD` in `Backend/.env` to send through Gmail (use an **App Password**, see
  `Backend/.env.example`). `RESEND_API_KEY` works as an alternative.
- With no mail service configured, nothing is sent and the email is printed in the backend console (development only).
- The code is never returned by the API. Set `DEMO_OTP` only for demos: it fixes the code and shows it on the page.
- The answer is the same whether or not the account exists. Each account can ask for 3 codes per hour, one per minute,
  and 5 wrong codes cancel the code. A "password changed" email is sent after a reset.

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

The booking list, update, and cancel routes are currently open demo routes. Protect them with staff authentication before using real patient data.
