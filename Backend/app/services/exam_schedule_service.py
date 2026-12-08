"""Physical examination schedule: staff post the date for each course, students read it."""

import re
from datetime import date

from fastapi import HTTPException

from app.models.exam_schedule import ExamScheduleIn
from app.repositories import clinic_repository, exam_schedule_repository as repo


def _json(item: dict) -> dict:
    return {"id": item["id"], "examDate": item["date"].isoformat(), "course": item["course"], "note": item["note"]}


def _clean(request: ExamScheduleIn) -> tuple[date, str, str]:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", request.examDate):
        raise HTTPException(status_code=400, detail="Enter the date like 2026-06-30.")
    try:
        exam_date = date.fromisoformat(request.examDate)
    except ValueError:
        raise HTTPException(status_code=400, detail="That date does not exist.")
    course = " ".join(request.course.split())
    if not course:
        raise HTTPException(status_code=400, detail="Choose or type the course.")
    return exam_date, course, request.note.strip()


def list_schedules() -> dict:
    return {"schedules": [_json(item) for item in repo.list_schedules()]}


def create_schedule(user: dict, request: ExamScheduleIn) -> dict:
    exam_date, course, note = _clean(request)
    schedule_id = repo.create_schedule(exam_date, course, note, user["idNumber"])
    clinic_repository.add_activity(
        f"Physical exam for {course} was scheduled on {exam_date.isoformat()}", user["role"], user["idNumber"], category="schedule")
    return _json(repo.get_schedule(schedule_id))


def update_schedule(user: dict, schedule_id: int, request: ExamScheduleIn) -> dict:
    exam_date, course, note = _clean(request)
    if not repo.update_schedule(schedule_id, exam_date, course, note):
        raise HTTPException(status_code=404, detail="That schedule was not found.")
    clinic_repository.add_activity(
        f"Physical exam for {course} was moved to {exam_date.isoformat()}", user["role"], user["idNumber"], category="schedule")
    return _json(repo.get_schedule(schedule_id))


def delete_schedule(user: dict, schedule_id: int) -> dict:
    existing = repo.get_schedule(schedule_id)
    if not existing or not repo.delete_schedule(schedule_id):
        raise HTTPException(status_code=404, detail="That schedule was not found.")
    clinic_repository.add_activity(
        f"Physical exam schedule for {existing['course']} on {existing['date'].isoformat()} was removed",
        user["role"], user["idNumber"], category="schedule")
    return {"ok": True}
