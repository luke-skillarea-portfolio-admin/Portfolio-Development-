"""
Idempotent talent bootstrap script.

Reads credentials from env vars:
    TALENT_USERNAME   (required)
    TALENT_PASSWORD   (required)
    TALENT_EMAIL_ADDR (optional, defaults to <username>@example.com)

Behavior:
    - If a user with TALENT_USERNAME exists, promote/reset them to a
      fully activated 'talent' account with the given password.
    - Otherwise create a new talent account.

Run from backend/ on the server (venv activated):
    TALENT_USERNAME=mytalent TALENT_PASSWORD='StrongPass!23' \\
    TALENT_EMAIL_ADDR='you@example.com' python create_talent.py
"""
import os
import sys

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402
from django.utils import timezone  # noqa: E402


def main() -> int:
    username = os.environ.get("TALENT_USERNAME")
    password = os.environ.get("TALENT_PASSWORD")
    email = os.environ.get("TALENT_EMAIL_ADDR") or f"{username}@example.com"

    if not username or not password:
        sys.stderr.write(
            "ERROR: TALENT_USERNAME and TALENT_PASSWORD env vars are required.\n"
        )
        return 2

    User = get_user_model()
    user, created = User.objects.get_or_create(
        username=username, defaults={"email": email, "account_type": "talent"},
    )
    user.email = email
    user.account_type = "talent"
    user.is_active = True
    user.is_email_verified = True
    if not user.talent_date:
        user.talent_date = timezone.now()
    # Clear any pending verification/reset artifacts.
    user.email_verification_token = None
    user.email_verification_code = None
    user.email_verification_expires_at = None
    user.email_verification_attempts = 0
    user.password_reset_code = None
    user.password_reset_expires_at = None
    user.password_reset_attempts = 0
    user.set_password(password)
    user.save()

    action = "Created" if created else "Updated"
    print(f"{action} talent: username={username} email={email} account_type=talent")
    return 0


if __name__ == "__main__":
    sys.exit(main())
