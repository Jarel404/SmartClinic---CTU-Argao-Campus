"""Sends email for SmartClinic.

Gmail (or any SMTP server) is used when SMTP_USER and SMTP_PASSWORD are set.
Otherwise Resend is used when RESEND_API_KEY is set. With neither, nothing is
sent and the message is printed in the backend console, which is enough for
local development.
"""

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage

import httpx

from app.core import config

logger = logging.getLogger(__name__)


def configured() -> bool:
    return bool((config.SMTP_USER and config.SMTP_PASSWORD) or config.RESEND_API_KEY)


def _send_smtp(to_email: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = config.MAIL_FROM or config.SMTP_USER
    message["To"] = to_email
    message["Subject"] = subject
    message.set_content(body)
    context = ssl.create_default_context()
    if config.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(config.SMTP_HOST, config.SMTP_PORT, timeout=15, context=context) as server:
            server.login(config.SMTP_USER, config.SMTP_PASSWORD)
            server.send_message(message)
    else:
        with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=15) as server:
            server.starttls(context=context)
            server.login(config.SMTP_USER, config.SMTP_PASSWORD)
            server.send_message(message)


async def _send_resend(to_email: str, subject: str, body: str) -> None:
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {config.RESEND_API_KEY}"},
            json={"from": config.MAIL_FROM, "to": [to_email], "subject": subject, "text": body},
        )
    response.raise_for_status()


async def send_email(to_email: str, subject: str, body: str) -> bool:
    """Returns True when the email was handed to a mail service. Never raises."""
    try:
        if config.SMTP_USER and config.SMTP_PASSWORD:
            await asyncio.to_thread(_send_smtp, to_email, subject, body)
            return True
        if config.RESEND_API_KEY:
            await _send_resend(to_email, subject, body)
            return True
    except Exception as error:  # the caller must not reveal whether sending worked
        logger.warning("Email send failed: %s: %s", error.__class__.__name__, str(error)[:200])
        return False
    logger.warning("No mail service configured. Email to %s: %s | %s", to_email, subject, body)
    return False
