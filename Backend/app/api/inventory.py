from fastapi import APIRouter, Body, Depends, HTTPException, Path

from app.api.auth import require_staff
from app.models.medicines import MedicineCreate, MedicineUpdate, Restock
from app.services import inventory_service

router = APIRouter(tags=["Inventory"])


def _only(*roles: str):
    def check(user: dict = Depends(require_staff)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(status_code=403, detail="Your role cannot do this.")
        return user

    return check


@router.get("/medicines")
def medicines(user: dict = Depends(_only("admin", "doctor", "nurse"))) -> dict:
    """The stock list. Doctors pick from it, the admin manages it."""
    return inventory_service.list_medicines(user["role"])


@router.get("/medicines/movements")
def movements(_admin: dict = Depends(_only("admin"))) -> dict:
    return inventory_service.movements()


@router.post("/medicines", status_code=201)
def add_medicine(request: MedicineCreate = Body(...), user: dict = Depends(_only("admin"))) -> dict:
    return inventory_service.create_medicine(user, request)


@router.patch("/medicines/{medicine_id}")
def edit_medicine(
    medicine_id: int = Path(..., ge=1),
    request: MedicineUpdate = Body(...),
    user: dict = Depends(_only("admin")),
) -> dict:
    return inventory_service.update_medicine(user, medicine_id, request)


@router.delete("/medicines/{medicine_id}")
def delete_medicine(medicine_id: int = Path(..., ge=1), user: dict = Depends(_only("admin"))) -> dict:
    return inventory_service.remove_medicine(user, medicine_id)


@router.post("/medicines/{medicine_id}/restock")
def restock_medicine(
    medicine_id: int = Path(..., ge=1),
    request: Restock = Body(...),
    user: dict = Depends(_only("admin")),
) -> dict:
    return inventory_service.restock(user, medicine_id, request)


@router.get("/prescriptions/today")
def prescriptions_today(_user: dict = Depends(_only("nurse"))) -> dict:
    return inventory_service.pending_prescriptions()


@router.post("/prescriptions/{prescription_id}/dispense")
def dispense(prescription_id: int = Path(..., ge=1), user: dict = Depends(_only("nurse"))) -> dict:
    return inventory_service.dispense(user, prescription_id)
