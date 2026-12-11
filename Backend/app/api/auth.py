from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core import config, rate_limit
from app.models.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyOtpRequest,
)
from app.services.auth_service import (
    AuthenticatedSession,
    authenticate_user,
    request_password_reset,
    register_user,
    resolve_session,
    revoke_session,
    reset_password,
    verify_password_reset,
)

router = APIRouter(tags=["Auth"])
bearer_scheme = HTTPBearer(auto_error=False)
STAFF_ROLES = {"admin", "secretary", "nurse", "doctor"}


def require_session(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedSession:
    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Authentication is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return resolve_session(credentials.credentials)


def require_staff(
    session: AuthenticatedSession = Depends(require_session),
) -> dict[str, str]:
    if session.user["role"] not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Staff access is required.")
    return session.user


def optional_session(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedSession | None:
    """The signed-in session if there is a valid one, otherwise None (never an error)."""
    if credentials is None:
        return None
    try:
        return resolve_session(credentials.credentials)
    except HTTPException:
        return None


@router.post("/register", status_code=201)
def register(http_request: Request, request: RegisterRequest = Body(...)) -> dict[str, str]:
    rate_limit.hit(
        f"register:{rate_limit.client_address(http_request)}",
        config.REGISTER_LIMIT,
        60 * 60,
        "Too many accounts were created from this connection. Please try again later.",
    )
    return register_user(
        request.id_number,
        request.full_name,
        request.email,
        request.phone,
        request.password,
    )


@router.post("/login")
def login(request: LoginRequest = Body(...)) -> dict[str, object]:
    return authenticate_user(request.id_number, request.password, request.role)


@router.get("/me")
def current_user(
    session: AuthenticatedSession = Depends(require_session),
) -> dict[str, str]:
    return session.user


@router.get("/staff/me")
def current_staff(user: dict[str, str] = Depends(require_staff)) -> dict[str, str]:
    return user


@router.delete("/session")
def logout(
    session: AuthenticatedSession = Depends(require_session),
) -> dict[str, str]:
    revoke_session(session)
    return {"message": "Logged out."}


@router.post("/forgot-password")
async def forgot_password(
    request: ForgotPasswordRequest = Body(...),
) -> dict[str, str]:
    return await request_password_reset(request.id_number)


@router.post("/verify-otp")
def verify_otp(request: VerifyOtpRequest = Body(...)) -> dict[str, str]:
    return verify_password_reset(request.id_number, request.otp)


@router.post("/reset-password")
async def update_password(request: ResetPasswordRequest = Body(...)) -> dict[str, str]:
    return await reset_password(request.id_number, request.reset_token, request.password)
