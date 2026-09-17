"""
Idempotent agency bootstrap script.

Reads credentials from env vars:
    AGENCY_USERNAME    (required)
    AGENCY_PASSWORD    (required)
    AGENCY_EMAIL_ADDR  (optional, defaults to <username>@example.com)
    AGENCY_TIER        (optional, 'tier1' or 'tier2'. Defaults to 'tier1'.)

Behavior:
    - If a user with AGENCY_USERNAME exists, promote/reset them to a fully
      activated 'agency' account with the given password + tier.
    - Otherwise create a new agency account.
    - Auto-generates a shareable agency_invite_code if the account doesn't
      already have one (used by the existing invite-link flow).

Run from backend/ on the server (venv activated):
    AGENCY_USERNAME=myagency AGENCY_PASSWORD='StrongPass!23' \\
    AGENCY_EMAIL_ADDR='you@example.com' AGENCY_TIER=tier1 \\
    python create_agency.py
"""
import os
import sys

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402
from django.utils import timezone  # noqa: E402


VALID_TIERS = {"tier1", "tier2"}


def main() -> int:
    username = os.environ.get("AGENCY_USERNAME")
    password = os.environ.get("AGENCY_PASSWORD")
    email = os.environ.get("AGENCY_EMAIL_ADDR") or (f"{username}@example.com" if username else None)
    tier = (os.environ.get("AGENCY_TIER") or "tier1").strip().lower()

    if not username or not password:
        sys.stderr.write(
            "ERROR: AGENCY_USERNAME and AGENCY_PASSWORD env vars are required.\n"
        )
        return 2

    if tier not in VALID_TIERS:
        sys.stderr.write(
            f"ERROR: AGENCY_TIER must be one of {sorted(VALID_TIERS)}. Got {tier!r}.\n"
        )
        return 2

    User = get_user_model()
    user, created = User.objects.get_or_create(
        username=username, defaults={"email": email, "account_type": "agency"},
    )
    user.email = email
    user.account_type = "agency"
    user.agency_tier = tier
    user.is_active = True
    user.is_email_verified = True
    if not user.agency_date:
        user.agency_date = timezone.now()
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

    # Give them a shareable invite code if they don't already have one so
    # the InviteTalent screen has content on first login.
    if not user.agency_invite_code:
        user.generate_agency_invite_code()

    action = "Created" if created else "Updated"
    print(
        f"{action} agency: username={username} email={email} "
        f"account_type=agency tier={tier} "
        f"invite_code={user.agency_invite_code}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
