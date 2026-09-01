"""
Idempotent super admin bootstrap for the live server.

Reads credentials from env vars:
    SUPERADMIN_USERNAME   (required)
    SUPERADMIN_PASSWORD   (required)
    SUPERADMIN_EMAIL_ADDR (optional, defaults to <username>@example.com)

Behavior:
    - If a user with SUPERADMIN_USERNAME exists: password is reset and the
      account is promoted to account_type='superadmin' + staff + superuser +
      email-verified.
    - If it does not exist: a new super admin is created.

Run from the backend/ directory on the server (venv activated):
    SUPERADMIN_USERNAME=mysuper SUPERADMIN_PASSWORD='StrongPass!23' \\
    SUPERADMIN_EMAIL_ADDR='you@example.com' python create_superadmin.py
"""
import os
import sys

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402


def main() -> int:
    username = os.environ.get("SUPERADMIN_USERNAME")
    password = os.environ.get("SUPERADMIN_PASSWORD")
    email = os.environ.get("SUPERADMIN_EMAIL_ADDR") or f"{username}@example.com"

    if not username or not password:
        sys.stderr.write(
            "ERROR: SUPERADMIN_USERNAME and SUPERADMIN_PASSWORD env vars are required.\n"
        )
        return 2

    User = get_user_model()
    user, created = User.objects.get_or_create(
        username=username, defaults={"email": email, "account_type": "superadmin"},
    )
    user.email = email
    user.account_type = "superadmin"
    user.is_staff = True
    user.is_superuser = True
    user.is_active = True
    user.is_email_verified = True
    user.email_verification_token = None
    user.email_verification_code = None
    user.email_verification_expires_at = None
    user.email_verification_attempts = 0
    user.set_password(password)
    user.save()

    action = "Created" if created else "Updated"
    print(f"{action} super admin: username={username} email={email} account_type=superadmin")
    return 0


if __name__ == "__main__":
    sys.exit(main())
