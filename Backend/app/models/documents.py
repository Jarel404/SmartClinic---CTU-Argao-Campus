from typing import Literal

from pydantic import BaseModel, Field


class DocumentRequestIn(BaseModel):
    type: Literal["excuse", "referral"]
    reason: str = Field(..., min_length=5, max_length=500)
    absentFrom: str = Field(default="", max_length=10)  # YYYY-MM-DD, excuse slip only
    absentTo: str = Field(default="", max_length=10)


class IssueIn(BaseModel):
    issueFrom: str = Field(default="", max_length=10)
    issueTo: str = Field(default="", max_length=10)
    referredTo: str = Field(default="", max_length=150)
    remarks: str = Field(default="", max_length=500)
    message: str = Field(default="", max_length=500)  # optional note to the patient


class DeclineIn(BaseModel):
    message: str = Field(..., min_length=3, max_length=500)
