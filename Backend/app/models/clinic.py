from typing import Literal, Optional, Union

from pydantic import BaseModel, Field

PatientType = Literal["Student", "Teacher", "Worker", "Other"]
Stage = Literal["Check-In", "With Nurse", "With Doctor", "Done"]


class VisitCreate(BaseModel):
    """Register a walk-in or manually added patient in today's queue."""

    name: str = Field(..., min_length=1, max_length=120)
    type: PatientType = "Other"
    idNumber: Optional[str] = Field(default="", max_length=50)
    phone: Optional[str] = Field(default="", max_length=30)
    reason: Optional[str] = Field(default="", max_length=300)
    time: Optional[str] = Field(default="", max_length=5)  # HH:MM, empty = walk-in
    stage: Literal["Check-In", "With Nurse"] = "Check-In"


class VisitUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    type: Optional[PatientType] = None
    phone: Optional[str] = Field(default=None, max_length=30)
    reason: Optional[str] = Field(default=None, max_length=300)
    time: Optional[str] = Field(default=None, max_length=5)


class StageChange(BaseModel):
    stage: Stage


class BookingCheckIn(BaseModel):
    reference: str = Field(..., min_length=1, max_length=20)
    idNumber: Optional[str] = Field(default="", max_length=50)
    type: Optional[PatientType] = None  # keep the saved type unless the secretary picks one


class VitalsIn(BaseModel):
    bloodPressure: Optional[str] = Field(default="", max_length=10)
    temperature: Optional[str] = Field(default="", max_length=10)
    pulseRate: Optional[str] = Field(default="", max_length=10)
    respiratoryRate: Optional[str] = Field(default="", max_length=10)
    weight: Optional[str] = Field(default="", max_length=10)
    height: Optional[str] = Field(default="", max_length=10)
    notes: Optional[str] = Field(default="", max_length=500)


class MedicationIn(BaseModel):
    """One prescribed medicine: picked from the stock list, or written by hand."""

    medicineId: Optional[int] = Field(default=None, ge=1)
    instructions: str = Field(default="", max_length=200)  # directions, e.g. "1 tablet every 6 hours"
    quantity: Optional[int] = Field(default=None, ge=1, le=1000)


class ConsultationIn(BaseModel):
    diagnosis: str = Field(..., min_length=1, max_length=500)
    medications: list[Union[MedicationIn, str]] = Field(default_factory=list, max_length=20)
    followUp: Optional[str] = Field(default="", max_length=300)
    selfCare: Optional[str] = Field(default="", max_length=500)
    warningSigns: Optional[str] = Field(default="", max_length=500)
    notes: Optional[str] = Field(default="", max_length=1000)
