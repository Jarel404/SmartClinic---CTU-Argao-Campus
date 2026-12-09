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


# ------------------------------------------------ live status, staff on duty, off-topic

from datetime import datetime  # noqa: E402

from app.repositories import account_repository  # noqa: E402


def at(monkeypatch, *args):
    monkeypatch.setattr(chat_service, "_now", lambda: datetime(*args, tzinfo=chat_service.MANILA))


def staff(monkeypatch, *members):
    monkeypatch.setattr(account_repository, "list_staff", lambda: [
        {"account_id": i, "id_number": f"SC-{i}", "full_name": name, "email": "x@y.z", "phone": "0917",
         "role": role, "duty_status": duty, "is_active": True}
        for i, (name, role, duty) in enumerate(members, start=1)
    ])


def test_clinic_status_open_and_closed(monkeypatch):
    monkeypatch.setattr(chat_service.hours_service, "weekly_ranges", lambda: {3: (("08:00", "17:00"),), 4: (("08:00", "17:00"),)})
    at(monkeypatch, 2026, 12, 9, 10, 0)  # Wednesday 10 AM
    assert chat_service._status_text() == "Open now, until 5:00 PM today."
    at(monkeypatch, 2026, 12, 9, 18, 0)  # Wednesday 6 PM
    assert chat_service._status_text() == "Closed now. It opens tomorrow at 8:00 AM."
    at(monkeypatch, 2026, 12, 9, 7, 0)
    assert chat_service._status_text() == "Closed now. It opens later today at 8:00 AM."


def test_staff_on_duty_by_name_and_role(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    staff(monkeypatch, ("Maria Santos", "nurse", "Available"), ("Jose Reyes", "doctor", "Off duty"),
          ("Ana Cruz", "secretary", "With patient"))
    assert "Maria Santos is on duty" in ask(client, "Is Maria on duty?").json()["reply"]
    assert "Jose Reyes is off duty" in ask(client, "Is Dr. Reyes available now?").json()["reply"]
    everyone = ask(client, "Who is on duty today?").json()["reply"]
    assert "Maria Santos" in everyone and "Ana Cruz" in everyone and "Reyes" not in everyone


def test_staff_facts_have_no_contact_details(client, monkeypatch):
    seen = {}
    staff(monkeypatch, ("Maria Santos", "nurse", "Available"))
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(chat_service, "_call_gemini", lambda turns, system: seen.setdefault("system", system) and "ok")
    ask(client, "Who is the nurse?")
    assert "Nurse Maria Santos: Available" in seen["system"]
    assert "x@y.z" not in seen["system"] and "0917" not in seen["system"]
    assert "Clinic status:" in seen["system"] and "unrelated to the clinic" in seen["system"]


def test_unrelated_questions_are_politely_declined(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    for question in ("What is the capital of France?", "Who won the NBA finals?", "Write me a poem"):
        assert ask(client, question).json()["reply"].startswith("I'm sorry, but I can't answer that")


def test_health_questions_go_to_the_nurse(client, monkeypatch):
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    reply = ask(client, "I have a fever, what medicine should I take?").json()["reply"]
    assert "not able to give medical advice" in reply
