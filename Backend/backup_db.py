"""Makes a SmartClinic database backup file from the command line (for a daily scheduled task).

    python backup_db.py                 saves to ..\\backups next to the project
    python backup_db.py D:\\Backups     saves to a folder you choose
    python backup_db.py --keep 14       also deletes this tool's backups older than 14 days

The folder must be one the SQL Server itself can write to. It uses DB_CONNECTION_STRING from .env.
Restoring is done in SSMS with database\\backup_restore.sql (see docs/BACKUP_RESTORE.md).
"""
import argparse
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path

import pyodbc

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.core import config  # noqa: E402  (loads .env)


def database_name(connection_string: str) -> str:
    found = re.search(r"(?:Database|Initial Catalog)\s*=\s*([^;]+)", connection_string, re.I)
    name = found.group(1).strip() if found else "SmartClinic"
    if not re.fullmatch(r"[A-Za-z0-9_]+", name):  # it is placed in a SQL command, so keep it plain
        raise SystemExit(f"Unsupported database name: {name!r}")
    return name


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", nargs="?", default=str(Path(__file__).resolve().parent.parent / "backups"))
    parser.add_argument("--keep", type=int, default=0, help="delete backups older than this many days")
    args = parser.parse_args()
    if not config.DB_CONNECTION_STRING:
        print("DB_CONNECTION_STRING is not set in Backend\\.env")
        return 1

    folder = Path(args.folder).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    name = database_name(config.DB_CONNECTION_STRING)
    target = folder / f"{name}_{datetime.now():%Y%m%d_%H%M%S}.bak"

    connection = pyodbc.connect(config.DB_CONNECTION_STRING, autocommit=True, timeout=30)
    try:
        cursor = connection.cursor()
        # BACKUP cannot run inside a transaction and reports progress as extra result sets.
        cursor.execute(f"BACKUP DATABASE [{name}] TO DISK = ? WITH INIT, CHECKSUM, COMPRESSION", str(target))
        while cursor.nextset():
            pass
        cursor.execute("RESTORE VERIFYONLY FROM DISK = ? WITH CHECKSUM", str(target))
        while cursor.nextset():
            pass
    except pyodbc.Error as error:
        print(f"Backup failed: {error}")
        return 1
    finally:
        connection.close()
    print(f"Backup saved and checked: {target}")

    if args.keep > 0:
        limit = time.time() - args.keep * 86400
        for old in folder.glob(f"{name}_*.bak"):
            if old.stat().st_mtime < limit and old != target:
                old.unlink()
                print(f"Removed old backup: {old.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
