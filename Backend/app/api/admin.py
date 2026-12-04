from fastapi import APIRouter, Body, Depends, HTTPException, Path

from app.api.auth import require_staff
from app.models.admin import ActiveChange, DutyChange, StaffCreate
from app.services import staff_service

router = APIRouter()


def admin_only(user: dict = Depends(require_staff)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Only the administrator can do this.")
    return user


@router.get("/admin/staff")
def list_staff(_admin: dict = Depends(admin_only)) -> dict:
    return {"staff": staff_service.list_staff()}


@router.post("/admin/staff", status_code=201)
def create_staff(request: StaffCreate = Body(...), _admin: dict = Depends(admin_only)) -> dict:
    return staff_service.create_staff(request)


@router.patch("/admin/staff/{account_id}/duty")
def change_duty(
    account_id: int = Path(..., ge=1),
    request: DutyChange = Body(...),
    _admin: dict = Depends(admin_only),
) -> dict:
    return staff_service.set_duty(account_id, request.duty)


@router.patch("/admin/staff/{account_id}/active")
def change_active(
    account_id: int = Path(..., ge=1),
    request: ActiveChange = Body(...),
    _admin: dict = Depends(admin_only),
) -> dict:
    return staff_service.set_active(account_id, request.active)
