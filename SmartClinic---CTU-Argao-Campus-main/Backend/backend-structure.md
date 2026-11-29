# SmartClinic Backend Structure

The backend is implemented in Python with FastAPI. Run commands from this
directory. Install dependencies with `python -m pip install -r requirements.txt`,
copy `.env.example` to `.env`, and start the API with:

```powershell
python -m app
```

Port `3001` matches the `/api` proxy in the Vite configuration. Set
`DB_CONNECTION_STRING` in `.env` to connect to the SQL Server database created
from the `database` text files. The example uses Windows authentication and
ODBC Driver 18; change the server/driver to match your installation. Set
`RESEND_API_KEY` in `.env` to enable password-reset email delivery. Accounts
and appointments are stored in SQL Server. Password-reset codes remain in
memory and expire when the backend restarts. If `appointments` already exists
from an earlier schema, run `database/Migrations/appointments_backend_fields.txt`
in SSMS before starting the API.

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
|   |-- create_account.py
|   |-- main.py
|   |-- api/
|   |   |-- __init__.py
|   |   |-- auth.py
|   |   |-- bookings.py
|   |-- core/
|   |   |-- __init__.py
|   |   |-- config.py
|   |   |-- database.py
|   |-- models/
|   |   |-- __init__.py
|   |   |-- auth.py
|   |   |-- bookings.py
|   |-- repositories/
|   |   |-- __init__.py
|   |   |-- account_repository.py
|   |   |-- booking_repository.py
|   |-- services/
|       |-- __init__.py
|       |-- auth_service.py
|       |-- booking_service.py
|-- tests/
    |-- test_auth.py
    |-- test_bookings.py
    |-- test_database.py
```

## Responsibilities

- `app/main.py`: creates the FastAPI application, mounts API routers, and formats
  HTTP and request-validation errors.
- `app/api/`: defines HTTP routes and request/response behavior.
- `app/core/config.py`: loads environment variables and provides backend settings.
- `app/core/database.py`: opens SQL Server connections from the configured ODBC string.
- `app/models/`: Pydantic request models and shared enums.
- `app/repositories/`: reads and writes account and appointment records in SQL Server.
- `app/services/`: booking availability rules, booking creation, password-reset
  flows, password hashing, and email delivery.
- `tests/`: API tests. Install `requirements-dev.txt` and run `pytest`.

## API endpoints

- `POST /api/register` and `POST /api/login`: create and authenticate accounts.
- `GET /api/calendar?month=YYYY-MM`: monthly availability summary.
- `GET /api/availability?date=YYYY-MM-DD`: day schedule and time slots. The
  equivalent `/api/availability/{date}` path form is also accepted.
- `POST /api/bookings`: creates an appointment.
- `POST /api/forgot-password`, `POST /api/verify-otp`, and
  `POST /api/reset-password`: password reset flow.

Run `python -m app.create_account --help` from this directory to create a
staff or admin account for SQL Server.

The student profile editor and admin dashboard currently keep their edits in
the browser and are not yet connected to backend endpoints.
