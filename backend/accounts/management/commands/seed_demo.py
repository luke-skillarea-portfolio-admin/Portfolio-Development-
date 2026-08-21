"""Seed demo data for a client walkthrough.

Creates:
  - 1 agency:        demo_agency        password: DemoPass123!
  - 2 public talents linked to the agency: demo_talent1, demo_talent2
  - 1 hidden talent linked to the agency: demo_hidden (won't show in roster)
  - 1 plain viewer user: demo_viewer

All accounts are pre-verified so no OTP is needed during the demo.

Usage:
    python manage.py seed_demo         # create (idempotent)
    python manage.py seed_demo --wipe  # delete demo users, then re-create
"""
import uuid

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.utils import timezone

User = get_user_model()

PW = 'DemoPass123!'

DEMO_USERNAMES = [
    'demo_agency', 'demo_talent1', 'demo_talent2', 'demo_hidden', 'demo_viewer',
]


class Command(BaseCommand):
    help = 'Seed a client-demo dataset: 1 agency, 3 talents, 1 viewer.'

    def add_arguments(self, parser):
        parser.add_argument('--wipe', action='store_true',
                            help='Delete existing demo_* users before seeding.')
        parser.add_argument('--posts', type=int, default=12,
                            help='How many placeholder posts to seed per public talent (0 to skip).')

    def handle(self, *, wipe, posts, **_):
        if wipe:
            deleted, _details = User.objects.filter(username__in=DEMO_USERNAMES).delete()
            self.stdout.write(self.style.WARNING(f'Deleted {deleted} demo rows.'))

        agency = self._get_or_create_agency('demo_agency', 'agency@demo.local', 'Talent Hub Agency')
        public_talents = []
        for uname, bio, privacy in [
            ('demo_talent1', 'Vocal performer · pop / R&B', 'public'),
            ('demo_talent2', 'Guitarist · jazz / rock', 'public'),
            ('demo_hidden',  'This talent is hidden — should NOT appear in the roster.', 'hidden'),
        ]:
            t = self._get_or_create_talent(uname, f'{uname}@demo.local', agency, bio, privacy)
            if privacy == 'public':
                public_talents.append(t)
        self._get_or_create_viewer('demo_viewer', 'viewer@demo.local')

        # Seed placeholder posts so the bento grid on the profile actually
        # has something to show. Delegate to the dedicated command so it
        # stays reusable on its own.
        if posts > 0:
            for t in public_talents:
                self.stdout.write(f'  + seeding {posts} posts for {t.username}...')
                call_command('seed_talent_posts', t.username, count=posts, wipe=True, verbosity=0)

        self.stdout.write(self.style.SUCCESS('\nDemo dataset ready. Credentials:'))
        self.stdout.write('  username          | password       | account_type')
        self.stdout.write('  ' + '-' * 60)
        for u in User.objects.filter(username__in=DEMO_USERNAMES).order_by('username'):
            self.stdout.write(f'  {u.username:<17} | {PW:<14} | {u.account_type}')
        self.stdout.write('\nDemo tips:')
        self.stdout.write('  1. Log in as demo_viewer -> search for "demo_agency" -> see roster')
        self.stdout.write('  2. Click a talent card -> profile with "Managed by" pill -> click pill')
        self.stdout.write('  3. Log in as demo_agency -> Settings -> Delete Account to demo delete')
        self.stdout.write('     (talents will auto-detach and survive)')

    # ---- helpers ----
    def _get_or_create_agency(self, username, email, bio):
        user, created = User.objects.get_or_create(
            username=username,
            defaults={
                'email': email,
                'account_type': 'agency',
                'agency_tier': 'tier1',
                'bio': bio,
                'genre': 'Multi-genre roster',
                'privacy_setting': 'public',
                'is_email_verified': True,
                'agency_date': timezone.now(),
                'agency_invite_code': uuid.uuid4().hex[:32],
            },
        )
        if created:
            user.set_password(PW)
            user.save()
            self.stdout.write(self.style.SUCCESS(f'  + created agency {username}'))
        else:
            # Make sure existing rows are usable for the demo.
            user.account_type = 'agency'
            user.agency_tier = user.agency_tier or 'tier1'
            user.is_email_verified = True
            user.privacy_setting = 'public'
            user.bio = user.bio or bio
            user.set_password(PW)
            user.save()
            self.stdout.write(f'  ~ refreshed agency {username}')
        return user

    def _get_or_create_talent(self, username, email, agency, bio, privacy):
        user, created = User.objects.get_or_create(
            username=username,
            defaults={
                'email': email,
                'account_type': 'agency_talent',
                'agency': agency,
                'bio': bio,
                'genre': 'Music',
                'privacy_setting': privacy,
                'is_email_verified': True,
                'talent_date': timezone.now(),
            },
        )
        if created:
            user.set_password(PW)
            user.save()
            self.stdout.write(self.style.SUCCESS(f'  + created talent {username} ({privacy})'))
        else:
            user.account_type = 'agency_talent'
            user.agency = agency
            user.privacy_setting = privacy
            user.is_email_verified = True
            user.bio = user.bio or bio
            user.set_password(PW)
            user.save()
            self.stdout.write(f'  ~ refreshed talent {username} ({privacy})')
        return user

    def _get_or_create_viewer(self, username, email):
        user, created = User.objects.get_or_create(
            username=username,
            defaults={
                'email': email,
                'account_type': 'user',
                'is_email_verified': True,
                'privacy_setting': 'public',
            },
        )
        if created:
            user.set_password(PW)
            user.save()
            self.stdout.write(self.style.SUCCESS(f'  + created viewer {username}'))
        else:
            user.is_email_verified = True
            user.set_password(PW)
            user.save()
            self.stdout.write(f'  ~ refreshed viewer {username}')
        return user
