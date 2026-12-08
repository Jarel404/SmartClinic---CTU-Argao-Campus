from pydantic import BaseModel, Field


class DoctorAvailabilityIn(BaseModel):
    date: str = Field(..., min_length=10, max_length=10)  # YYYY-MM-DD
    startTime: str = Field(..., min_length=1, max_length=8)  # HH:MM
    endTime: str = Field(..., min_length=1, max_length=8)
    note: str = Field(default="", max_length=200)
