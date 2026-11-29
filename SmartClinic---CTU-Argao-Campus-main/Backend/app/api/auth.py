from fastapi import APIRouter, Body

from app.models.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyOtpRequest,
)
from app.services.auth_service import (
    authenticate_user,
    request_password_reset,
    register_user,
    reset_password,
    verify_password_reset,
)

router = APIRouter()


@router.post("/register", status_code=201)
def register(request: RegisterRequest = Body(...)) -> dict[str, str]:
    return register_user(
        request.id_number,
        request.full_name,
        request.email,
        request.phone,
        request.password,
    )


@router.post("/login")
def login(request: LoginRequest = Body(...)) -> dict[str, str]:
    return authenticate_user(request.id_number, request.password, request.role)


@router.post("/forgot-password")
async def forgot_password(
    request: ForgotPasswordRequest = Body(...),
) -> dict[str, str]:
    return await request_password_reset(request.id_number)


@router.post("/verify-otp")
def verify_otp(request: VerifyOtpRequest = Body(...)) -> dict[str, str]:
    return verify_password_reset(request.id_number, request.otp)


@router.post("/reset-password")
def update_password(request: ResetPasswordRequest = Body(...)) -> dict[str, str]:
    return reset_password(request.id_number, request.reset_token, request.password)
