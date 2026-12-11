from fastapi import APIRouter, Body, Depends, HTTPException, Path

from app.api.auth import require_staff
from app.models.exam_schedule import ExamScheduleIn
from app.services import exam_schedule_service

router = APIRouter(tags=["Exam Schedule"])


def _schedule_editor(user: dict = Depends(require_staff)) -> dict:
    if user["role"] not in ("admin", "secretary"):
        raise HTTPException(status_code=403, detail="Only the admin or secretary can change the exam schedule.")
    return user


@router.get("/exam-schedules")
def exam_schedules() -> dict:
    """Public: the landing page and patient dashboard show the posted dates."""
    return exam_schedule_service.list_schedules()


@router.post("/exam-schedules", status_code=201)
def add_schedule(request: ExamScheduleIn = Body(...), user: dict = Depends(_schedule_editor)) -> dict:
    return exam_schedule_service.create_schedule(user, request)


@router.put("/exam-schedules/{schedule_id}")
def edit_schedule(
    schedule_id: int = Path(..., ge=1),
    request: ExamScheduleIn = Body(...),
    user: dict = Depends(_schedule_editor),
) -> dict:
    return exam_schedule_service.update_schedule(user, schedule_id, request)


@router.delete("/exam-schedules/{schedule_id}")
def remove_schedule(schedule_id: int = Path(..., ge=1), user: dict = Depends(_schedule_editor)) -> dict:
    return exam_schedule_service.delete_schedule(user, schedule_id)
