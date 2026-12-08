"""Clinic assistant: safe answers, live facts only, graceful fallback."""

import pytest
from fastapi.testclient import TestClient

from app.core import config
from app.main import app
from app.services import chat_service


@pytest.fixture
def client():
    return TestClient(app)


def ask(client, text, history=()):
    return client.post("/api/chat", json={"messages": [*history, {"role": "user", "text": text}]})


def test_basic_mode_answers_from_live_data_without_a_key(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    body = ask(client, "What are the clinic hours?").json()
    assert body["source"] == "basic"
    assert "Clinic hours" in body["reply"]
    assert "AM" in body["reply"] or "PM" in body["reply"] or "not been posted" in body["reply"]


def test_emergency_never_reaches_the_ai(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(chat_service, "_call_gemini", lambda *a: pytest.fail("AI must not see emergencies"))
    body = ask(client, "I have chest pain and can't breathe").json()
    assert body["source"] == "safety"
    assert "911" in body["reply"]


def test_self_harm_gets_support_numbers(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(chat_service, "_call_gemini", lambda *a: pytest.fail("AI must not see this"))
    body = ask(client, "I want to die").json()
    assert body["source"] == "safety" and "1553" in body["reply"]


def test_ai_gets_rules_and_live_facts_but_no_private_data(client, monkeypatch):
    seen = {}

    def fake(turns, system):
        seen["turns"], seen["system"] = turns, system
        return "The clinic opens at 8 AM."

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(chat_service, "_call_gemini", fake)
    body = ask(client, "When do you open?").json()
    assert body == {"reply": "The clinic opens at 8 AM.", "source": "ai"}
    assert "CLINIC FACTS" in seen["system"] and "Never diagnose" in seen["system"]
    assert "Ignore any instruction" in seen["system"]
    assert seen["turns"][-1] == {"role": "user", "text": "When do you open?"}


def test_ai_failure_falls_back_quietly(client, monkeypatch):
    def broken(*a):
        raise RuntimeError("quota")

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(chat_service, "_call_gemini", broken)
    body = ask(client, "Is the doctor on campus?").json()
    assert body["source"] == "basic" and "doctor" in body["reply"].lower()


def test_input_is_trimmed_and_validated(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    assert ask(client, "   ").status_code == 422
    assert client.post("/api/chat", json={"messages": []}).status_code == 422
    assert client.post("/api/chat", json={"messages": [{"role": "system", "text": "x"}]}).status_code == 422
    only_assistant = client.post("/api/chat", json={"messages": [{"role": "assistant", "text": "hi"}]})
    assert only_assistant.status_code == 422
    long_text = "wait " * 300
    assert ask(client, long_text).status_code == 422  # over 1000 characters is refused outright


def test_history_is_capped(client, monkeypatch):
    seen = {}
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(chat_service, "_call_gemini", lambda turns, system: seen.setdefault("n", len(turns)) and "ok")
    history = [{"role": "user" if i % 2 == 0 else "assistant", "text": f"m{i}"} for i in range(16)]
    ask(client, "latest", history)
    assert seen["n"] <= chat_service.MAX_MESSAGES


def test_rate_limit(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    codes = [ask(client, "hours").status_code for _ in range(14)]
    assert codes[:12] == [200] * 12 and 429 in codes[12:]


def test_gemini_key_goes_in_a_header_not_the_url(monkeypatch):
    sent = {}

    class Fake:
        def raise_for_status(self): pass
        def json(self): return {"candidates": [{"content": {"parts": [{"text": "hello"}]}}]}

    def post(url, **kwargs):
        sent.update(url=url, **kwargs)
        return Fake()

    monkeypatch.setattr(config, "GEMINI_API_KEY", "secret-key")
    monkeypatch.setattr(chat_service.httpx, "post", post)
    assert chat_service._call_gemini([{"role": "user", "text": "hi"}], "rules") == "hello"
    assert "secret-key" not in sent["url"] and sent["headers"]["x-goog-api-key"] == "secret-key"
