import re
from typing import Literal, Optional, Union

from pydantic import BaseModel, Field, field_validator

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


class CompleteVisit(BaseModel):
    outcome: Literal["Treated by nurse", "Advice given", "Medicine given", "Referred elsewhere"]
    note: str = Field(..., min_length=3, max_length=500)


class BookingCheckIn(BaseModel):
    reference: str = Field(..., min_length=1, max_length=20)
    idNumber: Optional[str] = Field(default="", max_length=50)
    type: Optional[PatientType] = None  # keep the saved type unless the secretary picks one


class ProfileUpdate(BaseModel):
    fullName: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    phone: str = Field(..., min_length=7, max_length=30)
    patientType: PatientType = "Other"
    sex: Optional[str] = Field(default="", max_length=20)
    birthdate: Optional[str] = Field(default="", max_length=10)
    homeAddress: Optional[str] = Field(default="", max_length=255)
    course: Optional[str] = Field(default="", max_length=80)
    yearLevel: Optional[str] = Field(default="", max_length=20)
    section: Optional[str] = Field(default="", max_length=40)
    department: Optional[str] = Field(default="", max_length=80)
    position: Optional[str] = Field(default="", max_length=80)
    emergencyName: Optional[str] = Field(default="", max_length=120)
    emergencyRelationship: Optional[str] = Field(default="", max_length=60)
    emergencyPhone: Optional[str] = Field(default="", max_length=30)
    bloodType: Optional[str] = Field(default="", max_length=5)
    priorityCategory: Optional[str] = Field(default="", max_length=30)
    allergies: Optional[str] = Field(default="", max_length=500)
    medications: Optional[str] = Field(default="", max_length=500)
    conditions: Optional[str] = Field(default="", max_length=500)
    photoUrl: Optional[str] = Field(default="", max_length=2_800_000)


_PHOTO_PATTERN = re.compile(r"data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+")


class PhotoUpdate(BaseModel):
    """Change only the profile picture, so the other profile fields cannot block it."""

    photoUrl: str = Field(default="", max_length=2_800_000)

    @field_validator("photoUrl")
    @classmethod
    def _photo_or_empty(cls, value: str) -> str:
        if value and not _PHOTO_PATTERN.fullmatch(value):
            raise ValueError("The picture must be a PNG, JPG or WEBP image.")
        return value


class EmailCodeRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)


class EmailConfirmRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    code: str = Field(..., pattern=r"^\d{6}$")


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
