"""
Local-only nuke-and-reset for the SQLite database + media folder.

Deletes db.sqlite3 and the media/ directory, then runs migrate to recreate
an empty schema. Optionally re-creates a superadmin if the SUPERADMIN_*
env vars are set.

Refuses to run unless the DB engine is SQLite so this can't be pointed at
a real database by accident.

Run from the backend/ directory (venv activated):
    python reset_local_db.py

To re-create a superadmin in the same step:
    SUPERADMIN_USERNAME=admin SUPERADMIN_PASSWORD='StrongPass!23' \\
    SUPERADMIN_EMAIL_ADDR='you@example.com' python reset_local_db.py
"""
import os
import shutil
import sys
from pathlib import Path

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")
django.setup()

from django.conf import settings  # noqa: E402
from django.core.management import call_command  # noqa: E402


def main() -> int:
    db_config = settings.DATABASES.get("default", {})
    engine = db_config.get("ENGINE", "")
    if "sqlite" not in engine:
        sys.stderr.write(
            f"REFUSING to run: DB engine is '{engine}', not SQLite. "
            "This script is local-only.\n"
        )
        return 2

    db_path = Path(db_config["NAME"])
    backend_dir = Path(__file__).resolve().parent
    media_dir = backend_dir / "media"

    if db_path.exists():
        db_path.unlink()
        print(f"Deleted {db_path}")
    else:
        print(f"No DB file at {db_path} (skipped)")

    if media_dir.exists():
        shutil.rmtree(media_dir)
        print(f"Deleted {media_dir}")
    else:
        print(f"No media dir at {media_dir} (skipped)")

    print("Running migrate...")
    call_command("migrate", interactive=False, verbosity=1)

    if os.environ.get("SUPERADMIN_USERNAME") and os.environ.get("SUPERADMIN_PASSWORD"):
        print("Creating superadmin from env vars...")
        import subprocess
        result = subprocess.run(
            [sys.executable, str(backend_dir / "create_superadmin.py")],
            env=os.environ.copy(),
        )
        if result.returncode != 0:
            return result.returncode
    else:
        print(
            "Skipped superadmin creation (set SUPERADMIN_USERNAME + "
            "SUPERADMIN_PASSWORD to auto-create one)."
        )

    print("Done. Local DB is fresh.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
