from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class BookingService(str, Enum):
    consultation = "consultation"
    referral = "referral"
    physical = "physical"


class BookingCreate(BaseModel):
    service: str = Field(..., min_length=1)
    date: str = Field(..., min_length=1)
    time: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1, max_length=80)
    phone: str = Field(..., min_length=1, max_length=30)
    notes: Optional[str] = Field(default="", max_length=300)


class BookingUpdate(BaseModel):
    # All fields are optional, like a small practice PATCH endpoint.
    service: Optional[str] = Field(default=None, min_length=1)
    date: Optional[str] = Field(default=None, min_length=1)
    time: Optional[str] = Field(default=None, min_length=1)
    notes: Optional[str] = Field(default=None, max_length=300)
