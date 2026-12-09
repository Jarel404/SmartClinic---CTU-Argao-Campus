# SmartClinic backend (FastAPI)

The full documentation (setup, environment variables, test accounts, API routes, security and deployment) is in the
[main README](../README.md).

Quick start from this folder:

```powershell
copy .env.example .env          # set DB_CONNECTION_STRING to your SQL Server
python -m pip install -r requirements.txt
python -m app                   # http://127.0.0.1:3001, interactive API docs at /docs
python -m pytest                # tests (needs requirements-dev.txt)
python export_openapi.py        # regenerate ../openapi.json
```

Layers: `app/api` (routes) → `app/services` (business rules) → `app/repositories` (parameterized SQL) → SQL Server
(`database/schema.sql`).
