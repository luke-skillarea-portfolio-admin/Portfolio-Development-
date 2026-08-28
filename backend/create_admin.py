"""
Idempotent admin bootstrap for the live server.

Reads credentials from env vars so nothing sensitive lives in the file:
    ADMIN_USERNAME   (required)
    ADMIN_PASSWORD   (required)
    ADMIN_EMAIL_ADDR (optional, defaults to <username>@example.com)

Behavior:
    - If a user with ADMIN_USERNAME exists: password is reset and the user is
      promoted to account_type='admin' + staff + superuser + email-verified.
    - If it does not exist: a new admin is created.

The result is a fully usable admin — no email verification link needed —
that can immediately log in via the frontend's Admin Login screen.

Run from the backend/ directory on the server (venv activated):
    ADMIN_USERNAME=myadmin ADMIN_PASSWORD='StrongPass!23' \\
    ADMIN_EMAIL_ADDR='you@example.com' python create_admin.py
"""
import os
import sys

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402


def main() -> int:
    username = os.environ.get("ADMIN_USERNAME")
    password = os.environ.get("ADMIN_PASSWORD")
    email = os.environ.get("ADMIN_EMAIL_ADDR") or f"{username}@example.com"

    if not username or not password:
        sys.stderr.write(
            "ERROR: ADMIN_USERNAME and ADMIN_PASSWORD env vars are required.\n"
        )
        return 2

    User = get_user_model()
    user, created = User.objects.get_or_create(
        username=username, defaults={"email": email, "account_type": "admin"},
    )
    user.email = email
    user.account_type = "admin"
    user.is_staff = True
    user.is_superuser = True
    user.is_active = True
    user.is_email_verified = True
    # Clear any pending verification/reset artifacts.
    user.email_verification_token = None
    user.email_verification_code = None
    user.email_verification_expires_at = None
    user.email_verification_attempts = 0
    user.set_password(password)
    user.save()

    action = "Created" if created else "Updated"
    print(f"{action} admin: username={username} email={email} account_type=admin")
    return 0


if __name__ == "__main__":
    sys.exit(main())
