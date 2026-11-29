import json
import os
import tempfile
from pathlib import Path

from app.core.config import BACKEND_DIR

BOOKING_FILE = BACKEND_DIR / "data" / "bookings.json"


def list_bookings() -> list[dict]:
    if not BOOKING_FILE.exists():
        return []
    with BOOKING_FILE.open("r", encoding="utf-8") as file:
        bookings = json.load(file)
    if not isinstance(bookings, list):
        raise ValueError("Booking data must contain a JSON list.")
    return bookings


def save_bookings(bookings: list[dict]) -> None:
    BOOKING_FILE.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=BOOKING_FILE.parent,
            prefix="bookings-",
            suffix=".tmp",
            delete=False,
        ) as file:
            temporary_path = Path(file.name)
            json.dump(bookings, file, indent=2)
            file.write("\n")
        os.replace(temporary_path, BOOKING_FILE)
    except Exception:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)
        raise
