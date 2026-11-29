from fastapi import APIRouter, Body

from app.models.auth import (
    ForgotPasswordRequest,
    ResetPasswordRequest,
    VerifyOtpRequest,
)
from app.services.auth_service import (
    request_password_reset,
    reset_password,
    verify_password_reset,
)

router = APIRouter()


@router.post("/forgot-password")
async def forgot_password(
    request: ForgotPasswordRequest = Body(...),
) -> dict[str, str]:
    return await request_password_reset(request.email)


@router.post("/verify-otp")
def verify_otp(request: VerifyOtpRequest = Body(...)) -> dict[str, str]:
    return verify_password_reset(request.email, request.otp)


@router.post("/reset-password")
def update_password(request: ResetPasswordRequest = Body(...)) -> dict[str, str]:
    return reset_password(request.email, request.reset_token, request.password)
