"""Photo-only upload, CORS, security headers, registration limit, and booking avatars."""

from datetime import timedelta

from fastapi.testclient import TestClient

from app.core import config
from app.main import app
from app.services.booking_service import _manila_now

PHOTO = "data:image/png;base64,iVBORw0KGgo="


def _login(client, id_number, password, role):
    response = client.post(
        "/api/login", json={"idNumber": id_number, "password": password, "role": role}
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


def _patient(client):
    return _login(client, "CTU-2026-0001", "Patient123!", "user")


def _register(client, n):
    return client.post(
        "/api/register",
        json={
            "idNumber": f"CTU-NEW-{n}", "fullName": f"New Person {n}",
            "email": f"new{n}@example.com", "phone": "09123456789", "password": "Password123!",
        },
    )


# ---------------------------------------------------------------- profile photo


def test_photo_can_be_saved_and_removed_without_the_other_profile_fields():
    client = TestClient(app)
    patient = _patient(client)

    saved = client.patch("/api/me/profile/photo", json={"photoUrl": PHOTO}, headers=patient)
    assert saved.status_code == 200
    assert saved.json()["profile"]["photoUrl"] == PHOTO
    assert client.get("/api/me/profile", headers=patient).json()["photoUrl"] == PHOTO

    removed = client.patch("/api/me/profile/photo", json={"photoUrl": ""}, headers=patient)
    assert removed.status_code == 200
    assert client.get("/api/me/profile", headers=patient).json()["photoUrl"] == ""


def test_photo_upload_keeps_the_rest_of_the_profile():
    client = TestClient(app)
    patient = _patient(client)
    profile = client.get("/api/me/profile", headers=patient).json()
    body = {
        "fullName": profile["fullName"], "email": profile["email"], "phone": profile["phone"],
        "patientType": "Student", "allergies": "Seafood",
    }
    assert client.patch("/api/me/profile", json=body, headers=patient).status_code == 200

    client.patch("/api/me/profile/photo", json={"photoUrl": PHOTO}, headers=patient)

    after = client.get("/api/me/profile", headers=patient).json()
    assert after["allergies"] == "Seafood" and after["patientType"] == "Student"
    assert after["photoUrl"] == PHOTO


def test_photo_must_be_an_image_and_a_patient_must_be_signed_in():
    client = TestClient(app)
    patient = _patient(client)

    bad = client.patch("/api/me/profile/photo", json={"photoUrl": "http://x/y.png"}, headers=patient)
    assert bad.status_code == 422
    script = client.patch(
        "/api/me/profile/photo", json={"photoUrl": "data:text/html;base64,PHNjcmlwdD4="}, headers=patient
    )
    assert script.status_code == 422
    assert client.patch("/api/me/profile/photo", json={"photoUrl": PHOTO}).status_code == 401
    staff = _login(client, "SC-NURSE-001", "Staff123!", "nurse")
    assert client.patch("/api/me/profile/photo", json={"photoUrl": PHOTO}, headers=staff).status_code == 403


# ------------------------------------------------------------------------ CORS


def test_cors_allows_localhost_and_configured_origins_only(monkeypatch):
    client = TestClient(app)
    ask = lambda origin: client.options(  # noqa: E731
        "/api/services",
        headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
    )
    assert ask("http://localhost:5173").headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-origin" not in ask("https://evil.example").headers


def test_cors_origins_setting_is_read_from_the_environment(monkeypatch):
    import importlib

    monkeypatch.setenv("CORS_ORIGINS", "https://clinic.example.com/, https://www.example.com")
    try:
        reloaded = importlib.reload(config)
        assert reloaded.CORS_ORIGINS == ["https://clinic.example.com", "https://www.example.com"]
    finally:
        monkeypatch.delenv("CORS_ORIGINS")
        importlib.reload(config)


# ------------------------------------------------------------- security headers


def test_security_headers_are_on_api_responses():
    response = TestClient(app).get("/api/services")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert response.headers["cache-control"] == "no-store"
    assert "strict-transport-security" not in response.headers


def test_hsts_is_added_when_enabled(monkeypatch):
    monkeypatch.setattr(config, "FORCE_HTTPS_HEADERS", True)
    assert "strict-transport-security" in TestClient(app).get("/api/services").headers


# ------------------------------------------------------------ registration limit


def test_registration_is_rate_limited_per_address(monkeypatch):
    monkeypatch.setattr(config, "REGISTER_LIMIT", 3)
    client = TestClient(app)
    assert [_register(client, n).status_code for n in range(3)] == [201, 201, 201]

    blocked = _register(client, 99)
    assert blocked.status_code == 429
    assert "Too many" in blocked.json()["message"]
    assert int(blocked.headers["retry-after"]) > 0


def test_forwarded_address_is_ignored_unless_the_proxy_is_trusted(monkeypatch):
    monkeypatch.setattr(config, "REGISTER_LIMIT", 1)
    client = TestClient(app)
    first = client.post("/api/register", headers={"X-Forwarded-For": "1.1.1.1"}, json={
        "idNumber": "CTU-A", "fullName": "Person A", "email": "a@example.com",
        "phone": "09123456789", "password": "Password123!"})
    second = client.post("/api/register", headers={"X-Forwarded-For": "2.2.2.2"}, json={
        "idNumber": "CTU-B", "fullName": "Person B", "email": "b@example.com",
        "phone": "09123456789", "password": "Password123!"})
    assert first.status_code == 201 and second.status_code == 429  # faking the header does not help

    monkeypatch.setattr(config, "TRUST_PROXY", True)
    third = client.post("/api/register", headers={"X-Forwarded-For": "3.3.3.3"}, json={
        "idNumber": "CTU-C", "fullName": "Person C", "email": "c@example.com",
        "phone": "09123456789", "password": "Password123!"})
    assert third.status_code == 201


# -------------------------------------------------------------- booking avatars


def _book(client, headers=None, time="08:00", phone="09123456789"):
    day = _manila_now().date() + timedelta(days=1)
    while day.weekday() == 6:
        day += timedelta(days=1)
    return client.post(
        "/api/bookings",
        headers=headers or {},
        json={"service": "consultation", "date": day.isoformat(), "time": time,
              "name": "Demo Patient", "phone": phone},
    )


def test_booking_made_while_signed_in_keeps_the_patient_id_number():
    client = TestClient(app)
    booked = _book(client, _patient(client))
    assert booked.status_code == 201
    assert booked.json()["idNumber"] == "CTU-2026-0001"

    secretary = _login(client, "SC-SECRETARY-001", "Staff123!", "secretary")
    listed = client.get("/api/bookings", headers=secretary).json()["bookings"]
    assert listed[0]["idNumber"] == "CTU-2026-0001"


def test_guest_booking_has_no_id_number_and_a_bad_token_is_ignored():
    client = TestClient(app)
    assert _book(client).json()["idNumber"] == ""
    bad = _book(client, {"Authorization": "Bearer not-a-real-token"}, time="10:00")
    assert bad.status_code == 201 and bad.json()["idNumber"] == ""
