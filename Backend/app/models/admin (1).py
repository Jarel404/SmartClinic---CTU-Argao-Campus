from typing import Literal, Optional

from pydantic import BaseModel, Field


class StaffCreate(BaseModel):
    id_number: str = Field(..., alias="idNumber", min_length=1, max_length=50)
    full_name: str = Field(..., alias="fullName", min_length=2, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    phone: Optional[str] = Field(default="", max_length=30)
    password: str = Field(..., min_length=8, max_length=128)  # temporary password
    role: Literal["secretary", "nurse", "doctor"]


class DutyChange(BaseModel):
    duty: Literal["Available", "With patient", "Off duty"]


class ActiveChange(BaseModel):
    active: bool
