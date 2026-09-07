"""Media storage backend.

One `save_media()` entry point picks the right backend based on env config:

  1. Cloudflare R2 (S3-compatible) — used when `R2_BUCKET` is set.
     Fast global CDN, zero egress fees, cheap storage. Preferred.
  2. Google Cloud Storage — used when `GCS_BUCKET` is set.
  3. Local filesystem — the dev/no-config fallback, files under MEDIA_ROOT.

Callers always get back `{url, is_public, warning}` so the rest of the app
(models, serializers, frontend) doesn't care which backend actually ran.
Switching backends in production is a matter of updating `.env`; no code
changes are required.
"""
from __future__ import annotations

import logging
import os
import uuid

from django.conf import settings

logger = logging.getLogger(__name__)


def r2_is_configured() -> bool:
    """True when the app should use Cloudflare R2 for new uploads."""
    return bool(
        getattr(settings, 'R2_BUCKET', '')
        and getattr(settings, 'R2_ACCESS_KEY_ID', '')
        and getattr(settings, 'R2_SECRET_ACCESS_KEY', '')
        and getattr(settings, 'R2_ENDPOINT_URL', '')
    )


def gcs_is_configured() -> bool:
    """True when the app should use Google Cloud Storage for new uploads."""
    return bool(getattr(settings, 'GCS_BUCKET', '') or os.environ.get('GCS_BUCKET', ''))


class UploadFailed(RuntimeError):
    """Raised for a recoverable storage failure — the view turns this into 5xx."""
    def __init__(self, message: str, *, details: str | None = None, status_code: int = 500):
        super().__init__(message)
        self.details = details
        self.status_code = status_code


def save_media(file_obj, *, folder: str, user_id: int, content_type: str | None = None, request=None) -> dict:
    """Persist an upload and return `{url, is_public, warning}`.

    Args:
      file_obj:     the Django UploadedFile.
      folder:       logical folder (e.g. 'user_videos', 'message_photos').
      user_id:      used to namespace the object key by owner.
      content_type: optional MIME type override for GCS/R2 metadata.
      request:      HttpRequest — used to build absolute URLs when serving locally.
    """
    ext = os.path.splitext(getattr(file_obj, 'name', '') or '')[1] or ''
    key = f"{folder}/{user_id}/{uuid.uuid4().hex}{ext}"

    # Rewind the stream — earlier code paths sometimes consumed the position.
    try:
        file_obj.seek(0)
    except Exception:  # pragma: no cover — some file wrappers don't support seek
        pass

    if r2_is_configured():
        return _save_to_r2(file_obj, key, content_type)
    if gcs_is_configured():
        return _save_to_gcs(file_obj, key, content_type)
    return _save_to_local(file_obj, key, request)


# ---------------------------------------------------------------------------
# Local filesystem backend
# ---------------------------------------------------------------------------

def _save_to_local(file_obj, key: str, request) -> dict:
    """Write the file under MEDIA_ROOT and return a URL served by Django in DEBUG."""
    root = str(settings.MEDIA_ROOT)
    dest = os.path.join(root, key)
    os.makedirs(os.path.dirname(dest), exist_ok=True)

    with open(dest, 'wb') as out:
        # Django's chunked read avoids loading the whole file into memory for large uploads.
        for chunk in file_obj.chunks():
            out.write(chunk)

    rel_url = f"{settings.MEDIA_URL.rstrip('/')}/{key}"
    url = request.build_absolute_uri(rel_url) if request is not None else rel_url
    return {'url': url, 'is_public': True, 'warning': None}


# ---------------------------------------------------------------------------
# Cloudflare R2 backend (S3-compatible)
# ---------------------------------------------------------------------------

def _r2_client():
    """Build a boto3 S3 client pointed at Cloudflare R2.

    Cached on the module so repeated uploads reuse the same HTTP connection
    pool — meaningful for latency because boto3's first-call setup is heavy.
    """
    global _R2_CLIENT_CACHE
    if _R2_CLIENT_CACHE is not None:
        return _R2_CLIENT_CACHE
    import boto3
    from botocore.config import Config as BotoConfig
    _R2_CLIENT_CACHE = boto3.client(
        's3',
        endpoint_url=settings.R2_ENDPOINT_URL,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        # R2 doesn't use AWS regions but boto3 requires one — 'auto' is the
        # convention Cloudflare recommends.
        region_name='auto',
        config=BotoConfig(
            signature_version='s3v4',
            retries={'max_attempts': 3, 'mode': 'standard'},
        ),
    )
    return _R2_CLIENT_CACHE


_R2_CLIENT_CACHE = None


def _save_to_r2(file_obj, key: str, content_type: str | None) -> dict:
    """Upload to Cloudflare R2 and return a public URL under R2_PUBLIC_URL."""
    from botocore.exceptions import BotoCoreError, ClientError

    extra = {}
    if content_type:
        extra['ContentType'] = content_type
    # Long cache is safe — keys are UUIDs and never overwritten.
    extra['CacheControl'] = 'public, max-age=31536000, immutable'

    try:
        _r2_client().upload_fileobj(
            file_obj,
            settings.R2_BUCKET,
            key,
            ExtraArgs=extra,
        )
    except (BotoCoreError, ClientError) as e:
        logger.exception('R2 upload failed for key=%s', key)
        raise UploadFailed(
            'Upload to Cloudflare R2 failed.',
            details=str(e),
            status_code=502,
        ) from e

    public_base = (settings.R2_PUBLIC_URL or '').rstrip('/')
    if not public_base:
        # Public dev URL not configured — return the S3 URL as a graceful
        # fallback and surface a warning so the caller can log it.
        return {
            'url': f"{settings.R2_ENDPOINT_URL.rstrip('/')}/{settings.R2_BUCKET}/{key}",
            'is_public': False,
            'warning': 'R2_PUBLIC_URL is not set — file was uploaded but the returned URL requires a signed request.',
        }
    return {'url': f'{public_base}/{key}', 'is_public': True, 'warning': None}


# ---------------------------------------------------------------------------
# GCS backend
# ---------------------------------------------------------------------------

def _save_to_gcs(file_obj, key: str, content_type: str | None) -> dict:
    # Imported lazily so local-only runs don't pay the import cost or force GCP creds.
    from google.api_core.exceptions import BadRequest, Forbidden
    from google.auth.exceptions import DefaultCredentialsError
    from google.cloud import storage

    bucket_name = getattr(settings, 'GCS_BUCKET', '') or os.environ.get('GCS_BUCKET', '')

    try:
        project = getattr(settings, 'GCS_PROJECT', None)
        client = storage.Client(project=project)
    except DefaultCredentialsError as e:
        raise UploadFailed(
            'Google Cloud credentials not found for GCS upload.',
            details=(
                'Local dev: run `gcloud auth application-default login` OR set '
                'GOOGLE_APPLICATION_CREDENTIALS to a service-account JSON. '
                'Cloud Run: attach a service account with Storage permissions.'
            ),
        ) from e

    blob = client.bucket(bucket_name).blob(key)
    try:
        blob.upload_from_file(file_obj, content_type=content_type)
    except Forbidden as e:
        raise UploadFailed(
            'GCS upload forbidden. Check bucket IAM permissions or that billing is enabled.',
            details=str(e),
            status_code=403,
        ) from e

    is_public = False
    warning = None
    try:
        blob.make_public()
        is_public = True
    except BadRequest:
        warning = (
            'Bucket has uniform bucket-level access enabled, so legacy ACLs cannot be used. '
            'Make the bucket public via IAM (allUsers:objectViewer) if you need public URLs.'
        )
    except Forbidden:
        warning = 'Uploaded but could not set public ACL (forbidden). Adjust bucket permissions if needed.'

    return {'url': blob.public_url, 'is_public': is_public, 'warning': warning}
