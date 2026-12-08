"""Medicine inventory rules: add, restock, warn about low stock and expiry, dispense."""

from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException

from app.models.medicines import MedicineCreate, MedicineUpdate, Restock
from app.repositories import clinic_repository, medicine_repository as repo

MANILA = timezone(timedelta(hours=8))
EXPIRY_WARNING_DAYS = 30


def _today() -> date:
    return datetime.now(MANILA).date()


def _time_text(moment: datetime) -> str:
    local = moment.replace(tzinfo=timezone.utc).astimezone(MANILA)
    return f"{local.month}/{local.day}/{local.year} {local.hour % 12 or 12}:{local.minute:02d} {'AM' if local.hour < 12 else 'PM'}"


def _expiry(value: str | None, *, allow_past: bool = False) -> date | None:
    value = (value or "").strip()
    if not value:
        return None
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        raise HTTPException(status_code=400, detail="Enter the expiry date like 2027-06-30.")
    if parsed < _today() and not allow_past:
        raise HTTPException(status_code=400, detail="That expiry date has already passed.")
    return parsed


def _medicine_json(item: dict) -> dict:
    today = _today()
    expiry = item["expiry"]
    expired = expiry is not None and expiry < today
    expiring = expiry is not None and not expired and expiry <= today + timedelta(days=EXPIRY_WARNING_DAYS)
    return {
        "id": item["medicine_id"],
        "name": item["name"],
        "unit": item["unit"],
        "stock": item["stock"],
        "reorderLevel": item["reorder_level"],
        "expiryDate": expiry.isoformat() if expiry else "",
        "active": item["is_active"],
        "low": item["stock"] <= item["reorder_level"],
        "out": item["stock"] == 0,
        "expired": expired,
        "expiringSoon": expiring,
    }


def list_medicines(role: str) -> dict:
    # Only the admin sees medicines that were taken off the list.
    items = repo.list_medicines(include_inactive=role == "admin")
    return {"medicines": [_medicine_json(item) for item in items]}


def _clean_name(name: str) -> str:
    name = " ".join(name.split())
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Enter the medicine name.")
    return name


def create_medicine(user: dict, request: MedicineCreate) -> dict:
    name = _clean_name(request.name)
    medicine_id = repo.create_medicine(
        name, request.unit.strip() or "tablet", request.quantity, request.reorderLevel,
        _expiry(request.expiryDate), user["idNumber"],
    )
    clinic_repository.add_activity(f"{name} was added to the medicine list", user["role"], user["idNumber"], category="inventory")
    return _medicine_json(repo.get_medicine(medicine_id))


def update_medicine(user: dict, medicine_id: int, request: MedicineUpdate) -> dict:
    current = repo.get_medicine(medicine_id)
    if not current:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    # Keep an old (already past) expiry as it is; only a changed date must be in the future.
    new_expiry = _expiry(request.expiryDate, allow_past=_expiry_text(current) == (request.expiryDate or "").strip())
    repo.update_medicine(
        medicine_id, _clean_name(request.name), request.unit.strip() or "tablet",
        request.reorderLevel, new_expiry, request.active,
    )
    return _medicine_json(repo.get_medicine(medicine_id))


def remove_medicine(user: dict, medicine_id: int) -> dict:
    current = repo.get_medicine(medicine_id)
    if not current:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    repo.remove_medicine(medicine_id)
    clinic_repository.add_activity(f"{current['name']} was removed from the medicine list", user["role"], user["idNumber"], category="inventory")
    return {"message": f"{current['name']} was removed from the medicine list."}


def _expiry_text(item: dict) -> str:
    return item["expiry"].isoformat() if item["expiry"] else ""


def restock(user: dict, medicine_id: int, request: Restock) -> dict:
    name = (repo.get_medicine(medicine_id) or {}).get("name")
    if not name:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    note = (request.note or "").strip()
    repo.restock(
        medicine_id, request.quantity, _expiry(request.expiryDate),
        f"Restock: {note}" if note else "Restock", user["idNumber"],
    )
    clinic_repository.add_activity(
        f"{request.quantity} {name} added to stock", user["role"], user["idNumber"], category="inventory")
    return _medicine_json(repo.get_medicine(medicine_id))


def movements() -> dict:
    return {
        "movements": [
            {
                "id": item["movement_id"], "medicine": item["medicine"], "unit": item["unit"],
                "change": item["change"], "reason": item["reason"], "by": item["by"],
                "when": _time_text(item["created_at"]),
            }
            for item in repo.list_movements(30)
        ]
    }


def pending_prescriptions() -> dict:
    """Today's prescriptions: still to give, and the ones already given."""
    today = _today()
    out = []
    for item in repo.list_prescriptions_for_day(today.isoformat()):
        problem = ""
        if not item["dispensed"]:
            if item["medicine_id"] is None or not item["quantity"]:
                problem = "Not in the stock list. Give it by hand."
            elif not item["medicine_active"]:
                problem = "No longer in the stock list."
            elif item["expiry"] is not None and item["expiry"] < today:
                problem = "This stock has expired."
            elif item["stock"] < item["quantity"]:
                problem = f"Only {item['stock']} left in stock."
        out.append(
            {
                "id": item["prescription_id"],
                "visitId": str(item["visit_id"]),
                "patient": item["patient"],
                "instructions": item["instructions"],
                "medicine": item["medicine"] or "",
                "unit": item["unit"] or "",
                "quantity": item["quantity"],
                "stock": item["stock"],
                "dispensed": item["dispensed"],
                "problem": problem,
            }
        )
    return {"prescriptions": out}


def dispense(user: dict, prescription_id: int) -> dict:
    result = repo.dispense(prescription_id, user["idNumber"], _today())
    clinic_repository.add_activity(
        f"{result['quantity']} {result['medicine']} given to {result['patient']}",
        user["role"], user["idNumber"], category="inventory")
    return {
        "message": f"{result['quantity']} {result['unit']} of {result['medicine']} given to {result['patient']}. {result['left']} left.",
        **result,
    }
