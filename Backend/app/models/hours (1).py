from pydantic import BaseModel, Field


class HoursSession(BaseModel):
    label: str = Field(..., min_length=1, max_length=40)
    days: list[int] = Field(..., min_length=1, max_length=7)  # 0 = Sunday ... 6 = Saturday
    open: str = Field(..., min_length=4, max_length=5)  # HH:MM
    close: str = Field(..., min_length=4, max_length=5)


class HoursUpdate(BaseModel):
    sessions: list[HoursSession] = Field(..., min_length=1, max_length=20)
