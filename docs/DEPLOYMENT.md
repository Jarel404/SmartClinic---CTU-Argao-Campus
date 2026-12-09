# Putting SmartClinic online (Supabase + Render + Vercel)

```
Phone / browser  ->  Vercel (the website)  --/api/*-->  Render (FastAPI backend)  -->  Supabase (PostgreSQL)
```

All three have a free plan. You need a GitHub account and an email address; no school email and no credit card.
The same code still runs on SQL Server on the school computer: `DB_CONNECTION_STRING` decides which database is used.

## 0. Before you start
- Push the latest code to GitHub (the files `render.yaml`, `vercel.json`, `Backend/requirements.txt` and `Backend/database/schema_postgres.sql` must be in the repository).
- Never commit `Backend/.env`. Every secret below is typed into a website dashboard, not into a file.
- Make one long random text for `VERIFY_SECRET` (for example `python -c "import secrets; print(secrets.token_urlsafe(48))"`). Never change it later or old QR codes stop verifying.

## 1. Database: Supabase
1. supabase.com > New project. Pick the region closest to the Philippines (Singapore). Save the **database password** somewhere safe.
2. **SQL Editor > New query**: paste all of `Backend/database/schema_postgres.sql` > Run.
3. New query: paste `Backend/database/official_accounts_postgres.sql` > Run (creates the Admin, Secretary, Nurse and Doctor accounts).
4. New query: paste `Backend/database/supabase_lockdown.sql` > Run. It keeps the tables closed to Supabase's public API; only your backend can read them.
5. Press **Connect** at the top of the project and copy the **Transaction pooler** connection string (port 6543, host `...pooler.supabase.com`, user `postgres.<project-ref>`). Replace `[YOUR-PASSWORD]` with your password. If the password has symbols such as `@ # / :` write them percent-encoded (`@` = `%40`, `#` = `%23`).
   Do **not** use the "Direct connection": it needs IPv6, which Render does not have.

The result looks like `postgresql://postgres.abcdefgh:PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres`.

## 2. Email for password resets: Brevo
Render's free plan blocks Gmail/SMTP ports, so emails go through Brevo's web API (free, 300 a day).
1. brevo.com > sign up > **Senders** > add your Gmail address as a sender and confirm the email Brevo sends you.
2. **SMTP & API > API keys** > create a key and copy it.

## 3. Backend: Render
1. render.com > New > **Blueprint** > choose the repository (it reads `render.yaml`). Or New > Web Service with root directory `Backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
2. Fill in the environment variables it asks for:

| Name | Value |
|---|---|
| `DB_CONNECTION_STRING` | the Supabase string from step 1.5 |
| `VERIFY_SECRET` | your long random text |
| `BREVO_API_KEY` | the key from step 2 |
| `MAIL_FROM` | `SmartClinic <your-verified-address@gmail.com>` |
| `GEMINI_API_KEY` | optional, from aistudio.google.com/apikey (AI assistant; without it the assistant uses simple rules) |
| `CORS_ORIGINS` | your Vercel address (fill it in after step 4) |
| `TRUST_PROXY` = `1`, `FORCE_HTTPS_HEADERS` = `1` | already in `render.yaml` |

3. After the deploy, open `https://<your-service>.onrender.com/api/health`. It must show `{"status":"ok","database":"connected"}`.

## 4. Website: Vercel
1. In the repository edit `vercel.json`: replace `YOUR-BACKEND-NAME.onrender.com` with your Render address. Commit and push.
2. vercel.com > Add New > Project > import the repository. Framework: Vite (detected). Deploy.
3. The site calls `/api/...` on its own address and Vercel forwards it to Render, so the browser never talks to another domain.
4. Put the Vercel address in Render's `CORS_ORIGINS` (not strictly needed with the forwarding, but it is the safe setting).

## 5. After the first deploy: test and secure
- Open the Vercel address on your phone: register a patient, log in, book, open a document, scan its QR code (the QR code now holds your real address).
- **Change the password of all four official accounts** right after the first login and put real emails on them. Their starting passwords were shared in the team and the hashes are in the repository.
- Do not keep demo accounts or test data on the public site.
- Rate limits count per visitor address; keep `TRUST_PROXY=1`.

## 6. Free-plan behaviour to expect
- **Render sleeps** after about 15 minutes without visits; the next request takes up to a minute. Before a demo, open `/api/health` to wake it. To keep it awake, add a free monitor (for example UptimeRobot or cron-job.org) that opens `https://<your-service>.onrender.com/api/health` every 10 minutes. That request also touches the database.
- **Supabase pauses** a free project after a week without activity; the same monitor prevents it. The free database is 500 MB, and profile photos are stored inside it (up to about 2 MB each), so watch the size.
- Back up before the demo: see `docs/BACKUP_RESTORE.md` (`python backup_db.py`).

## 7. If something fails
| Symptom | Likely cause |
|---|---|
| `/api/health` says it cannot connect | wrong password or a non-encoded symbol in `DB_CONNECTION_STRING`, or the direct (IPv6) string was used |
| Website loads but every action fails | `vercel.json` still has the placeholder address, or Render is still waking up |
| 429 "too many requests" for everyone | `TRUST_PROXY` is not `1`, so all visitors look like one |
| Password-reset email never arrives | `BREVO_API_KEY` missing, or the sender address is not verified in Brevo |
| QR code opens a "not verified" page | `VERIFY_SECRET` was changed after the document was issued |
