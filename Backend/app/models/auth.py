from typing import Literal

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    id_number: str = Field(..., alias="idNumber", min_length=1, max_length=50)
    full_name: str = Field(..., alias="fullName", min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    phone: str = Field(..., min_length=7, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    id_number: str = Field(..., alias="idNumber", min_length=1, max_length=50)
    password: str = Field(..., min_length=1, max_length=128)
    role: Literal["user", "admin", "secretary", "nurse", "doctor"]


class ForgotPasswordRequest(BaseModel):
    id_number: str = Field(..., alias="idNumber", min_length=1, max_length=50)


class VerifyOtpRequest(BaseModel):
    id_number: str = Field(..., alias="idNumber", min_length=1, max_length=50)
    otp: str = Field(..., min_length=1, max_length=8)


class ResetPasswordRequest(BaseModel):
    id_number: str = Field(..., alias="idNumber", min_length=1, max_length=50)
    reset_token: str = Field(..., alias="resetToken", min_length=1)
    password: str = Field(..., min_length=8, max_length=128)
