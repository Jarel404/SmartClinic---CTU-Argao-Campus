# SmartClinic Backend Structure

The backend is implemented in Python with FastAPI. Run commands from this
directory. Install dependencies with `python -m pip install -r requirements.txt`,
copy `.env.example` to `.env`, and start the API with:

```powershell
python -m app
```

Port `3001` matches the `/api` proxy in the Vite configuration. Set
`RESEND_API_KEY` in `.env` to enable password-reset email delivery. Accounts and
bookings are stored in SQL Server (run `database/schema.sql` in SSMS, then
create the first staff login with `python -m app.create_account`).

## Backend hierarchy

```text
Backend/
|-- .env.example
|-- .gitignore
|-- backend-structure.md
|-- requirements.txt
|-- requirements-dev.txt
|-- app/
|   |-- __init__.py
|   |-- __main__.py
|   |-- main.py
|   |-- api/
|   |   |-- __init__.py
|   |   |-- auth.py
|   |   |-- bookings.py
|   |   |-- clinic.py
|   |   |-- health.py
|   |-- core/
|   |   |-- __init__.py
|   |   |-- config.py
|   |   |-- database.py
|   |-- models/
|   |   |-- __init__.py
|   |   |-- auth.py
|   |   |-- bookings.py
|   |   |-- clinic.py
|   |-- repositories/
|   |   |-- __init__.py
|   |   |-- account_repository.py
|   |   |-- booking_repository.py
|   |   |-- clinic_repository.py
|   |-- services/
|       |-- __init__.py
|       |-- auth_service.py
|       |-- booking_service.py
|       |-- clinic_service.py
|-- database/
|   |-- schema.sql              # Run once in SSMS
|-- tests/
    |-- __init__.py
    |-- conftest.py
    |-- test_auth.py
    |-- test_bookings.py
    |-- test_clinic.py
```

## Responsibilities

- `app/main.py`: creates the FastAPI application, mounts API routers, and formats
  HTTP and request-validation errors.
- `app/api/`: defines HTTP routes and request/response behavior.
- `app/core/config.py`: loads environment variables and provides backend settings.
- `app/models/`: Pydantic request models and shared enums.
- `app/repositories/`: SQL Server queries for accounts, bookings, and the clinic queue (patients, visits, vitals, consultations).
- `app/services/clinic_service.py`: queue rules, who may move a patient, and check-in from bookings.
- `app/create_account.py`: creates a staff login from the command line.
- `app/services/`: booking availability rules, booking creation, password-reset
  flows, password hashing, and email delivery.
- `database/schema.sql`: creates the SmartClinic database and tables.
- `database/remove_demo_accounts.sql`: one-time cleanup that deletes the old demo accounts.
- `tests/`: API tests. They use in-memory fakes (see `tests/conftest.py`), so no database is needed. Install `requirements-dev.txt` and run `pytest`.

## API endpoints

- `POST /api/register`: creates a patient account.
- `POST /api/login`: verifies credentials and issues an opaque bearer token.
- `GET /api/me`: returns the authenticated user's profile.
- `GET /api/staff/me`: returns a staff profile; patient sessions receive `403`.
- `DELETE /api/session`: revokes the authenticated session.
- `GET /api/calendar?month=YYYY-MM`: monthly availability summary.
- `GET /api/availability?date=YYYY-MM-DD`: day schedule and time slots. The
  equivalent `/api/availability/{date}` path form is also accepted.
- `POST /api/bookings`: creates an appointment.
- `POST /api/forgot-password`, `POST /api/verify-otp`, and
  `POST /api/reset-password`: password reset flow.

Send protected requests with `Authorization: Bearer <accessToken>`. Sessions
expire after eight hours and are held in memory, so they are invalidated when
the backend restarts. The frontend stores the token for the current browser tab
and revalidates it with the API on reload. Calendar, availability, and booking
endpoints remain public so visitors can book without logging in.

Login sessions and password-reset tokens are temporary in-memory data. Accounts
and bookings are saved in SQL Server.
