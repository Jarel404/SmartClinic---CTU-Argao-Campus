from typing import Literal

from pydantic import BaseModel, Field


class DocumentRequestIn(BaseModel):
    type: Literal["excuse", "referral"]
    reason: str = Field(..., min_length=5, max_length=500)
    absentFrom: str = Field(default="", max_length=10)  # YYYY-MM-DD, excuse slip only
    absentTo: str = Field(default="", max_length=10)


class AttachmentIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    data: str = Field(..., min_length=1, max_length=2_800_000)  # the PDF as base64 (about 2 MB)


class IssueIn(BaseModel):
    issueFrom: str = Field(default="", max_length=10)
    issueTo: str = Field(default="", max_length=10)
    referredTo: str = Field(default="", max_length=150)
    remarks: str = Field(default="", max_length=500)
    message: str = Field(default="", max_length=500)  # optional note to the patient
    attachment: AttachmentIn | None = None  # the signed PDF, optional


class DeclineIn(BaseModel):
    message: str = Field(..., min_length=3, max_length=500)
