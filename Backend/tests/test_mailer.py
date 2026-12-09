"""Brevo is used (over HTTPS) when its key is set, even if SMTP settings exist."""

import asyncio

from app.core import config
from app.services import mailer


def test_brevo_sends_through_the_web_api(monkeypatch):
    sent = {}

    class Reply:
        def raise_for_status(self):
            pass

    class Client:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers, json):
            sent.update(url=url, headers=headers, json=json)
            return Reply()

    monkeypatch.setattr(config, "BREVO_API_KEY", "key-123")
    monkeypatch.setattr(config, "SMTP_USER", "someone@gmail.com")
    monkeypatch.setattr(config, "SMTP_PASSWORD", "pw")
    monkeypatch.setattr(config, "MAIL_FROM", "SmartClinic <clinic@example.com>")
    monkeypatch.setattr(mailer.httpx, "AsyncClient", Client)

    assert mailer.configured()
    assert asyncio.run(mailer.send_email("patient@example.com", "Code", "Your code is 123456")) is True
    assert sent["url"].startswith("https://api.brevo.com/")
    assert sent["headers"]["api-key"] == "key-123"
    assert sent["json"]["sender"] == {"name": "SmartClinic", "email": "clinic@example.com"}
    assert sent["json"]["to"] == [{"email": "patient@example.com"}]


def test_a_failed_send_is_reported_quietly(monkeypatch):
    class Client:
        def __init__(self, **kwargs):
            raise RuntimeError("network down")

    monkeypatch.setattr(config, "BREVO_API_KEY", "key-123")
    monkeypatch.setattr(mailer.httpx, "AsyncClient", Client)
    assert asyncio.run(mailer.send_email("patient@example.com", "Code", "x")) is False
