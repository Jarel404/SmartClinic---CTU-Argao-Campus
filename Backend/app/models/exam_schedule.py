from pydantic import BaseModel, Field


class ExamScheduleIn(BaseModel):
    examDate: str = Field(..., min_length=10, max_length=10)  # YYYY-MM-DD
    course: str = Field(..., min_length=1, max_length=80)
    note: str = Field(default="", max_length=200)
