"""Seed a talent user with N sample posts so profile pages look populated.

Generates colored placeholder PNGs on disk under MEDIA_ROOT and creates the
matching PhotoPost + Photo rows. No external images / network dependency.

    python manage.py seed_talent_posts demo_talent1
    python manage.py seed_talent_posts demo_talent1 --count 24 --wipe
"""
import io
import os
import uuid
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.conf import settings

from accounts.models import PhotoPost, Photo

User = get_user_model()

# Curated palette — high-saturation but muted enough not to look like errors.
PALETTE = [
    ((243, 156, 18), (211, 84, 0)),      # amber → orange
    ((155, 89, 182), (142, 68, 173)),    # violet
    ((52, 152, 219), (41, 128, 185)),    # blue
    ((26, 188, 156), (22, 160, 133)),    # teal
    ((231, 76, 60), (192, 57, 43)),      # red
    ((46, 204, 113), (39, 174, 96)),     # green
    ((241, 196, 15), (243, 156, 18)),    # yellow
    ((149, 165, 166), (127, 140, 141)),  # slate
    ((236, 112, 99), (203, 67, 53)),     # coral
    ((91, 44, 111), (74, 35, 90)),       # deep violet
    ((22, 160, 133), (26, 188, 156)),    # teal-2
    ((93, 173, 226), (52, 152, 219)),    # sky
]

CAPTIONS = [
    "Rehearsal — track 1", "Backstage moment", "Studio session",
    "Cover art draft", "Behind the scenes", "Latest release",
    "Photoshoot BTS", "Live at the club", "In-ear monitor test",
    "Mix session · take 4", "Cover shoot outtake", "Album teaser",
    "Rehearsal — bridge", "Set design test", "Rig check", "Trailer frame",
    "Green room", "Merch mockup", "Poster comp", "Dry run",
    "First cut", "Idea board", "Wardrobe fitting", "Sound check",
]


def _placeholder_png(size, palette_index):
    """Return raw PNG bytes for a 2-color diagonal gradient tile."""
    from PIL import Image
    top, bottom = PALETTE[palette_index % len(PALETTE)]
    w, h = size
    img = Image.new('RGB', (w, h), top)
    px = img.load()
    for y in range(h):
        t = y / max(h - 1, 1)
        r = int(top[0] * (1 - t) + bottom[0] * t)
        g = int(top[1] * (1 - t) + bottom[1] * t)
        b = int(top[2] * (1 - t) + bottom[2] * t)
        for x in range(w):
            px[x, y] = (r, g, b)
    buf = io.BytesIO()
    img.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


class Command(BaseCommand):
    help = "Seed a talent user with placeholder photo posts."

    def add_arguments(self, parser):
        parser.add_argument('username', help='Talent (or agency_talent) username.')
        parser.add_argument('--count', type=int, default=12)
        parser.add_argument('--wipe', action='store_true',
                            help='Remove existing PhotoPost/Photo/media files for this user first.')

    def handle(self, username, *, count, wipe, **_):
        try:
            user = User.objects.get(username__iexact=username)
        except User.DoesNotExist:
            raise CommandError(f'No user "{username}".')
        if user.account_type not in ('talent', 'agency_talent'):
            raise CommandError(f'{username} is `{user.account_type}` — only talents/agency_talents can hold posts.')

        media_dir = os.path.join(str(settings.MEDIA_ROOT), 'user_photos', str(user.id))
        if wipe:
            removed_posts = user.photo_posts.count()
            user.photo_posts.all().delete()  # cascades Photo rows
            if os.path.isdir(media_dir):
                for fname in os.listdir(media_dir):
                    try:
                        os.remove(os.path.join(media_dir, fname))
                    except OSError:
                        pass
            self.stdout.write(self.style.WARNING(f'Wiped {removed_posts} existing posts for {username}.'))

        os.makedirs(media_dir, exist_ok=True)

        # Real aspect-ratio variety so the masonry columns visibly stagger.
        # Mix of portrait, landscape, tall-portrait, wide-banner, square.
        sizes = [
            (600, 900),   # tall portrait (2:3)
            (600, 600),   # square
            (800, 500),   # wide landscape
            (600, 780),   # portrait (10:13)
            (600, 500),   # short landscape
            (600, 1000),  # extra-tall
            (700, 600),   # near-square landscape
            (600, 900),   # tall portrait again
            (800, 450),   # cinematic banner
            (600, 600),   # square
        ]

        for i in range(count):
            size = sizes[i % len(sizes)]
            data = _placeholder_png(size, i)
            fname = f'{uuid.uuid4().hex}.png'
            fpath = os.path.join(media_dir, fname)
            with open(fpath, 'wb') as f:
                f.write(data)

            rel_url = f'{settings.MEDIA_URL.rstrip("/")}/user_photos/{user.id}/{fname}'
            # Store absolute-form URL so both the API and browser can use it
            # without needing request-context rebuilding.
            image_url = f'http://127.0.0.1:8000{rel_url}'

            post = PhotoPost.objects.create(
                user=user,
                description=CAPTIONS[i % len(CAPTIONS)],
                privacy='public',
            )
            Photo.objects.create(post=post, image_url=image_url, order=0)

        self.stdout.write(self.style.SUCCESS(
            f'Seeded {count} posts for {username} at {media_dir}'
        ))
