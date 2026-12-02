import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env")

PORT = int(os.getenv("PORT", "3001"))
DB_CONNECTION_STRING = os.getenv("DB_CONNECTION_STRING", "").strip()
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
MAIL_FROM = os.getenv("MAIL_FROM", "SmartClinic <onboarding@resend.dev>")
DEMO_EMAIL = os.getenv("DEMO_EMAIL", "").strip().lower()
DEMO_OTP = os.getenv("DEMO_OTP", "").strip()