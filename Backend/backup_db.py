"""Makes a SmartClinic database backup file from the command line (for a daily scheduled task).

    python backup_db.py                 saves to ..\\backups next to the project
    python backup_db.py D:\\Backups     saves to a folder you choose
    python backup_db.py --keep 14       also deletes this tool's backups older than 14 days

SQL Server: the folder must be one the SQL Server itself can write to (a .bak file; restore it in SSMS
with database\\backup_restore.sql).
PostgreSQL / Supabase: needs the `pg_dump` program on this computer (a .dump file; restore it with pg_restore).
It uses DB_CONNECTION_STRING from .env. See docs/BACKUP_RESTORE.md.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app.core import config  # noqa: E402  (loads .env)
from app.core.database import uses_postgres  # noqa: E402


def database_name(connection_string: str) -> str:
    found = re.search(r"(?:Database|Initial Catalog)\s*=\s*([^;]+)", connection_string, re.I)
    name = found.group(1).strip() if found else "SmartClinic"
    if not re.fullmatch(r"[A-Za-z0-9_]+", name):  # it is placed in a SQL command, so keep it plain
        raise SystemExit(f"Unsupported database name: {name!r}")
    return name


def backup_sql_server(name: str, target: Path) -> bool:
    import pyodbc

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
        return False
    finally:
        connection.close()
    return True


def backup_postgres(target: Path) -> bool:
    """Uses pg_dump (install the PostgreSQL client tools). Only the SmartClinic tables (schema dbo) are saved."""
    if not shutil.which("pg_dump"):
        print("pg_dump was not found. Install the PostgreSQL client tools (https://www.postgresql.org/download/) and try again.")
        return False
    result = subprocess.run(
        ["pg_dump", "--format=custom", "--no-owner", "--schema=dbo", "--file", str(target), "--dbname", config.DB_CONNECTION_STRING],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        print("Backup failed:", result.stderr.strip()[:500])
        target.unlink(missing_ok=True)
        return False
    check = subprocess.run(["pg_restore", "--list", str(target)], capture_output=True, text=True) if shutil.which("pg_restore") else None
    if check is not None and check.returncode != 0:
        print("The backup file could not be read back:", check.stderr.strip()[:300])
        return False
    return True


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
    if uses_postgres():
        name, extension, target = "smartclinic", "dump", None
        target = folder / f"{name}_{datetime.now():%Y%m%d_%H%M%S}.{extension}"
        if not backup_postgres(target):
            return 1
    else:
        name, extension = database_name(config.DB_CONNECTION_STRING), "bak"
        target = folder / f"{name}_{datetime.now():%Y%m%d_%H%M%S}.{extension}"
        if not backup_sql_server(name, target):
            return 1
    print(f"Backup saved and checked: {target}")

    if args.keep > 0:
        limit = time.time() - args.keep * 86400
        for old in folder.glob(f"{name}_*.{extension}"):
            if old.stat().st_mtime < limit and old != target:
                old.unlink()
                print(f"Removed old backup: {old.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
