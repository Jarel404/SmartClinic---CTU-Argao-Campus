from pydantic import BaseModel, Field


class ClearanceOpenIn(BaseModel):
    idNumber: str = Field(..., min_length=1, max_length=40)
    group: str = Field(default="general", max_length=20)
    schoolYear: str = Field(default="", max_length=9)


class ChecklistIn(BaseModel):
    group: str = Field(..., max_length=20)
    received: list[str] = Field(default_factory=list, max_length=20)
    notes: str = Field(default="", max_length=300)


class DecisionIn(BaseModel):
    decision: str = Field(..., max_length=20)  # fit / fit_with_remarks / not_cleared
    remarks: str = Field(default="", max_length=500)
