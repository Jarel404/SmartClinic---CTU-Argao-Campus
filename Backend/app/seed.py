"""Create the demo accounts in SQL Server.

Run once after creating the database (from the Backend folder):

    python -m app.seed

It only adds accounts that are missing, so it is safe to run again.
These are practice accounts with well-known passwords. Do not keep them in a
real deployment.
"""

import bcrypt

from app.repositories.account_repository import create_account, get_account_by_id

DEMO_ACCOUNTS = [
    ("CTU-2026-0001", "Demo Patient", "patient@smartclinic.local", "09123456789", "Patient123!", "user"),
    ("SC-ADMIN-001", "Demo Administrator", "admin@smartclinic.local", "09123456780", "Staff123!", "admin"),
    ("SC-SECRETARY-001", "Demo Secretary", "secretary@smartclinic.local", "09123456781", "Staff123!", "secretary"),
    ("SC-NURSE-001", "Demo Nurse", "nurse@smartclinic.local", "09123456782", "Staff123!", "nurse"),
    ("SC-DOCTOR-001", "Demo Doctor", "doctor@smartclinic.local", "09123456783", "Staff123!", "doctor"),
]


def main() -> None:
    for id_number, name, email, phone, password, role in DEMO_ACCOUNTS:
        if get_account_by_id(id_number):
            print(f"Skipped {id_number} (already exists).")
            continue
        password_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
        create_account(id_number, name, email, phone, password_hash, role)
        print(f"Created {role} account {id_number}.")


if __name__ == "__main__":
    main()
