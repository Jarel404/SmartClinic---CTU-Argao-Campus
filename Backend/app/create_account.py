import argparse
import re
from getpass import getpass

import bcrypt
from fastapi import HTTPException

from app.repositories.account_repository import create_account

ROLES = ("admin", "secretary", "nurse", "doctor")


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a SmartClinic staff login.")
    parser.add_argument("--id-number", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--email", required=True)
    parser.add_argument("--phone", required=True)
    parser.add_argument("--role", choices=ROLES, required=True)
    args = parser.parse_args()

    email = args.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        parser.error("Enter a valid email address.")

    password = getpass("Password (8+ characters): ")
    if len(password) < 8:
        parser.error("Password must be at least 8 characters.")

    try:
        account = create_account(
            args.id_number,
            args.name,
            email,
            args.phone,
            bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode(
                "utf-8"
            ),
            args.role,
        )
    except HTTPException as error:
        parser.error(str(error.detail))

    print(f"Created {account['role']} account {account['id_number']}.")


if __name__ == "__main__":
    main()
