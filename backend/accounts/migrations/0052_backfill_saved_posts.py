# Data migration: backfill every FavoriteVideo / FavoritePhotoPost into the
# new Saved-posts + Collections model. Each affected user gets an auto-created
# default "All Saved" collection, and every existing favorite becomes a
# SavedPost row linked to that collection. The old Favorite* rows are left in
# place as a safety net — a follow-up migration can drop them once the new
# system is verified in production.

from django.db import migrations


def _get_or_create_default_collection(SavedCollection, user_id, cache):
    coll = cache.get(user_id)
    if coll:
        return coll
    existing = SavedCollection.objects.filter(user_id=user_id, is_default=True).first()
    if existing:
        cache[user_id] = existing
        return existing
    # Avoid name collision if the user already owns a folder literally
    # called "All Saved".
    base = 'All Saved'
    name = base
    suffix = 1
    while SavedCollection.objects.filter(user_id=user_id, name=name).exists():
        suffix += 1
        name = f'{base} {suffix}'
    created = SavedCollection.objects.create(user_id=user_id, name=name, is_default=True)
    cache[user_id] = created
    return created


def forward(apps, schema_editor):
    FavoriteVideo = apps.get_model('accounts', 'FavoriteVideo')
    FavoritePhotoPost = apps.get_model('accounts', 'FavoritePhotoPost')
    SavedCollection = apps.get_model('accounts', 'SavedCollection')
    SavedPost = apps.get_model('accounts', 'SavedPost')
    SavedPostCollection = apps.get_model('accounts', 'SavedPostCollection')

    coll_cache = {}

    for fav in FavoriteVideo.objects.iterator():
        coll = _get_or_create_default_collection(SavedCollection, fav.user_id, coll_cache)
        sp, _ = SavedPost.objects.get_or_create(user_id=fav.user_id, video_id=fav.video_id)
        SavedPostCollection.objects.get_or_create(saved_post=sp, collection=coll)

    for fav in FavoritePhotoPost.objects.iterator():
        coll = _get_or_create_default_collection(SavedCollection, fav.user_id, coll_cache)
        sp, _ = SavedPost.objects.get_or_create(user_id=fav.user_id, photo_post_id=fav.photo_post_id)
        SavedPostCollection.objects.get_or_create(saved_post=sp, collection=coll)


def reverse(apps, schema_editor):
    # Best-effort reverse: nuke everything the forward migration created.
    # Users' existing FavoriteVideo/FavoritePhotoPost rows are untouched.
    SavedPostCollection = apps.get_model('accounts', 'SavedPostCollection')
    SavedPost = apps.get_model('accounts', 'SavedPost')
    SavedCollection = apps.get_model('accounts', 'SavedCollection')
    SavedPostCollection.objects.all().delete()
    SavedPost.objects.all().delete()
    SavedCollection.objects.filter(is_default=True).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0051_savedcollection_savedpost_savedpostcollection_and_more'),
    ]

    operations = [
        migrations.RunPython(forward, reverse),
    ]
