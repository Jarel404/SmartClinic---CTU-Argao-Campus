import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env")

PORT = int(os.getenv("PORT", "3001"))
DB_CONNECTION_STRING = os.getenv("DB_CONNECTION_STRING", "").strip()
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
# Brevo (free, sends by web API so it works on hosts that block SMTP). Verify one sender address in Brevo first.
BREVO_API_KEY = os.getenv("BREVO_API_KEY", "").strip()
MAIL_FROM = os.getenv("MAIL_FROM", "SmartClinic <onboarding@resend.dev>")
# Gmail SMTP: use an App Password, never the normal Gmail password.
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").replace(" ", "")
DEMO_EMAIL = os.getenv("DEMO_EMAIL", "").strip().lower()
DEMO_OTP = os.getenv("DEMO_OTP", "").strip()

# Websites allowed to call the API from a browser, comma separated, for example
# CORS_ORIGINS=https://smartclinic.example.com. localhost is always allowed for development.
CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]
# Set TRUST_PROXY=1 only when a reverse proxy (nginx, a host's load balancer) sits in front of
# the API and sets X-Forwarded-For. Otherwise every visitor could fake their address.
TRUST_PROXY = os.getenv("TRUST_PROXY", "").strip().lower() in {"1", "true", "yes"}
# Sets HSTS (HTTPS only) when the site is served over HTTPS.
FORCE_HTTPS_HEADERS = os.getenv("FORCE_HTTPS_HEADERS", "").strip().lower() in {"1", "true", "yes"}
# Secret used to sign the QR verification codes on issued documents. Any long random text works.
# If it is empty, the database connection string is used instead. Changing it makes old QR codes invalid.
VERIFY_SECRET = os.getenv("VERIFY_SECRET", "").strip()
# New accounts allowed per address per hour.
REGISTER_LIMIT = int(os.getenv("REGISTER_LIMIT", "5"))

# AI assistant (Google Gemini free tier). Get a key at https://aistudio.google.com/apikey and put it
# ONLY in Backend/.env. Without a key the assistant still answers from clinic data with simple rules.
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"
