"""Change a user's account_type from the CLI.

Handy in dev when public signup is restricted to `user` but you want to test
talent/agency-only flows (posting, agency invites, etc.).

    python manage.py set_account_type <username> talent
    python manage.py set_account_type <username> agency --tier tier1
    python manage.py set_account_type <username> agency_talent
"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

User = get_user_model()

VALID_TYPES = {'user', 'talent', 'agency', 'agency_talent'}
VALID_TIERS = {'tier1', 'tier2'}


class Command(BaseCommand):
    help = 'Change a user\'s account_type. Dev-only helper.'

    def add_arguments(self, parser):
        parser.add_argument('username', help='Target user\'s username or email.')
        parser.add_argument('account_type', choices=sorted(VALID_TYPES))
        parser.add_argument('--tier', choices=sorted(VALID_TIERS), default=None,
                            help='Required when upgrading to agency.')

    def handle(self, username, account_type, *, tier, **options):
        try:
            user = User.objects.get(username__iexact=username)
        except User.DoesNotExist:
            try:
                user = User.objects.get(email__iexact=username)
            except User.DoesNotExist:
                raise CommandError(f'No user found for "{username}".')
            except User.MultipleObjectsReturned:
                raise CommandError(f'Multiple users share email "{username}" — pass username instead.')

        if account_type == 'agency' and not tier:
            raise CommandError('--tier is required when setting account_type=agency.')

        old = user.account_type
        user.account_type = account_type
        if account_type == 'talent':
            user.agency_tier = None
            user.talent_date = user.talent_date or timezone.now()
        elif account_type == 'agency':
            user.agency_tier = tier
            user.agency_date = user.agency_date or timezone.now()
            if not user.agency_invite_code:
                import uuid
                user.agency_invite_code = uuid.uuid4().hex[:32]
        user.save()

        self.stdout.write(self.style.SUCCESS(
            f'Updated {user.username}: account_type {old} → {user.account_type}'
            + (f' (tier={user.agency_tier})' if user.agency_tier else '')
        ))
