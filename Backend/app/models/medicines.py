from typing import Optional

from pydantic import BaseModel, Field


class MedicineCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    unit: str = Field(default="tablet", min_length=1, max_length=30)
    quantity: int = Field(default=0, ge=0, le=100000)  # opening stock
    reorderLevel: int = Field(default=20, ge=0, le=100000)
    expiryDate: Optional[str] = Field(default="", max_length=10)  # YYYY-MM-DD


class MedicineUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    unit: str = Field(..., min_length=1, max_length=30)
    reorderLevel: int = Field(..., ge=0, le=100000)
    expiryDate: Optional[str] = Field(default="", max_length=10)
    active: bool = True


class Restock(BaseModel):
    quantity: int = Field(..., ge=1, le=100000)
    expiryDate: Optional[str] = Field(default="", max_length=10)  # new batch expiry, optional
    note: Optional[str] = Field(default="", max_length=60)
