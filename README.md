# SmartClinic: CTU Argao Campus

SmartClinic is a web system for the **Cebu Technological University – Argao Campus clinic**. It replaces paper logbooks
and walk-in guesswork with online booking, a shared live patient queue, digital records, medicine inventory and
document requests, so students and personnel wait less and clinic staff spend less time on paperwork.

> Integrated final project for CC 316 (Application Development and Emerging Technologies), Database Management
> Systems, Human-Computer Interaction and System Architecture.

**Live demo:** Frontend: _add link_ · Backend API: _add link_ (see [Deployment](#deployment))

---

## Contents

1. [The problem and the users](#the-problem-and-the-users)
2. [Features](#features)
3. [Emerging technology](#emerging-technology)
4. [Architecture and tech stack](#architecture-and-tech-stack)
5. [Getting started](#getting-started)
6. [Environment variables](#environment-variables)
7. [Test accounts](#test-accounts)
8. [Security and privacy](#security-and-privacy)
9. [API documentation](#api-documentation)
10. [Testing](#testing)
11. [Non-functional requirements](#non-functional-requirements)
12. [Backup and restore](#backup-and-restore)
13. [Deployment](#deployment)
14. [Project structure](#project-structure)
15. [Team](#team)
16. [AI assistance disclosure](#ai-assistance-disclosure)

---

## The problem and the users

The campus clinic used to run on paper: patients queued without knowing how long they would wait, records were kept in
logbooks, medicine stock was counted by hand, and excuse slips and clearances had to be requested in person.

| User | What they do in SmartClinic |
| --- | --- |
| **Patient** (student, teacher, worker, visitor) | Books visits, manages their own bookings, sees their place in line, requests documents, reads results |
| **Secretary** | Checks in patients, manages bookings, hours, doctor days, exam dates and announcements |
| **Nurse** | Records vital signs, issues excuse slips, prepares medical clearances, dispenses medicine |
| **Doctor** | Writes consultations and prescriptions, issues referrals, approves clearances |
| **Admin** | Manages staff accounts and duty status, medicine inventory and the audit log |

## Features

**Accounts and access**
- Registration, login, logout and password reset with a 6-digit email code.
- Five roles. Every protected route checks the role **on the server**, not only in the browser.
- 5 wrong passwords within 15 minutes lock that ID number for 15 minutes.
- Email changes must be confirmed with a code sent to the new address.

**Patients**
- **Book a visit** from a live calendar that follows the clinic hours. Visitors can book without an account.
- **My upcoming bookings:** reschedule to another open time or cancel, until the booking starts or is checked in.
  The freed time opens for other patients and the secretary is notified.
- **My place in line:** position and estimated wait while in today's queue.
- **Document requests:** excuse slips and referral letters, with a downloadable PDF once issued.
- **Medical clearance** tracking, **My Results** (finished visits), profile with photo, and an in-app notification bell.

**Clinic staff**
- **Shared live queue:** Check-In → With Nurse → With Doctor → Done. Each role can move a patient one step only.
- Vital signs (nurse) and consultations with prescriptions (doctor), saved to the database.
- Medicine inventory with restocking, expiry dates, dispensing and a stock movement history.
- Clinic hours, doctor campus days, physical exam schedules per course, and announcements.
- Staff accounts, duty status (Available / With patient / Off duty) and an **audit log** (admin).
- **Priority lane** for senior citizens, PWDs and pregnant patients.

## Emerging technology

| Technology | What it improves |
| --- | --- |
| **AI clinic assistant** (Google Gemini API) | Answers clinic questions any time, instead of patients calling or walking in. It uses **context injection**: before each answer the backend adds live data (open or closed now, hours, staff on duty, doctor days, exam dates, today's line, announcements). It declines unrelated questions, sends health questions to the nurse, and answers possible emergencies with a fixed "call 911" message that never reaches the AI. It never sees patient records. Without an API key it falls back to keyword rules. |
| **QR code verification** | Every issued document (excuse slip, referral, clearance) carries a signed QR code. Anyone can scan it to check that the document is genuine, which replaces calling the clinic to confirm. |
| **Estimated wait time** | Predicts the wait for each patient in line from how long recent visits took (median of today's or the last 14 days' visits) and how many nurses and doctors are on duty. |
| **Accessibility** | Labelled controls for screen readers, keyboard use, visible focus, 44-pixel touch targets, reduced-motion support and a mobile layout. |

## Architecture and tech stack

```mermaid
flowchart LR
    subgraph Presentation["Presentation tier"]
        UI["React 19 + Vite<br/>web app"]
    end
    subgraph Application["Application tier"]
        API["FastAPI REST API<br/>/api/*"]
        SVC["Services<br/>business rules"]
        REPO["Repositories<br/>parameterized SQL"]
        API --> SVC --> REPO
    end
    subgraph Data["Data tier"]
        DB[("SQL Server<br/>SmartClinic database")]
    end
    UI -- "HTTPS + Bearer session" --> API
    REPO --> DB
    SVC -. "live clinic facts only" .-> AI["Google Gemini API"]
    SVC -. "reset codes" .-> MAIL["Gmail SMTP / Resend"]
```

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, jsPDF and html2canvas (PDF documents), qrcode |
| Backend | Python 3.12, FastAPI, Uvicorn, Pydantic, bcrypt, httpx |
| Database | Microsoft SQL Server / LocalDB (22 tables), accessed through pyodbc |
| External services | Google Gemini (AI assistant), Gmail SMTP or Resend (email) |
| Quality | pytest (180+ tests), oxlint, GitHub Actions CI |

**Example end-to-end flow (patient reschedules a booking):** the patient picks a new time on the dashboard (HCI) →
the React app sends `PATCH /api/me/bookings/{reference}` with the session token (Architecture) → the service checks that
the booking is theirs, has not started and that the new slot is open → the repository updates `dbo.appointments` with a
parameterized query, and a unique (date, time) constraint blocks double booking (DBMS) → the patient and the secretary
get a notification, and the dashboard shows the new time.

## Getting started

### Prerequisites

- **Node.js 20.19 or newer** and npm
- **Python 3.12** (3.10 or newer works)
- **SQL Server** or **SQL Server Express LocalDB**, with **SQL Server Management Studio (SSMS)**
- **Microsoft ODBC Driver 17 or 18 for SQL Server**

### 1. Database

1. Open `Backend/database/schema.sql` in SSMS, connect to your server (for example `(localdb)\MSSQLLocalDB`) and
   press **F5**. It creates the `SmartClinic` database, all tables, constraints and the default clinic hours.
   It is safe to run again after updates.
2. Optional: run `Backend/database/official_accounts.sql` to create the admin, secretary, nurse and doctor accounts.

### 2. Backend

```powershell
cd Backend
copy .env.example .env        # then edit .env: set DB_CONNECTION_STRING to YOUR server name
python -m pip install -r requirements.txt
python -m app                 # API on http://127.0.0.1:3001
```

Open `http://127.0.0.1:3001/api/health`. It should show `{"status":"ok","database":"connected"}`.

If you did not run `official_accounts.sql`, create the first admin login, then add other staff from the admin dashboard:

```powershell
python -m app.create_account --id-number SC-ADMIN-001 --name "Your Name" --email you@example.com --phone 09XXXXXXXXX --role admin
```

### 3. Frontend

In a second terminal, from the project folder:

```powershell
npm install
npm run dev                   # website on http://localhost:5173
```

Vite forwards every `/api` request to the backend on port 3001, so both must be running.
`npm run build` makes the production files in `dist/`.

### Demo checklist

1. The computer running SQL Server is on and reachable, and `/api/health` shows `connected`.
2. Log in as secretary, nurse and doctor in **different browsers** to show the shared queue moving live.
3. If a page says "Could not connect to SQL Server", recheck `DB_CONNECTION_STRING` and the server.

## Environment variables

Set these in `Backend/.env`. Copy `Backend/.env.example` and **never commit `.env`**: it is listed in `.gitignore`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DB_CONNECTION_STRING` | yes | ODBC connection string to the SmartClinic database |
| `PORT` | no | API port (default `3001`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | for email | Gmail with an **App Password** for reset codes. Without email set up, the email is printed in the backend console (development only). |
| `RESEND_API_KEY` | no | Alternative email service |
| `GEMINI_API_KEY` | recommended | AI assistant key (free at https://aistudio.google.com/apikey). Empty = basic keyword mode |
| `GEMINI_MODEL` | no | Default `gemini-2.5-flash` |
| `VERIFY_SECRET` | recommended | Long random text that signs document QR codes. Changing it invalidates old QR codes |
| `CORS_ORIGINS` | when deployed | The website address(es), comma separated |
| `TRUST_PROXY`, `FORCE_HTTPS_HEADERS` | when deployed | Set to `1` behind a reverse proxy / over HTTPS |
| `REGISTER_LIMIT` | no | New accounts per address per hour (default 5) |
| `DEMO_OTP` | demo only | Fixes the reset code and shows it on the page. Never use in production |

## Test accounts

| Role | How to sign in |
| --- | --- |
| Patient | Register on the **Sign up** page with any test details (do not use real student records) |
| Admin | ID number `7241018` |
| Secretary | ID number `7240973` |
| Nurse | ID number `7241023` |
| Doctor | ID number `7240974` |

Staff accounts come from `Backend/database/official_accounts.sql`. Their passwords are **given to the instructors
separately** and are not written in this public repository. Staff choose their role on the login screen.

## Security and privacy

- **Passwords** are stored only as bcrypt hashes. Login sessions and reset codes are stored as hashes too.
- **SQL injection:** every query uses `?` parameters through pyodbc. No user input is joined into SQL text.
- **Role-based access** is enforced on the server for every route (`require_session`, `require_staff` and per-role checks).
  Patients can only read and change their own data; another patient's booking simply returns "not found".
- **Least privilege for clinical data:** the secretary and admin never see diagnoses, vital signs or reasons. Issued
  document lists never include the patient's reason.
- **Abuse protection:** login lockout, rate limits on registration, reset codes and the AI assistant, and the same
  answer whether or not an account exists.
- **Secrets** live only in environment variables. The Gemini key is sent in a request header from the backend, never
  from the browser.
- **Security headers:** `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`,
  and `Strict-Transport-Security` over HTTPS.
- **Audit log** of staff actions, visible to the admin.
- **Data Privacy Act of 2012 (RA 10173):** a privacy notice on the profile page, test data only, and backups kept out of Git.

## API documentation

The full specification is in [`openapi.json`](openapi.json) (OpenAPI 3). While the backend runs, the interactive docs are
at `http://127.0.0.1:3001/docs`. Regenerate the file with `python export_openapi.py` in `Backend`.

Protected routes need `Authorization: Bearer <accessToken>` from `POST /api/login`. Errors come back as
`{"message": "..."}` with a matching HTTP status (400, 401, 403, 404, 409, 422, 429).

**Authentication and account**

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| POST | `/api/register` | anyone | Create a patient account |
| POST | `/api/login` | anyone | Sign in, returns a session token |
| DELETE | `/api/session` | signed in | Log out |
| GET | `/api/me`, `/api/staff/me` | signed in | Current user |
| POST | `/api/forgot-password`, `/api/verify-otp`, `/api/reset-password` | anyone | Password reset with an email code |
| GET / PATCH | `/api/me/profile` | patient | Read or update the profile |
| PATCH | `/api/me/profile/photo` | patient | Change the profile photo |
| POST | `/api/me/email/code`, `/api/me/email/confirm` | signed in | Change email with a confirmation code |

**Bookings**

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/api/services`, `/api/calendar?month=`, `/api/availability?date=` | anyone | Services, month calendar, open times |
| POST | `/api/bookings` | anyone | Book a visit (linked to the account when signed in) |
| GET | `/api/me/bookings` | patient | Own upcoming bookings |
| PATCH | `/api/me/bookings/{reference}` | patient | Reschedule own booking before it starts |
| DELETE | `/api/me/bookings/{reference}` | patient | Cancel own booking before it starts |
| GET | `/api/bookings`, `/api/bookings/{reference}` | staff | List / filter / read bookings |
| PATCH / DELETE | `/api/bookings/{reference}` | staff | Reschedule / cancel any booking |

**Clinic queue and records**

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/api/clinic/queue` | staff | Today's queue, records (by role) and activity |
| POST | `/api/clinic/visits`, `/api/clinic/check-in` | secretary | Add a walk-in / check in a booking |
| PATCH / DELETE | `/api/clinic/visits/{id}` | secretary | Edit or remove a visit |
| POST | `/api/clinic/visits/{id}/stage` | secretary, nurse, doctor | Move one step forward |
| POST | `/api/clinic/visits/{id}/vitals` | nurse | Record vital signs |
| POST | `/api/clinic/visits/{id}/consultation` | doctor | Save consultation and prescriptions |
| GET | `/api/me/queue`, `/api/me/visits` | patient | Own place in line / finished visits |

**Documents and clearances**

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| GET / POST | `/api/me/document-requests` | patient | Own requests / request an excuse slip or referral |
| POST | `/api/me/document-requests/{id}/cancel` | patient | Withdraw a pending request |
| GET | `/api/document-requests`, `/api/document-requests/issued` | nurse, doctor, secretary | Requests to answer / issued documents |
| POST | `/api/document-requests/{id}/issue`, `/decline` | nurse (excuse), doctor | Issue or decline |
| GET | `/api/me/document-requests/{id}/file`, `/api/document-requests/{id}/file` | owner / staff | Download the signed PDF |
| GET | `/api/verify/{code}` | anyone | Check a document's QR code |
| GET | `/api/clearance-requirements`, `/api/me/clearances`, `/api/clearances` | anyone / patient / staff | Medical clearance requirements and status |
| POST / PUT | `/api/clearances`, `/api/clearances/{id}/checklist`, `/send`, `/decide` | nurse, doctor | Prepare, send and decide clearances |

**Clinic information, inventory and administration**

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| GET / PUT | `/api/hours` | anyone / admin, secretary | Clinic hours |
| GET / POST / PUT / DELETE | `/api/doctor-schedule` | anyone / admin, secretary | Doctor campus days |
| GET / POST / PUT / DELETE | `/api/exam-schedules` | anyone / admin, secretary | Physical exam dates per course |
| GET / POST / PUT / DELETE | `/api/announcements` (`/manage` for staff) | anyone / secretary | Announcements |
| GET / POST / PATCH | `/api/medicines`, `/restock`, `/movements` | admin (nurse, doctor read) | Medicine inventory |
| GET / POST | `/api/prescriptions/today`, `/{id}/dispense` | nurse | Give prescribed medicine |
| GET / POST | `/api/notifications`, `/read-all`, `/{id}/read` | signed in | In-app notifications |
| GET / POST / PATCH | `/api/admin/staff`, `/{id}/duty`, `/{id}/active` | admin | Staff accounts and duty status |
| GET | `/api/admin/audit` | admin | Audit log |
| POST | `/api/chat` | anyone | AI clinic assistant |
| GET | `/api/health` | anyone | API and database status |

## Testing

```powershell
cd Backend
python -m pip install -r requirements-dev.txt
python -m pytest
```

The tests replace SQL Server with in-memory fakes, so they run on any computer. Tests that use the `sql_db` fixture run
the real repository SQL against an SQLite copy of `schema.sql`. They cover authentication and lockout, roles, bookings
(including patient reschedule and cancel), the queue, documents, QR verification, inventory, the AI assistant's safety
rules and more. GitHub Actions runs the tests, the production build and lint on every push and pull request.

## Non-functional requirements

| Quality | Measurable target |
| --- | --- |
| Performance | 95% of page loads within 3 seconds and 95% of API responses within 1 second on the deployed network |
| Security | 100% of passwords hashed; 0 queries built from user input; every protected route checks the role on the server; 5 failed logins lock an ID for 15 minutes |
| Usability | A first-time patient can book a visit in under 2 minutes; all controls usable by keyboard with touch targets of at least 44 px |
| Reliability | The frontend retries failed reads once and pauses for 15 seconds after repeated failures; `/api/health` reports database status; the AI assistant falls back to basic mode within 12 seconds |
| Maintainability | Layered backend (api → services → repositories); automated tests and lint run on every push |

## Backup and restore

See [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md): SSMS backup and practice restore (`Backend/database/backup_restore.sql`)
and a daily backup script (`Backend/backup_db.py`). Backup files are never stored in Git.

## Deployment

| Part | Suggested host | Notes |
| --- | --- | --- |
| Frontend | Vercel or Netlify | Build command `npm run build`, output folder `dist`. Send `/api/*` to the backend address |
| Backend | Render, Railway or Azure App Service | Start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT` from `Backend`. Set the environment variables above, including `CORS_ORIGINS` and `FORCE_HTTPS_HEADERS=1` |
| Database | Azure SQL Database | Run `schema.sql` on it and use its ODBC connection string. Azure SQL keeps automatic backups |

## Project structure

```text
├── src/                      React frontend
│   ├── App.jsx               Page routing and session handling
│   └── components/           Pages, dashboards for each role, ChatAssistant, MyBookingsCard, …
├── Backend/
│   ├── app/
│   │   ├── api/              REST routes (one file per feature)
│   │   ├── services/         Business rules (bookings, queue, chat, documents, …)
│   │   ├── repositories/     SQL Server access, parameterized queries only
│   │   ├── models/           Request validation (Pydantic)
│   │   └── core/             Settings, database connection, rate limits
│   ├── database/             schema.sql, official_accounts.sql, backup_restore.sql
│   └── tests/                pytest suite
├── docs/                     Backup and restore guide
├── openapi.json              API specification
└── .github/workflows/ci.yml  Tests, build and lint on every push
```

## Team

| Member | GitHub | Role |
| --- | --- | --- |
| Jarel Binggan | `Jarel404` | _role_ |
| _name_ | `Bryllebanquil` | _role_ |
| _name_ | `jotojotkent` | _role_ |
| _name_ | `Judex` | _role_ |

Roles: Project Manager / Integrator, Database Lead, UI/UX Lead, Backend / Architecture Lead, Frontend Developer.

## AI assistance disclosure

As the course guidelines require, the team discloses AI tools used during development:

- **Claude (Anthropic):** reviewed the project against the course requirements, upgraded the clinic assistant (live
  clinic status, staff on duty, polite refusal of unrelated questions), added patient booking reschedule and cancel with
  tests, and drafted this README.
- _Add any other tools the team used and what for._

The team reviewed all AI-assisted changes and can explain every part of the system.
