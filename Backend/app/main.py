from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core import config
from app.api.admin import router as admin_router
from app.api.auth import router as auth_router
from app.api.bookings import router as bookings_router
from app.api.clinic import router as clinic_router
from app.api.documents import router as documents_router
from app.api.announcements import router as announcements_router
from app.api.clearance import router as clearance_router
from app.api.exam_schedule import router as exam_schedule_router
from app.api.health import router as health_router
from app.api.hours import router as hours_router
from app.api.inventory import router as inventory_router
from app.api.doctor_schedule import router as doctor_schedule_router
from app.api.notifications import router as notifications_router
from app.api.verify import router as verify_router
from app.api.chat import router as chat_router

app = FastAPI(title="SmartClinic API")

# The React dev server (Vite) runs on a different port, so local origins are always allowed.
# For a deployed site, list its address in CORS_ORIGINS (see Backend/.env.example).
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Standard browser protections on every response."""
    response = await call_next(request)
    headers = response.headers
    headers.setdefault("X-Content-Type-Options", "nosniff")
    headers.setdefault("X-Frame-Options", "DENY")
    headers.setdefault("Referrer-Policy", "no-referrer")
    headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    if request.url.path.startswith("/api"):
        # Patient data and sessions must never be kept by a browser or proxy cache.
        headers.setdefault("Cache-Control", "no-store")
    if config.FORCE_HTTPS_HEADERS:
        headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response

app.include_router(announcements_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(admin_router, prefix="/api")
app.include_router(bookings_router, prefix="/api")
app.include_router(clearance_router, prefix="/api")
app.include_router(clinic_router, prefix="/api")
app.include_router(documents_router, prefix="/api")
app.include_router(exam_schedule_router, prefix="/api")
app.include_router(health_router, prefix="/api")
app.include_router(hours_router, prefix="/api")
app.include_router(inventory_router, prefix="/api")
app.include_router(notifications_router, prefix="/api")
app.include_router(verify_router, prefix="/api")
app.include_router(chat_router, prefix="/api")
app.include_router(doctor_schedule_router, prefix="/api")


@app.exception_handler(HTTPException)
async def http_exception_handler(
    request: Request, exception: HTTPException
) -> JSONResponse:
    return JSONResponse(
        status_code=exception.status_code,
        content={"message": exception.detail},
        headers=exception.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exception: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"message": "Invalid request data."},
    )
