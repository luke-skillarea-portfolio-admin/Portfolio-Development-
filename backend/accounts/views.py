import logging

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.contrib.auth import login, logout
from django.views.decorators.csrf import csrf_exempt
from django.db.models import Case, F, IntegerField, Q, When
from django.core.mail import send_mail
from django.conf import settings
from django.db.models import Sum

logger = logging.getLogger(__name__)
from django.contrib.auth import get_user_model
from django.utils import timezone
from .storage import save_media, UploadFailed
from .models import (
    User, Conversation, Message, Video, PostReport, FavoriteVideo, FavoriteTalent,
    GroupConversation, GroupMember, GroupMessage, PhotoPost, Photo, MessageReport,
    Subfolder, SubfolderAccessPermission, SubfolderAccessRequest,
    PrivateFolderAccess, PrivateFolderAccessRequest, Notification,
    ProfileAccess, ProfileAccessRequest, ProfileView, PostView, FolderView
)
from .serializers import (
    UserRegisterSerializer,
    AdminRegisterSerializer,
    TalentRegisterSerializer,
    AgencyRegisterSerializer,
    AgencyTalentInviteRegisterSerializer,
    AgencyTalentRegisterSerializer,
    LoginSerializer,
    UserSerializer,
    UserProfileSerializer,
    ConversationSerializer,
    MessageSerializer,
    CreateConversationSerializer,
    CreateMessageSerializer,
    VideoSerializer,
    PhotoPostSerializer,
    PostReportSerializer,
    AdminPostReportSerializer,
    CreatePostReportSerializer,
    UpdatePostReportStatusSerializer,
    FavoriteVideoSerializer,
    FavoriteTalentSerializer,
    GroupConversationSerializer,
    GroupMemberSerializer,
    GroupMessageSerializer,
    CreateGroupSerializer,
    MessageReportSerializer,
    CreateMessageReportSerializer,
    UpdateMessageReportStatusSerializer,
    SubfolderSerializer,
    SubfolderAccessPermissionSerializer,
    SubfolderAccessRequestSerializer,
    PrivateFolderAccessSerializer,
    PrivateFolderAccessRequestSerializer,
    NotificationSerializer,
    ProfileAccessSerializer,
    ProfileAccessRequestSerializer,
)
import os
import hmac
import uuid
import subprocess
from decouple import config
import tempfile
import requests as http_requests
from rest_framework.parsers import MultiPartParser, FormParser
from google.cloud import storage
from google.api_core.exceptions import Forbidden
from google.api_core.exceptions import BadRequest
from google.api_core.exceptions import NotFound
from google.auth.exceptions import DefaultCredentialsError
from django.http import FileResponse
from urllib.parse import urlparse, unquote

# --- Video Upload & Listing ---
from rest_framework.views import APIView

# Account types allowed to create posts (video / photo uploads). Basic users
# must subscribe to a Talent plan first; agencies post and also manage their
# talents; admins never post. Mirrored by frontend/src/utils/permissions.js.
POSTING_ROLES = ('talent', 'agency_talent', 'agency')


def _initial_approval_status(user):
    """Agency talents' posts wait for their agency; everyone else's go live."""
    if user.account_type == 'agency_talent' and user.agency_id:
        return 'pending'
    return 'approved'


def _notify_agency_if_pending(post, post_type):
    """Tell the poster's agency that a post is waiting for its approval."""
    if post.approval_status != 'pending':
        return
    Notification.create_notification(
        recipient=post.user.agency,
        notification_type='agency_post_pending',
        message=f'{post.user.username} submitted a post for your approval. Review it on your profile.',
        actor=post.user,
        related_object_type='video' if post_type == 'video' else 'photo_post',
        related_object_id=post.id,
    )


# Admins moderate content; they don't own folders. Checked on account_type so
# an admin impersonating a posting role (for testing) can still create them.
NO_FOLDER_ROLES = ('admin', 'superadmin')
NO_FOLDER_ERROR = 'Admin accounts cannot create folders.'


def _is_admin(user):
    return (getattr(user, 'account_type', None) in ('admin', 'superadmin') or
            getattr(user, 'is_staff', False) or
            getattr(user, 'is_superuser', False))


def _is_super_admin(user):
    return getattr(user, 'account_type', None) == 'superadmin'


def _is_agency(user):
    return getattr(user, 'account_type', None) == 'agency'

def _is_user(user):
    return getattr(user, 'account_type', None) == 'user'


def _human_size(n_bytes):
    if n_bytes >= 1024 * 1024:
        return f"{n_bytes / (1024 * 1024):.1f} MB"
    if n_bytes >= 1024:
        return f"{n_bytes / 1024:.1f} KB"
    return f"{n_bytes} B"


def validate_upload(file_obj, *, allowed_mime_types, max_bytes, kind='file'):
    """Validate an uploaded file's size and MIME type.

    Returns (True, None) when valid, or (False, drf_response) when not — the caller
    just returns the response as-is. Keeping this in one place means every upload
    endpoint gives the same error shape/copy.
    """
    if not file_obj:
        return False, Response({'error': f'No {kind} provided.'}, status=status.HTTP_400_BAD_REQUEST)

    size = getattr(file_obj, 'size', 0) or 0
    if size <= 0:
        return False, Response({'error': 'File appears to be empty.'}, status=status.HTTP_400_BAD_REQUEST)
    if size > max_bytes:
        return False, Response(
            {
                'error': f'File too large. Maximum size is {_human_size(max_bytes)}; this file is {_human_size(size)}.',
                'max_bytes': max_bytes,
                'file_bytes': size,
            },
            # 413 Payload Too Large — the semantically correct status.
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )

    content_type = (getattr(file_obj, 'content_type', '') or '').lower().split(';')[0].strip()
    if content_type not in allowed_mime_types:
        pretty = ', '.join(sorted({m.split('/')[-1] for m in allowed_mime_types}))
        return False, Response(
            {
                'error': f'Unsupported file type "{content_type or "unknown"}". Allowed: {pretty}.',
                'content_type': content_type,
                'allowed': sorted(allowed_mime_types),
            },
            status=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        )
    return True, None


class VideoUploadView(APIView):
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        # Only POSTING_ROLES can post. We check account_type explicitly so an
        # admin who has impersonated a posting role for testing can still
        # upload as that role.
        acct = getattr(request.user, 'account_type', None)
        if acct not in POSTING_ROLES:
            return Response({'error': 'Only Talent, Agency Talent and Agency accounts can post.'}, status=403)

        file_obj = request.FILES.get('video')
        folder_id = request.data.get('folder_id', None)
        description = request.data.get('description', '')

        ok, err = validate_upload(
            file_obj,
            allowed_mime_types=settings.ALLOWED_VIDEO_MIME_TYPES,
            max_bytes=settings.MAX_UPLOAD_SIZE,
            kind='video',
        )
        if not ok:
            return err
        content_type = (getattr(file_obj, 'content_type', '') or '').lower().split(';')[0].strip()

        try:
            result = save_media(
                file_obj,
                folder='user_videos',
                user_id=request.user.id,
                content_type=content_type,
                request=request,
            )
        except UploadFailed as e:
            return Response({'error': str(e), 'details': e.details}, status=e.status_code)

        video_url = result['url']
        is_public = result['is_public']
        public_warning = result['warning']

        # Handle folder assignment and privacy
        subfolder = None
        privacy = 'public'  # Default privacy
        
        if folder_id:
            try:
                from .models import Subfolder
                # All users (including agency_talent) upload to their own folders
                subfolder = Subfolder.objects.get(id=folder_id, user=request.user)
                # Inherit privacy from folder
                privacy = subfolder.privacy
            except Subfolder.DoesNotExist:
                return Response({'error': 'Invalid folder selected.'}, status=400)

        # Save Video model
        video = Video.objects.create(
            user=request.user,
            video_url=video_url,
            subfolder=subfolder,  # Use subfolder instead of folder
            description=description,
            privacy=privacy,
            duration=None,
            width=None,
            height=None,
            approval_status=_initial_approval_status(request.user),
        )
        _notify_agency_if_pending(video, 'video')
        serializer = VideoSerializer(video)
        payload = serializer.data
        payload['is_public'] = is_public
        if not is_public:
            payload['warning'] = public_warning or 'Video uploaded but is not public.'

        return Response(payload, status=201)


class PhotoUploadView(APIView):
    """Create a post with one or more media items (photo/video/GIF).

    Accepts either legacy `images` field (photos only, pre-mixed-media clients)
    or the new `media` field (mixed types). Talents can upload up to 30 items
    per post; other roles keep the 5-item cap. A folder is required — either
    pick an existing `folder_id` OR supply `create_folder_name` (+ optional
    `create_folder_privacy`) to create one inline.
    """
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        # Only POSTING_ROLES can post. We check account_type explicitly so an
        # admin who has impersonated a posting role for testing can still
        # upload as that role.
        acct = getattr(request.user, 'account_type', None)
        if acct not in POSTING_ROLES:
            return Response({'error': 'Only Talent, Agency Talent and Agency accounts can post.'}, status=403)

        # New clients send `media` (mixed types); older clients send `images`.
        files = request.FILES.getlist('media') or request.FILES.getlist('images')
        folder_id = request.data.get('folder_id', None)
        create_folder_name = (request.data.get('create_folder_name') or '').strip()
        create_folder_privacy = (request.data.get('create_folder_privacy') or 'public').strip()
        description = request.data.get('description', '')

        if not files:
            return Response({'error': 'No files provided.'}, status=400)

        max_items = Photo.max_items_for(request.user)
        if len(files) > max_items:
            return Response({'error': f'You can upload at most {max_items} items per post.'}, status=400)

        # Resolve the folder. A folder is required — no default/orphan posts.
        from .models import Subfolder
        subfolder = None
        if folder_id:
            try:
                subfolder = Subfolder.objects.get(id=folder_id, user=request.user)
            except Subfolder.DoesNotExist:
                return Response({'error': 'Invalid folder selected.'}, status=400)
        elif create_folder_name:
            if create_folder_privacy not in ('public', 'private', 'hidden'):
                return Response({'error': 'Folder privacy must be public, private, or hidden.'}, status=400)
            # get_or_create keeps re-uploads to the same name idempotent.
            subfolder, _ = Subfolder.objects.get_or_create(
                user=request.user,
                name=create_folder_name[:255],
                defaults={'privacy': create_folder_privacy, 'privacy_type': create_folder_privacy},
            )
        else:
            return Response({'error': 'Please select a folder or create a new one.'}, status=400)

        allowed = (
            settings.ALLOWED_IMAGE_MIME_TYPES
            | settings.ALLOWED_VIDEO_MIME_TYPES
        )
        # Validate every file up-front so a mid-batch failure doesn't leave orphan blobs.
        for f in files:
            ok, err = validate_upload(
                f,
                allowed_mime_types=allowed,
                max_bytes=settings.MAX_UPLOAD_SIZE,
                kind='file',
            )
            if not ok:
                return err

        # Upload each file, remembering the resolved media_type so the
        # per-item DB row records the right kind for rendering.
        uploaded = []  # list of (url, media_type)
        try:
            for f in files:
                content_type = (getattr(f, 'content_type', '') or '').lower().split(';')[0].strip()
                if content_type == 'image/gif':
                    media_type = 'gif'
                elif content_type in settings.ALLOWED_IMAGE_MIME_TYPES:
                    media_type = 'photo'
                else:
                    media_type = 'video'

                result = save_media(
                    f,
                    folder='user_media',
                    user_id=request.user.id,
                    content_type=content_type,
                    request=request,
                )
                uploaded.append((result['url'], media_type))
        except UploadFailed as e:
            return Response({'error': str(e), 'details': e.details}, status=e.status_code)

        post = PhotoPost.objects.create(
            user=request.user,
            subfolder=subfolder,
            description=description,
            privacy=subfolder.privacy,  # Post inherits folder privacy
            approval_status=_initial_approval_status(request.user),
        )
        for order, (url, media_type) in enumerate(uploaded):
            Photo.objects.create(post=post, image_url=url, media_type=media_type, order=order)
        _notify_agency_if_pending(post, 'photo')

        serializer = PhotoPostSerializer(post, context={'request': request})
        return Response(serializer.data, status=201)


class MessageAttachmentUploadView(APIView):
    """Upload a photo or video attachment for messages"""
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        file_obj = request.FILES.get('file')
        allowed = (
            settings.ALLOWED_IMAGE_MIME_TYPES
            | settings.ALLOWED_VIDEO_MIME_TYPES
            | settings.ALLOWED_AUDIO_MIME_TYPES
        )
        ok, err = validate_upload(
            file_obj,
            allowed_mime_types=allowed,
            max_bytes=settings.MAX_UPLOAD_SIZE,
            kind='file',
        )
        if not ok:
            return err

        content_type = (getattr(file_obj, 'content_type', '') or '').lower().split(';')[0].strip()
        if content_type in settings.ALLOWED_IMAGE_MIME_TYPES:
            attachment_type = 'photo'
            folder = 'message_photos'
        elif content_type in settings.ALLOWED_VIDEO_MIME_TYPES:
            attachment_type = 'video'
            folder = 'message_videos'
        else:
            attachment_type = 'audio'
            folder = 'message_audio'

        try:
            result = save_media(
                file_obj,
                folder=folder,
                user_id=request.user.id,
                content_type=content_type,
                request=request,
            )
        except UploadFailed as e:
            return Response({'error': str(e), 'details': e.details}, status=e.status_code)

        return Response({
            'attachment_type': attachment_type,
            'attachment_url': result['url'],
            'message': 'File uploaded successfully'
        }, status=201)


class ProfilePictureUploadView(APIView):
    """Upload profile picture for authenticated user"""
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request):
        file_obj = request.FILES.get('profile_picture')
        # Profile avatars: cap at 10 MB and disallow GIFs (per product decision — avatars are static).
        avatar_types = settings.ALLOWED_IMAGE_MIME_TYPES - {'image/gif'}
        ok, err = validate_upload(
            file_obj,
            allowed_mime_types=avatar_types,
            max_bytes=settings.MAX_PROFILE_PICTURE_SIZE,
            kind='image',
        )
        if not ok:
            return err

        content_type = (getattr(file_obj, 'content_type', '') or '').lower().split(';')[0].strip()
        try:
            result = save_media(
                file_obj,
                folder='profile_pictures',
                user_id=request.user.id,
                content_type=content_type,
                request=request,
            )
        except UploadFailed as e:
            return Response({'error': str(e), 'details': e.details}, status=e.status_code)

        request.user.profile_picture = result['url']
        request.user.save(update_fields=['profile_picture'])
        return Response({'profile_picture': request.user.profile_picture}, status=200)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def user_videos_view(request):
    """List videos visible to the current user"""
    from django.db.models import Q
    user = request.user
    
    # Define folder privacy filter for posts view
    public_folder_filter = (
        Q(subfolder__isnull=True, folder__isnull=True) |  # No folder at all
        Q(subfolder__privacy='public') |  # In public subfolder
        Q(subfolder__isnull=True, folder__privacy='public')  # In public PostFolder
    )
    
    # Agency talent accounts see only their own videos (like normal talent)
    if user.account_type == 'agency_talent':
        videos = Video.objects.filter(user=user).filter(public_folder_filter).order_by('-created_at')

    # Admin sees all videos (no folder filtering for admin)
    elif user.account_type == 'admin':
        videos = Video.objects.all().order_by('-created_at')

    # Talent and agency accounts see only their own videos from public folders
    else:
        from django.db.models import Q
        videos = Video.objects.filter(user=user).filter(
            Q(subfolder__isnull=True, folder__isnull=True) |  # No folder at all
            Q(subfolder__privacy='public') |  # In public subfolder
            Q(subfolder__isnull=True, folder__privacy='public')  # In public PostFolder
        ).order_by('-created_at')

    serializer = VideoSerializer(videos, many=True, context={'request': request})
    return Response({'videos': serializer.data})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def user_photo_posts_view(request):
    """The caller's own photo posts from public folders (any approval status)."""
    posts = PhotoPost.objects.filter(user=request.user).filter(
        Q(subfolder__isnull=True, folder__isnull=True) |
        Q(subfolder__privacy='public') |
        Q(subfolder__isnull=True, folder__privacy='public')
    ).order_by('-created_at')
    serializer = PhotoPostSerializer(posts, many=True, context={'request': request})
    return Response({'photo_posts': serializer.data})


@api_view(['GET'])
@permission_classes([AllowAny])
def feed_videos_view(request):
    """List all public videos for the main feed (most recent first)"""
    videos = Video.objects.filter(
        privacy='public',
        user__privacy_setting__in=['public', 'private'],
        is_suspended=False,
        approval_status='approved',
    ).order_by('-created_at')[:100]
    serializer = VideoSerializer(videos, many=True, context={'request': request})
    return Response({'videos': serializer.data})


@api_view(['GET'])
@permission_classes([AllowAny])
def posts_feed_view(request):
    """Unified feed: recent videos and photo posts ordered by created_at desc."""
    # Only show public posts in the main feed (private posts are only for specific viewers)
    # Filter out suspended posts - they should not appear in the feed
    # Also filter out posts in private/hidden folders
    from django.db.models import Q
    
    # `hidden` profiles are unlisted — their posts must not surface in the
    # public feed. Only `public` and `private` profiles can appear here (private
    # profiles' posts stay visible in the feed even if the profile page itself
    # gates viewing, matching the pre-existing `feed_videos_view` behavior).
    author_privacy_ok = Q(user__privacy_setting__in=['public', 'private'])
    author_not_suspended = Q(user__is_suspended=False)
    folder_public = (
        Q(subfolder__isnull=True, folder__isnull=True) |
        Q(subfolder__privacy='public') |
        Q(subfolder__isnull=True, folder__privacy='public')
    )

    videos = Video.objects.filter(
        is_suspended=False,
        approval_status='approved',
        privacy='public',
    ).filter(author_privacy_ok).filter(author_not_suspended).filter(folder_public).order_by('-created_at')[:100]

    photos = PhotoPost.objects.filter(
        is_suspended=False,
        approval_status='approved',
        privacy='public',
    ).filter(author_privacy_ok).filter(author_not_suspended).filter(folder_public).order_by('-created_at')[:100]

    v_items = []
    for v in videos:
        v_items.append({
            'type': 'video',
            **VideoSerializer(v, context={'request': request}).data,
        })

    p_items = []
    for p in photos:
        p_items.append({
            'type': 'photo',
            **PhotoPostSerializer(p, context={'request': request}).data,
        })

    # Merge and sort by created_at desc
    items = v_items + p_items
    items.sort(key=lambda x: x.get('created_at'), reverse=True)
    return Response({'posts': items})


@csrf_exempt
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_photo_post_view(request, post_id):
    """Delete a photo post (owner only)."""
    try:
        post = PhotoPost.objects.get(id=post_id)
    except PhotoPost.DoesNotExist:
        return Response({'error': 'Photo post not found'}, status=status.HTTP_404_NOT_FOUND)

    if post.user_id != request.user.id:
        return Response({'error': 'Not authorized to delete this post'}, status=status.HTTP_403_FORBIDDEN)

    # Deleting the PhotoPost will cascade delete related Photo records
    post.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@csrf_exempt
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_video_view(request, video_id):
    """Delete a video (owner only)."""
    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=status.HTTP_404_NOT_FOUND)

    if video.user_id != request.user.id:
        return Response({'error': 'Not authorized to delete this video'}, status=status.HTTP_403_FORBIDDEN)

    video.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([AllowAny])
def video_stream_view(request, video_id):
    """Stream a video through the backend (works even if GCS object is not public)."""
    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=404)

    video_url = getattr(video, 'video_url', '') or ''
    parsed = urlparse(video_url)

    # Local-storage videos live under MEDIA_URL. Redirect the client to Django's
    # media handler instead of trying to stream through GCS.
    from django.http import HttpResponseRedirect
    media_prefix = settings.MEDIA_URL.rstrip('/')
    if parsed.path.startswith(media_prefix + '/'):
        return HttpResponseRedirect(video_url)

    # Expected GCS shape: https://storage.googleapis.com/<bucket>/<object>
    path = unquote(parsed.path or '')
    path = path.lstrip('/')
    parts = path.split('/', 1)
    if len(parts) != 2:
        return Response({'error': 'Invalid stored video URL'}, status=500)

    bucket_name, object_name = parts[0], parts[1]

    try:
        project = getattr(settings, 'GCS_PROJECT', None)
        storage_client = storage.Client(project=project)
        bucket = storage_client.bucket(bucket_name)
        blob = bucket.blob(object_name)
        # Open a streaming reader
        file_like = blob.open('rb')
    except DefaultCredentialsError as e:
        return Response(
            {
                'error': 'Google Cloud credentials not found for GCS streaming.',
                'details': str(e),
            },
            status=500,
        )
    except NotFound:
        return Response({'error': 'Video file not found in storage'}, status=404)

    # Best-effort content type based on extension
    content_type = 'video/mp4' if object_name.lower().endswith('.mp4') else 'application/octet-stream'
    response = FileResponse(file_like, content_type=content_type)
    response['Content-Disposition'] = 'inline'
    return response


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_content_view(request):
    """Get current user's content organized by public/private/hidden sections"""
    user = request.user

    # Agencies post too, so they get their own content like talents (below);
    # their talents' content is managed via agency_talent_content_view.

    # Agency talent accounts see only their own content (like normal talent)
    if user.account_type == 'agency_talent':
        public_subfolders = Subfolder.objects.filter(user=user, privacy_type='public')
        private_subfolders = Subfolder.objects.filter(user=user, privacy_type='private')
        hidden_subfolders = Subfolder.objects.filter(user=user, privacy_type='hidden')

        public_videos = Video.objects.filter(user=user, privacy='public', subfolder__isnull=True)
        private_videos = Video.objects.filter(user=user, privacy='private', subfolder__isnull=True)
        hidden_videos = Video.objects.filter(user=user, privacy='hidden', subfolder__isnull=True)
        public_posts = PhotoPost.objects.filter(user=user, privacy='public', subfolder__isnull=True)
        private_posts = PhotoPost.objects.filter(user=user, privacy='private', subfolder__isnull=True)
        hidden_posts = PhotoPost.objects.filter(user=user, privacy='hidden', subfolder__isnull=True)

    # Admin sees all content
    elif user.account_type == 'admin':
        public_subfolders = Subfolder.objects.filter(privacy_type='public')
        private_subfolders = Subfolder.objects.filter(privacy_type='private')
        hidden_subfolders = Subfolder.objects.filter(privacy_type='hidden')
        public_videos = Video.objects.filter(privacy='public', subfolder__isnull=True)
        private_videos = Video.objects.filter(privacy='private', subfolder__isnull=True)
        hidden_videos = Video.objects.filter(privacy='hidden', subfolder__isnull=True)
        public_posts = PhotoPost.objects.filter(privacy='public', subfolder__isnull=True)
        private_posts = PhotoPost.objects.filter(privacy='private', subfolder__isnull=True)
        hidden_posts = PhotoPost.objects.filter(privacy='hidden', subfolder__isnull=True)

    # Talent and agency accounts see only their own content
    else:
        public_subfolders = Subfolder.objects.filter(user=user, privacy_type='public')
        private_subfolders = Subfolder.objects.filter(user=user, privacy_type='private')
        hidden_subfolders = Subfolder.objects.filter(user=user, privacy_type='hidden')
        public_videos = Video.objects.filter(user=user, privacy='public', subfolder__isnull=True)
        private_videos = Video.objects.filter(user=user, privacy='private', subfolder__isnull=True)
        hidden_videos = Video.objects.filter(user=user, privacy='hidden', subfolder__isnull=True)
        public_posts = PhotoPost.objects.filter(user=user, privacy='public', subfolder__isnull=True)
        private_posts = PhotoPost.objects.filter(user=user, privacy='private', subfolder__isnull=True)
        hidden_posts = PhotoPost.objects.filter(user=user, privacy='hidden', subfolder__isnull=True)

    return Response({
        'public': {
            'subfolders': SubfolderSerializer(public_subfolders, many=True).data,
            'videos': VideoSerializer(public_videos, many=True, context={'request': request}).data,
            'photo_posts': PhotoPostSerializer(public_posts, many=True, context={'request': request}).data,
        },
        'private': {
            'subfolders': SubfolderSerializer(private_subfolders, many=True).data,
            'videos': VideoSerializer(private_videos, many=True, context={'request': request}).data,
            'photo_posts': PhotoPostSerializer(private_posts, many=True, context={'request': request}).data,
        },
        'hidden': {
            'subfolders': SubfolderSerializer(hidden_subfolders, many=True).data,
            'videos': VideoSerializer(hidden_videos, many=True, context={'request': request}).data,
            'photo_posts': PhotoPostSerializer(hidden_posts, many=True, context={'request': request}).data,
        }
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_subfolder_view(request):
    """Create a subfolder in public, private, or hidden section"""
    if request.user.account_type in NO_FOLDER_ROLES:
        return Response({'error': NO_FOLDER_ERROR}, status=403)
    name = request.data.get('name', '').strip()
    description = request.data.get('description', '').strip()
    privacy_type = request.data.get('privacy_type', 'public')

    if not name:
        return Response({'error': 'Subfolder name is required'}, status=400)

    if privacy_type not in ['public', 'private', 'hidden']:
        return Response({'error': 'privacy_type must be public, private, or hidden'}, status=400)

    # Check for duplicate name within same privacy type
    if Subfolder.objects.filter(user=request.user, name=name, privacy_type=privacy_type).exists():
        return Response({'error': f'A subfolder with this name already exists in your {privacy_type} section'}, status=400)

    subfolder = Subfolder.objects.create(
        user=request.user,
        name=name,
        description=description,
        privacy_type=privacy_type
    )
    serializer = SubfolderSerializer(subfolder)
    return Response({'subfolder': serializer.data, 'message': 'Subfolder created'}, status=201)


def _sees_unapproved(viewer, owner):
    """Pending/declined posts are visible only to the poster and their agency."""
    if viewer is None or not viewer.is_authenticated:
        return False
    return viewer.id == owner.id or (owner.agency_id is not None and viewer.id == owner.agency_id)


@api_view(['GET'])
@permission_classes([AllowAny])
def subfolder_detail_view(request, subfolder_id):
    """Get subfolder details with its contents"""
    try:
        subfolder = Subfolder.objects.get(id=subfolder_id)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found'}, status=404)

    if not subfolder.can_view(request.user if request.user.is_authenticated else None):
        return Response({'error': 'You do not have access to this subfolder'}, status=403)

    videos = Video.objects.filter(subfolder=subfolder)
    photo_posts = PhotoPost.objects.filter(subfolder=subfolder)
    if not _sees_unapproved(request.user, subfolder.user):
        videos = videos.filter(approval_status='approved')
        photo_posts = photo_posts.filter(approval_status='approved')

    return Response({
        'subfolder': SubfolderSerializer(subfolder).data,
        'videos': VideoSerializer(videos, many=True, context={'request': request}).data,
        'photo_posts': PhotoPostSerializer(photo_posts, many=True, context={'request': request}).data,
    })


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_subfolder_view(request, subfolder_id):
    """Update subfolder details"""
    try:
        subfolder = Subfolder.objects.get(id=subfolder_id)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found'}, status=404)

    # Check permissions: owner or agency managing their talent's folder
    user = request.user
    if subfolder.user == user:
        # Owner can update their own folder
        pass
    elif user.account_type == 'agency' and subfolder.user.account_type == 'agency_talent' and subfolder.user.agency == user:
        # Agency can update their talent's folder
        pass
    else:
        return Response({'error': 'Not authorized to update this subfolder'}, status=403)

    update_fields = []

    new_name = request.data.get('name')
    if new_name is not None:
        new_name = new_name.strip()
        if new_name and new_name != subfolder.name:
            if Subfolder.objects.filter(user=subfolder.user, name=new_name, privacy_type=subfolder.privacy_type).exclude(id=subfolder_id).exists():
                return Response({'error': 'A subfolder with this name already exists'}, status=400)
            subfolder.name = new_name
            update_fields.append('name')

    new_description = request.data.get('description')
    if new_description is not None:
        subfolder.description = new_description.strip()
        update_fields.append('description')

    if update_fields:
        subfolder.save(update_fields=update_fields + ['updated_at'])

    return Response({
        'message': 'Subfolder updated successfully',
        'subfolder': SubfolderSerializer(subfolder).data
    })


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_subfolder_view(request, subfolder_id):
    """Delete a subfolder and all its contents"""
    try:
        subfolder = Subfolder.objects.get(id=subfolder_id)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found'}, status=404)
    
    # Check permissions: owner or agency managing their talent's folder
    user = request.user
    if subfolder.user == user:
        # Owner can delete their own folder
        pass
    elif user.account_type == 'agency' and subfolder.user.account_type == 'agency_talent' and subfolder.user.agency == user:
        # Agency can delete their talent's folder
        pass
    else:
        return Response({'error': 'Not authorized to delete this subfolder'}, status=403)

    # Delete all videos and photo posts in this subfolder
    Video.objects.filter(subfolder=subfolder).delete()
    PhotoPost.objects.filter(subfolder=subfolder).delete()

    # Delete the subfolder
    subfolder.delete()
    return Response({'message': 'Subfolder and its contents deleted successfully'}, status=204)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def move_video_view(request, video_id):
    """Move a video to a different privacy section, subfolder, and/or folder"""
    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=404)

    # Check permissions based on account type
    user = request.user
    
    # Admin can edit any video
    if user.account_type == 'admin':
        pass
    # Video owner can edit their video
    elif video.user == user:
        pass
    # Agency can edit videos from their agency talents
    elif user.account_type == 'agency' and video.user.account_type == 'agency_talent' and video.user.agency == user:
        pass
    else:
        return Response({'error': 'Video not found or not owned by you'}, status=404)

    # Handle folder update
    folder_id = request.data.get('folder_id')
    if folder_id is not None:
        if folder_id:
            try:
                from .models import PostFolder
                folder = PostFolder.objects.get(id=folder_id, user=video.user)
                video.folder = folder
            except PostFolder.DoesNotExist:
                return Response({'error': 'Folder not found'}, status=404)
        else:
            # No folder selected, use default Videos folder
            try:
                from .models import PostFolder
                folder = PostFolder.objects.get(
                    user=video.user,
                    name="Videos",
                    parent__name="Posts",
                    is_default=True
                )
                video.folder = folder
            except PostFolder.DoesNotExist:
                return Response({'error': 'Default Videos folder not found'}, status=404)

    privacy = request.data.get('privacy')

    if privacy is not None:
        if privacy not in ['public', 'private', 'hidden']:
            return Response({'error': 'Privacy must be public, private, or hidden'}, status=400)

        video.privacy = privacy
        # When changing privacy directly, remove from any subfolder
        video.subfolder = None

    # Check if subfolder_id key exists in request (not just if value is truthy)
    if 'subfolder_id' in request.data:
        subfolder_id = request.data.get('subfolder_id')
        if subfolder_id:
            # For subfolder operations, only the owner can move videos to their subfolders
            if video.user != user:
                return Response({'error': 'Only video owner can move to subfolders'}, status=403)
            try:
                subfolder = Subfolder.objects.get(id=subfolder_id, user=request.user)
            except Subfolder.DoesNotExist:
                return Response({'error': 'Subfolder not found'}, status=404)
            video.subfolder = subfolder
            video.privacy = subfolder.privacy_type  # Match subfolder's privacy type
        else:
            # subfolder_id is null/None, move to root
            video.subfolder = None

    video.save()
    return Response({
        'message': 'Video updated successfully',
        'video': VideoSerializer(video, context={'request': request}).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def move_photo_post_view(request, post_id):
    """Move a photo post to a different privacy section or subfolder"""
    try:
        post = PhotoPost.objects.get(id=post_id)
    except PhotoPost.DoesNotExist:
        return Response({'error': 'Photo post not found'}, status=404)

    # Check permissions based on account type
    user = request.user
    
    # Admin can edit any post
    if user.account_type == 'admin':
        pass
    # Post owner can edit their post
    elif post.user == user:
        pass
    # Agency can edit posts from their agency talents
    elif user.account_type == 'agency' and post.user.account_type == 'agency_talent' and post.user.agency == user:
        pass
    else:
        return Response({'error': 'Photo post not found or not owned by you'}, status=404)

    # Handle folder update
    folder_id = request.data.get('folder_id')
    if folder_id is not None:
        if folder_id:
            try:
                from .models import PostFolder
                folder = PostFolder.objects.get(id=folder_id, user=post.user)
                post.folder = folder
            except PostFolder.DoesNotExist:
                return Response({'error': 'Folder not found'}, status=404)
        else:
            # No folder selected, use default Images folder
            try:
                from .models import PostFolder
                folder = PostFolder.objects.get(
                    user=post.user,
                    name="Images",
                    parent__name="Posts",
                    is_default=True
                )
                post.folder = folder
            except PostFolder.DoesNotExist:
                return Response({'error': 'Default Images folder not found'}, status=404)

    privacy = request.data.get('privacy')

    if privacy is not None:
        if privacy not in ['public', 'private', 'hidden']:
            return Response({'error': 'Privacy must be public, private, or hidden'}, status=400)

        post.privacy = privacy

    # Check if subfolder_id key exists in request (not just if value is truthy)
    if 'subfolder_id' in request.data:
        subfolder_id = request.data.get('subfolder_id')
        if subfolder_id:
            # For subfolder operations, only the owner can move posts to their subfolders
            if post.user != user:
                return Response({'error': 'Only post owner can move to subfolders'}, status=403)
            try:
                subfolder = Subfolder.objects.get(id=subfolder_id, user=request.user)
            except Subfolder.DoesNotExist:
                return Response({'error': 'Subfolder not found'}, status=404)
            post.subfolder = subfolder
            post.privacy = subfolder.privacy_type
        else:
            # subfolder_id is null/None, move to root
            post.subfolder = None

    post.save()
    return Response({
        'message': 'Photo post moved successfully',
        'post': PhotoPostSerializer(post, context={'request': request}).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def toggle_video_privacy_view(request, video_id):
    """Toggle video privacy between public and private"""
    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=404)

    # Check permissions based on account type
    user = request.user
    
    # Admin can change any video's privacy
    if user.account_type == 'admin':
        pass
    # Video owner can change their own video privacy
    elif video.user == user:
        pass
    # Agency can change privacy of videos from their agency talents
    elif user.account_type == 'agency' and video.user.account_type == 'agency_talent' and video.user.agency == user:
        pass
    else:
        return Response({'error': 'You do not have permission to change this video\'s privacy'}, status=403)

    # Set privacy
    new_privacy = request.data.get('privacy')
    if new_privacy not in ['public', 'private']:
        return Response({'error': 'Privacy must be either public or private'}, status=400)

    video.privacy = new_privacy
    video.save()

    return Response({
        'message': f'Video privacy changed to {new_privacy}',
        'video': VideoSerializer(video, context={'request': request}).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def toggle_photo_privacy_view(request, post_id):
    """Toggle photo post privacy between public and private"""
    try:
        post = PhotoPost.objects.get(id=post_id)
    except PhotoPost.DoesNotExist:
        return Response({'error': 'Photo post not found'}, status=404)

    # Check permissions based on account type
    user = request.user
    
    # Admin can change any post's privacy
    if user.account_type == 'admin':
        pass
    # Post owner can change their own post privacy
    elif post.user == user:
        pass
    # Agency can change privacy of posts from their agency talents
    elif user.account_type == 'agency' and post.user.account_type == 'agency_talent' and post.user.agency == user:
        pass
    else:
        return Response({'error': 'You do not have permission to change this post\'s privacy'}, status=403)

    # Set privacy
    new_privacy = request.data.get('privacy')
    if new_privacy not in ['public', 'private']:
        return Response({'error': 'Privacy must be either public or private'}, status=400)

    post.privacy = new_privacy
    post.save()

    return Response({
        'message': f'Photo post privacy changed to {new_privacy}',
        'post': PhotoPostSerializer(post, context={'request': request}).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def grant_subfolder_access_view(request):
    """Grant a user access to a private subfolder"""
    subfolder_id = request.data.get('subfolder_id')
    user_id = request.data.get('user_id')

    if not subfolder_id or not user_id:
        return Response({'error': 'subfolder_id and user_id are required'}, status=400)

    try:
        subfolder = Subfolder.objects.get(id=subfolder_id, user=request.user)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found or not owned by you'}, status=404)

    try:
        granted_to = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=404)

    if granted_to == request.user:
        return Response({'error': 'Cannot grant access to yourself'}, status=400)

    permission, created = SubfolderAccessPermission.objects.get_or_create(
        subfolder=subfolder,
        granted_to=granted_to,
        defaults={'granted_by': request.user}
    )

    SubfolderAccessRequest.objects.filter(subfolder=subfolder, requester=granted_to, status='pending').update(status='approved')

    return Response({
        'message': f'Access granted to {granted_to.username}',
        'created': created
    })


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def revoke_subfolder_access_view(request, subfolder_id, user_id):
    """Revoke a user's access to a private subfolder"""
    try:
        subfolder = Subfolder.objects.get(id=subfolder_id, user=request.user)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found or not owned by you'}, status=404)

    deleted, _ = SubfolderAccessPermission.objects.filter(subfolder=subfolder, granted_to_id=user_id).delete()

    if deleted:
        return Response({'message': 'Access revoked successfully'})
    else:
        return Response({'error': 'No access permission found for this user'}, status=404)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def subfolder_access_list_view(request, subfolder_id):
    """Get list of users who have access to a private subfolder"""
    try:
        subfolder = Subfolder.objects.get(id=subfolder_id, user=request.user)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found or not owned by you'}, status=404)

    permissions = SubfolderAccessPermission.objects.filter(subfolder=subfolder).select_related('granted_to')
    users_with_access = [{
        'id': p.granted_to.id,
        'username': p.granted_to.username,
        'granted_at': p.created_at
    } for p in permissions]

    return Response({
        'subfolder_id': subfolder_id,
        'users_with_access': users_with_access
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def request_subfolder_access_view(request):
    """Request access to a private subfolder"""
    subfolder_id = request.data.get('subfolder_id')
    message = request.data.get('message', '')

    if not subfolder_id:
        return Response({'error': 'subfolder_id is required'}, status=400)

    try:
        subfolder = Subfolder.objects.get(id=subfolder_id)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found'}, status=404)

    if subfolder.user == request.user:
        return Response({'error': 'Cannot request access to your own subfolder'}, status=400)

    if subfolder.privacy_type != 'private':
        return Response({'error': 'This subfolder does not require access permission'}, status=400)

    if SubfolderAccessPermission.objects.filter(subfolder=subfolder, granted_to=request.user).exists():
        return Response({'error': 'You already have access to this subfolder'}, status=400)

    access_request, created = SubfolderAccessRequest.objects.get_or_create(
        subfolder=subfolder,
        requester=request.user,
        defaults={'message': message}
    )

    if not created:
        if access_request.status == 'pending':
            return Response({'message': 'Access request already pending'})
        elif access_request.status == 'approved':
            return Response({'error': 'Your request was already approved'}, status=400)
        elif access_request.status == 'denied':
            access_request.status = 'pending'
            access_request.message = message
            access_request.save()
            # Create notification for re-submitted request
            Notification.create_notification(
                recipient=subfolder.user,
                notification_type='folder_access_request',
                message=f'{request.user.username} re-requested access to your folder "{subfolder.name}"',
                actor=request.user,
                related_object_type='subfolder_access_request',
                related_object_id=access_request.id
            )
            return Response({'message': 'Access request resubmitted'})

    # Create notification for the subfolder owner
    Notification.create_notification(
        recipient=subfolder.user,
        notification_type='folder_access_request',
        message=f'{request.user.username} requested access to your folder "{subfolder.name}"',
        actor=request.user,
        related_object_type='subfolder_access_request',
        related_object_id=access_request.id
    )

    return Response({
        'message': 'Access request sent',
        'request_id': access_request.id
    }, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_subfolder_access_requests_view(request):
    """Get all pending access requests for the current user's subfolders"""
    pending_requests = SubfolderAccessRequest.objects.filter(
        subfolder__user=request.user,
        status='pending'
    ).select_related('subfolder', 'requester').order_by('-created_at')

    serializer = SubfolderAccessRequestSerializer(pending_requests, many=True)
    return Response({
        'pending_requests': serializer.data,
        'count': pending_requests.count()
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def respond_to_subfolder_access_request_view(request, request_id):
    """Approve or deny a subfolder access request"""
    action = request.data.get('action')

    if action not in ['approve', 'deny']:
        return Response({'error': 'action must be "approve" or "deny"'}, status=400)

    try:
        access_request = SubfolderAccessRequest.objects.get(id=request_id, subfolder__user=request.user)
    except SubfolderAccessRequest.DoesNotExist:
        return Response({'error': 'Access request not found'}, status=404)

    if access_request.status != 'pending':
        return Response({'error': f'Request already {access_request.status}'}, status=400)

    if action == 'approve':
        access_request.status = 'approved'
        access_request.save()
        SubfolderAccessPermission.objects.get_or_create(
            subfolder=access_request.subfolder,
            granted_to=access_request.requester,
            defaults={'granted_by': request.user}
        )
        return Response({'message': f'Access granted to {access_request.requester.username}'})
    else:
        access_request.status = 'denied'
        access_request.save()
        return Response({'message': 'Access request denied'})


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def private_folder_invite_link_view(request):
    """Get or generate invite link for user's private folder"""
    if request.method == 'POST':
        # Generate a new invite code
        invite_code = request.user.generate_private_folder_invite_code()
    else:
        # Get existing or generate if none exists
        if not request.user.private_folder_invite_code:
            invite_code = request.user.generate_private_folder_invite_code()
        else:
            invite_code = request.user.private_folder_invite_code

    return Response({
        'invite_code': invite_code,
        'invite_url': f'/private-folder/join/{invite_code}'
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def request_private_folder_access_view(request):
    """Request access to a user's private folder via invite code"""
    invite_code = request.data.get('invite_code')
    message = request.data.get('message', '')

    if not invite_code:
        return Response({'error': 'invite_code is required'}, status=400)

    try:
        owner = User.objects.get(private_folder_invite_code=invite_code)
    except User.DoesNotExist:
        return Response({'error': 'Invalid invite code'}, status=404)

    if owner == request.user:
        return Response({'error': 'You cannot request access to your own private folder'}, status=400)

    # Check if already has access
    if PrivateFolderAccess.objects.filter(owner=owner, granted_to=request.user).exists():
        return Response({'error': 'You already have access to this private folder'}, status=400)

    # Check if already requested
    existing_request = PrivateFolderAccessRequest.objects.filter(owner=owner, requester=request.user).first()
    if existing_request:
        if existing_request.status == 'pending':
            return Response({'error': 'You already have a pending request'}, status=400)
        elif existing_request.status == 'denied':
            # Allow re-request if previously denied
            existing_request.status = 'pending'
            existing_request.message = message
            existing_request.save()
            return Response({
                'message': 'Access request re-submitted',
                'request': PrivateFolderAccessRequestSerializer(existing_request).data
            })

    # Create new request
    access_request = PrivateFolderAccessRequest.objects.create(
        owner=owner,
        requester=request.user,
        message=message
    )

    # Create notification for the profile owner
    Notification.create_notification(
        recipient=owner,
        notification_type='profile_access_request',
        message=f'{request.user.username} requested access to your private folder',
        actor=request.user,
        related_object_type='private_folder_access_request',
        related_object_id=access_request.id
    )

    return Response({
        'message': f'Access request sent to {owner.username}',
        'request': PrivateFolderAccessRequestSerializer(access_request).data
    }, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_private_folder_access_requests_view(request):
    """Get all pending access requests for user's private folder (as owner)"""
    requests = PrivateFolderAccessRequest.objects.filter(owner=request.user, status='pending')
    return Response({
        'requests': PrivateFolderAccessRequestSerializer(requests, many=True).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def respond_to_private_folder_access_request_view(request, request_id):
    """Approve or deny a private folder access request"""
    action = request.data.get('action')

    if action not in ['approve', 'deny']:
        return Response({'error': 'action must be "approve" or "deny"'}, status=400)

    try:
        access_request = PrivateFolderAccessRequest.objects.get(id=request_id, owner=request.user)
    except PrivateFolderAccessRequest.DoesNotExist:
        return Response({'error': 'Access request not found'}, status=404)

    if access_request.status != 'pending':
        return Response({'error': f'Request already {access_request.status}'}, status=400)

    if action == 'approve':
        access_request.status = 'approved'
        access_request.save()
        PrivateFolderAccess.objects.get_or_create(
            owner=request.user,
            granted_to=access_request.requester
        )
        # Notify requester that access was granted
        Notification.create_notification(
            recipient=access_request.requester,
            notification_type='private_folder_access_granted',
            message=f'{request.user.username} approved your private folder access request',
            actor=request.user,
            related_object_type='private_folder_access',
            related_object_id=access_request.id
        )
        return Response({'message': f'Access granted to {access_request.requester.username}'})
    else:
        access_request.status = 'denied'
        access_request.save()
        # Notify requester that access was denied
        Notification.create_notification(
            recipient=access_request.requester,
            notification_type='private_folder_access_denied',
            message=f'{request.user.username} denied your private folder access request',
            actor=request.user,
            related_object_type='private_folder_access_request',
            related_object_id=access_request.id
        )
        return Response({'message': 'Access request denied'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def private_folder_access_list_view(request):
    """Get list of users who have access to current user's private folder"""
    access_list = PrivateFolderAccess.objects.filter(owner=request.user)
    return Response({
        'access_list': PrivateFolderAccessSerializer(access_list, many=True).data
    })


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def revoke_private_folder_access_view(request, user_id):
    """Revoke a user's access to current user's private folder"""
    try:
        access = PrivateFolderAccess.objects.get(owner=request.user, granted_to_id=user_id)
        access.delete()
        return Response({'message': 'Access revoked successfully'})
    except PrivateFolderAccess.DoesNotExist:
        return Response({'error': 'Access not found'}, status=404)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_private_folder_access_view(request, username):
    """Check if current user has access to another user's private folder"""
    try:
        owner = User.objects.get(username=username)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=404)

    # Owner always has access to their own folder
    if owner == request.user:
        return Response({'has_access': True, 'is_owner': True})

    # Check if public profile
    if owner.privacy_setting == 'public':
        return Response({'has_access': True, 'is_public': True})

    # Check if granted access
    has_access = PrivateFolderAccess.objects.filter(owner=owner, granted_to=request.user).exists()

    # Check for pending request
    pending_request = PrivateFolderAccessRequest.objects.filter(
        owner=owner, requester=request.user, status='pending'
    ).exists()

    return Response({
        'has_access': has_access,
        'pending_request': pending_request
    })


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_talent_view(request):
    """DISABLED: public talent signup is no longer allowed.

    Public sign-up is restricted to `user` accounts. Talent accounts are created
    by upgrading from an existing user account (see /api/auth/account/upgrade/).
    """
    return Response(
        {'error': 'Public signup is restricted to user accounts. Upgrade an existing user account to become a talent.'},
        status=status.HTTP_403_FORBIDDEN,
    )


# Group Messaging Views
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_groups_view(request):
    """Get all groups the current user is a member of"""
    user = request.user
    memberships = GroupMember.objects.filter(user=user).exclude(role='pending')
    group_ids = memberships.values_list('group_id', flat=True)
    groups = GroupConversation.objects.filter(id__in=group_ids)
    serializer = GroupConversationSerializer(groups, many=True, context={'request': request})
    return Response({
        'groups': serializer.data
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_group_view(request):
    """Create a new group"""
    serializer = CreateGroupSerializer(data=request.data, context={'request': request})
    if serializer.is_valid():
        group = serializer.save()
        response_serializer = GroupConversationSerializer(group, context={'request': request})
        return Response({
            'group': response_serializer.data,
            'message': 'Group created successfully'
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def group_detail_view(request, group_id):
    """Get group details"""
    user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if user is a member
    if not group.members.filter(user=user).exclude(role='pending').exists():
        return Response({'error': 'Not a member of this group'}, status=status.HTTP_403_FORBIDDEN)
    
    serializer = GroupConversationSerializer(group, context={'request': request})
    return Response({
        'group': serializer.data
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def group_messages_view(request, group_id):
    """Get all messages in a group"""
    user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if user is a member
    if not group.members.filter(user=user).exclude(role='pending').exists():
        return Response({'error': 'Not a member of this group'}, status=status.HTTP_403_FORBIDDEN)
    
    messages = group.messages.all().select_related('sender')
    serializer = GroupMessageSerializer(messages, many=True)
    return Response({
        'messages': serializer.data
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def send_group_message_view(request, group_id):
    """Send a message to a group (with optional attachment)"""
    user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)

    # Check if user is a member
    if not group.members.filter(user=user).exclude(role='pending').exists():
        return Response({'error': 'Not a member of this group'}, status=status.HTTP_403_FORBIDDEN)

    content = request.data.get('content', '').strip()
    attachment_type = request.data.get('attachment_type', 'none')
    attachment_url = request.data.get('attachment_url')

    if attachment_type == 'none' and not content:
        return Response({'error': 'Message content is required'}, status=status.HTTP_400_BAD_REQUEST)

    if attachment_type in ['photo', 'video'] and not attachment_url:
        return Response({'error': 'Attachment URL is required'}, status=status.HTTP_400_BAD_REQUEST)

    if content and len(content) > GroupMessage.MAX_CONTENT_LENGTH:
        return Response({'error': f'Message exceeds {GroupMessage.MAX_CONTENT_LENGTH} characters'}, status=status.HTTP_400_BAD_REQUEST)

    # Handle reply_to
    reply_to_id = request.data.get('reply_to')
    reply_to_message = None
    if reply_to_id:
        try:
            reply_to_message = GroupMessage.objects.get(id=reply_to_id, group=group)
        except GroupMessage.DoesNotExist:
            pass  # Ignore invalid reply_to

    message = GroupMessage.objects.create(
        group=group,
        sender=user,
        content=content,
        attachment_type=attachment_type,
        attachment_url=attachment_url,
        reply_to=reply_to_message,
    )
    # Update group's updated_at
    group.save()

    # Email notification to other active members, rate-limited to avoid spam
    # (send only if we haven't emailed this member for this group in the last 15 min).
    from django.utils import timezone as _tz
    from datetime import timedelta as _td
    _cutoff = _tz.now() - _td(minutes=15)
    _members_to_notify = group.members.exclude(user=user).exclude(role='pending').select_related('user').filter(
        Q(last_email_notified_at__isnull=True) | Q(last_email_notified_at__lt=_cutoff)
    )
    _now = _tz.now()
    for _m in _members_to_notify:
        _send_message_notification_email(
            _m.user, user.username, content,
            is_group=True, group_name=group.name,
        )
        _m.last_email_notified_at = _now
        _m.save(update_fields=['last_email_notified_at'])

    serializer = GroupMessageSerializer(message)
    return Response({
        'message': serializer.data
    }, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_group_invite_link_view(request, group_id):
    """Get or generate invite link for a group (admin only)"""
    user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if user is an admin of the group
    membership = group.members.filter(user=user, role='admin').first()
    if not membership:
        return Response({'error': 'Only group admins can get invite links'}, status=status.HTTP_403_FORBIDDEN)
    
    if not group.invite_code:
        group.generate_invite_code()
    
    return Response({
        'invite_code': group.invite_code,
        'invite_link': f'/group/join/{group.invite_code}'
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def join_group_by_invite_view(request):
    """Join a group using invite code (creates pending membership)"""
    user = request.user
    invite_code = request.data.get('invite_code', '').strip()
    
    if not invite_code:
        return Response({'error': 'Invite code is required'}, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        group = GroupConversation.objects.get(invite_code=invite_code)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Invalid invite code'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if already a member
    existing = group.members.filter(user=user).first()
    if existing:
        if existing.role == 'pending':
            return Response({'error': 'Your request is pending approval'}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'error': 'Already a member of this group'}, status=status.HTTP_400_BAD_REQUEST)
    
    # Create pending membership
    membership = GroupMember.objects.create(
        group=group,
        user=user,
        role='pending'
    )

    # Notify group admins about the join request
    admin_members = group.members.filter(role='admin')
    for admin_member in admin_members:
        Notification.create_notification(
            recipient=admin_member.user,
            notification_type='group_join_request',
            message=f'{user.username} requested to join "{group.name}"',
            actor=user,
            related_object_type='group',
            related_object_id=group.id
        )

    return Response({
        'message': 'Join request submitted. Waiting for admin approval.',
        'group_name': group.name
    }, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def pending_members_view(request, group_id):
    """Get pending members for a group (admin only)"""
    user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if user is an admin
    if not group.members.filter(user=user, role='admin').exists():
        return Response({'error': 'Only group admins can view pending members'}, status=status.HTTP_403_FORBIDDEN)
    
    pending = group.members.filter(role='pending').select_related('user')
    serializer = GroupMemberSerializer(pending, many=True)
    return Response({
        'pending_members': serializer.data
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admit_member_view(request, group_id, user_id):
    """Approve a pending member (admin only)"""
    admin_user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if requester is an admin
    if not group.members.filter(user=admin_user, role='admin').exists():
        return Response({'error': 'Only group admins can approve members'}, status=status.HTTP_403_FORBIDDEN)
    
    # Find the pending membership
    try:
        membership = group.members.get(user_id=user_id, role='pending')
    except GroupMember.DoesNotExist:
        return Response({'error': 'Pending member not found'}, status=status.HTTP_404_NOT_FOUND)
    
    membership.role = 'member'
    membership.save()

    # Notify the user that their request was approved
    Notification.create_notification(
        recipient=membership.user,
        notification_type='group_invite',
        message=f'Your request to join "{group.name}" was approved!',
        actor=admin_user,
        related_object_type='group',
        related_object_id=group.id
    )

    return Response({
        'message': f'{membership.user.username} has been admitted to the group'
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def remove_member_view(request, group_id, user_id):
    """Remove a member from the group (admin only)"""
    admin_user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if requester is an admin
    if not group.members.filter(user=admin_user, role='admin').exists():
        return Response({'error': 'Only group admins can remove members'}, status=status.HTTP_403_FORBIDDEN)
    
    # Can't remove yourself if you are the only admin
    if user_id == admin_user.id:
        admin_count = group.members.filter(role='admin').count()
        if admin_count <= 1:
            return Response({'error': 'Cannot remove the only admin. Promote another admin first.'}, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        membership = group.members.get(user_id=user_id)
    except GroupMember.DoesNotExist:
        return Response({'error': 'Member not found'}, status=status.HTTP_404_NOT_FOUND)
    
    username = membership.user.username
    membership.delete()
    
    return Response({
        'message': f'{username} has been removed from the group'
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def make_admin_view(request, group_id, user_id):
    """Promote a member to admin (admin only)"""
    admin_user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if requester is an admin
    if not group.members.filter(user=admin_user, role='admin').exists():
        return Response({'error': 'Only group admins can promote members'}, status=status.HTTP_403_FORBIDDEN)
    
    try:
        membership = group.members.get(user_id=user_id)
    except GroupMember.DoesNotExist:
        return Response({'error': 'Member not found'}, status=status.HTTP_404_NOT_FOUND)
    
    if membership.role == 'admin':
        return Response({'error': 'User is already an admin'}, status=status.HTTP_400_BAD_REQUEST)
    
    if membership.role == 'pending':
        return Response({'error': 'Cannot promote pending members. Admit them first.'}, status=status.HTTP_400_BAD_REQUEST)
    
    membership.role = 'admin'
    membership.save()
    
    return Response({
        'message': f'{membership.user.username} is now an admin'
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def leave_group_view(request, group_id):
    """Leave a group"""
    user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    try:
        membership = group.members.get(user=user)
    except GroupMember.DoesNotExist:
        return Response({'error': 'Not a member of this group'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if user is the only admin
    if membership.role == 'admin':
        admin_count = group.members.filter(role='admin').count()
        if admin_count <= 1:
            # Check if there are other members to promote
            other_members = group.members.filter(role='member').first()
            if other_members:
                return Response({
                    'error': 'You are the only admin. Promote another member to admin before leaving.'
                }, status=status.HTTP_400_BAD_REQUEST)
            else:
                # No other members, delete the group
                group.delete()
                return Response({
                    'message': 'You left and the group was deleted (no other members)'
                }, status=status.HTTP_200_OK)
    
    membership.delete()
    return Response({
        'message': 'You have left the group'
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def add_members_to_group_view(request, group_id):
    """Directly add members to a group (admin only)"""
    admin_user = request.user
    try:
        group = GroupConversation.objects.get(id=group_id)
    except GroupConversation.DoesNotExist:
        return Response({'error': 'Group not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if requester is an admin
    if not group.members.filter(user=admin_user, role='admin').exists():
        return Response({'error': 'Only group admins can add members'}, status=status.HTTP_403_FORBIDDEN)
    
    user_ids = request.data.get('user_ids', [])
    if not user_ids:
        return Response({'error': 'No users specified'}, status=status.HTTP_400_BAD_REQUEST)
    
    added_users = []
    already_members = []
    not_found = []
    
    for user_id in user_ids:
        try:
            user_to_add = User.objects.get(id=user_id)
        except User.DoesNotExist:
            not_found.append(user_id)
            continue
        
        # Check if already a member
        existing = group.members.filter(user=user_to_add).first()
        if existing:
            already_members.append(user_to_add.username)
            continue
        
        # Add as member directly (no pending status when admin adds directly)
        GroupMember.objects.create(
            group=group,
            user=user_to_add,
            role='member'
        )
        added_users.append(user_to_add.username)

        # Send notification to the added user
        Notification.create_notification(
            recipient=user_to_add,
            notification_type='group_invite',
            message=f'{admin_user.username} added you to the group "{group.name}"',
            actor=admin_user,
            related_object_type='group',
            related_object_id=group.id
        )
    
    return Response({
        'message': f'Added {len(added_users)} member(s) to the group',
        'added': added_users,
        'already_members': already_members,
        'not_found': not_found
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def download_video_with_watermark(request, video_id):
    """Download a video with SkillArea watermark using ffmpeg"""
    from django.http import FileResponse
    
    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=status.HTTP_404_NOT_FOUND)
    
    video_url = video.video_url
    if not video_url:
        return Response({'error': 'No video URL available'}, status=status.HTTP_400_BAD_REQUEST)
    
    # Create temp directory for processing
    temp_dir = tempfile.mkdtemp()
    input_path = os.path.join(temp_dir, f'input_{video_id}.mp4')
    output_path = os.path.join(temp_dir, f'skillarea_{video_id}.mp4')
    
    try:
        # Download the video
        response = http_requests.get(video_url, stream=True, timeout=60)
        response.raise_for_status()
        
        with open(input_path, 'wb') as f:
            for chunk in response.iter_content(chunk_size=8192):
                f.write(chunk)
        
        # Add watermark using ffmpeg
        # Text watermark in bottom-right corner with semi-transparent background
        watermark_text = "SkillArea"
        
        ffmpeg_cmd = [
            'ffmpeg',
            '-i', input_path,
            '-vf', f"drawtext=text='{watermark_text}':fontsize=24:fontcolor=white@0.8:x=w-tw-20:y=h-th-20:shadowcolor=black@0.5:shadowx=2:shadowy=2",
            '-codec:a', 'copy',
            '-y',
            output_path
        ]
        
        result = subprocess.run(
            ffmpeg_cmd,
            capture_output=True,
            text=True,
            timeout=120
        )
        
        if result.returncode != 0:
            print(f"ffmpeg error: {result.stderr}")
            return Response(
                {'error': 'Failed to process video', 'details': result.stderr},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
        
        # Return the watermarked video
        response = FileResponse(
            open(output_path, 'rb'),
            content_type='video/mp4',
            as_attachment=True,
            filename=f'skillarea_{video_id}.mp4'
        )
        
        # Clean up temp files after response is sent
        # Note: FileResponse handles closing the file
        # clean up input file now, output file stays until response completes
        if os.path.exists(input_path):
            os.remove(input_path)
        
        return response
        
    except http_requests.RequestException as e:
        return Response(
            {'error': 'Failed to download video', 'details': str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )
    except subprocess.TimeoutExpired:
        return Response(
            {'error': 'Video processing timed out'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )
    except Exception as e:
        return Response(
            {'error': 'An error occurred', 'details': str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )
    finally:
        # Clean up temp directory on error
        import shutil
        if os.path.exists(temp_dir) and not os.path.exists(output_path):
            shutil.rmtree(temp_dir, ignore_errors=True)


# Favorite Video views
@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def toggle_favorite_view(request):
    """Add or remove a post (video OR photo) from the current user's favorites.

    POST body accepts EXACTLY ONE of:
      { "video_id": <id> }
      { "photo_post_id": <id> }

    Returns { favorited: bool, message: str } so the caller can flip its icon.
    """
    from .models import FavoritePhotoPost, PhotoPost
    video_id = request.data.get('video_id')
    photo_post_id = request.data.get('photo_post_id')

    if not video_id and not photo_post_id:
        return Response({'error': 'video_id or photo_post_id is required'}, status=status.HTTP_400_BAD_REQUEST)
    if video_id and photo_post_id:
        return Response({'error': 'Provide either video_id or photo_post_id, not both.'}, status=status.HTTP_400_BAD_REQUEST)

    if video_id:
        try:
            video = Video.objects.get(id=video_id)
        except Video.DoesNotExist:
            return Response({'error': 'Video not found'}, status=status.HTTP_404_NOT_FOUND)
        existing = FavoriteVideo.objects.filter(user=request.user, video=video).first()
        if existing:
            existing.delete()
            return Response({'favorited': False, 'message': 'Removed from favorites'}, status=status.HTTP_200_OK)
        fav = FavoriteVideo.objects.create(user=request.user, video=video)
        return Response({'favorited': True, 'message': 'Added to favorites', 'favorite_id': fav.id}, status=status.HTTP_201_CREATED)

    # Photo post path
    try:
        photo_post = PhotoPost.objects.get(id=photo_post_id)
    except PhotoPost.DoesNotExist:
        return Response({'error': 'Photo post not found'}, status=status.HTTP_404_NOT_FOUND)
    existing = FavoritePhotoPost.objects.filter(user=request.user, photo_post=photo_post).first()
    if existing:
        existing.delete()
        return Response({'favorited': False, 'message': 'Removed from favorites'}, status=status.HTTP_200_OK)
    fav = FavoritePhotoPost.objects.create(user=request.user, photo_post=photo_post)
    return Response({'favorited': True, 'message': 'Added to favorites', 'favorite_id': fav.id}, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_favorites_view(request):
    """Get all favorited videos for the current user"""
    favorites = FavoriteVideo.objects.filter(user=request.user).select_related('video', 'video__user')
    serializer = FavoriteVideoSerializer(favorites, many=True, context={'request': request})
    return Response({
        'favorites': serializer.data,
        'count': favorites.count()
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_favorite_view(request, video_id):
    """Check if a post is favorited by the current user.

    Default: treats the URL id as a video. Pass `?type=photo` to check a
    PhotoPost id instead — same URL keeps the client side simple.
    """
    from .models import FavoritePhotoPost
    post_type = (request.query_params.get('type') or 'video').lower()
    if post_type == 'photo':
        is_favorited = FavoritePhotoPost.objects.filter(user=request.user, photo_post_id=video_id).exists()
    else:
        is_favorited = FavoriteVideo.objects.filter(user=request.user, video_id=video_id).exists()
    return Response({'is_favorited': is_favorited}, status=status.HTTP_200_OK)


# Talent Favorites Views
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def toggle_talent_favorite_view(request):
    """Add or remove a talent/profile from favorites"""
    talent_id = request.data.get('talent_id')

    if not talent_id:
        return Response({'error': 'talent_id is required'}, status=status.HTTP_400_BAD_REQUEST)

    if int(talent_id) == request.user.id:
        return Response({'error': 'Cannot favorite yourself'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        talent = User.objects.get(id=talent_id)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=status.HTTP_404_NOT_FOUND)

    existing = FavoriteTalent.objects.filter(user=request.user, talent=talent).first()

    if existing:
        existing.delete()
        return Response({
            'favorited': False,
            'message': 'Removed from favorites'
        }, status=status.HTTP_200_OK)
    else:
        favorite = FavoriteTalent.objects.create(user=request.user, talent=talent)
        return Response({
            'favorited': True,
            'message': 'Added to favorites',
            'favorite_id': favorite.id
        }, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_favorite_talents_view(request):
    """Get all favorited talents for the current user"""
    favorites = FavoriteTalent.objects.filter(user=request.user).select_related('talent')
    serializer = FavoriteTalentSerializer(favorites, many=True, context={'request': request})
    return Response({
        'favorites': serializer.data,
        'count': favorites.count()
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_talent_favorite_view(request, talent_id):
    """Check if a talent is favorited by the current user"""
    is_favorited = FavoriteTalent.objects.filter(user=request.user, talent_id=talent_id).exists()
    return Response({
        'is_favorited': is_favorited
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([AllowAny])
def _debug_pending_otp_view(request, email):
    """DEV-ONLY: return the current pending OTP for an email so e2e tests can read it.

    Refuses to run unless settings.DEBUG is True — safe to leave in the tree.
    """
    if not settings.DEBUG:
        return Response({'error': 'Not available.'}, status=status.HTTP_404_NOT_FOUND)
    user = User.objects.filter(email__iexact=email, account_type='user').first()
    if not user:
        return Response({'error': 'Not found.'}, status=status.HTTP_404_NOT_FOUND)
    return Response({
        'email': user.email,
        'is_email_verified': user.is_email_verified,
        'email_verification_code': user.email_verification_code,
        'password_reset_code': user.password_reset_code,
    })


def _build_email_verify_link(request, token):
    """Return an absolute URL to the backend link-verify endpoint.

    Using an absolute URL derived from the incoming request means the same
    build works in dev (localhost:8000) and in prod without extra config.
    """
    from django.urls import reverse
    path = reverse('verify_email_link')
    return request.build_absolute_uri(f"{path}?token={token}")


def _render_branded_email_html(*, title, greeting, body_paragraphs, cta_url=None, cta_text=None, code=None):
    """Build a branded, inline-styled HTML email body.

    Uses table layout + inline CSS because Gmail, Outlook, and most other
    clients strip <style> blocks and reject flexbox/grid. Mobile-friendly
    via a max-width wrapper; no external assets so it renders offline too.
    """
    parts = [f'<p style="margin:0 0 14px;font-size:15px;color:#333;line-height:1.55;">{p}</p>' for p in body_paragraphs]
    body_block = "\n".join(parts)

    code_block = ''
    if code:
        code_block = (
            '<div style="margin:24px 0;padding:18px 20px;background:#f4f6fb;'
            'border:1px solid #e2e6ef;border-radius:10px;text-align:center;">'
            '<div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#8892a6;margin-bottom:6px;">Your code</div>'
            f'<div style="font-size:30px;font-weight:700;letter-spacing:0.18em;color:#1a1a1a;font-family:Menlo,Consolas,monospace;">{code}</div>'
            '</div>'
        )

    cta_block = ''
    if cta_url and cta_text:
        cta_block = (
            '<div style="margin:26px 0 8px;">'
            f'<a href="{cta_url}" style="display:inline-block;padding:13px 30px;background:#007bff;'
            'color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:15px;'
            f'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;">{cta_text}</a>'
            '</div>'
            '<p style="margin:14px 0 0;font-size:12px;color:#8892a6;word-break:break-all;">'
            f'Or paste this link into your browser:<br><span style="color:#556377;">{cta_url}</span></p>'
        )

    return f'''<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f0f2f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f0f2f5;">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 14px rgba(0,0,0,0.06);">
        <tr><td style="background:linear-gradient(135deg,#0d6efd,#4c81f5);padding:22px 32px;">
          <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:0.02em;">Portf4olio</h1>
        </td></tr>
        <tr><td style="padding:32px;">
          <p style="margin:0 0 6px;font-size:14px;color:#8892a6;">{greeting}</p>
          <h2 style="margin:0 0 18px;font-size:22px;color:#1a1a1a;font-weight:600;line-height:1.3;">{title}</h2>
          {body_block}
          {code_block}
          {cta_block}
          <p style="margin:28px 0 0;padding-top:20px;border-top:1px solid #eef0f4;font-size:12px;color:#8892a6;line-height:1.5;">
            If you did not request this email, you can safely ignore it. Your account remains secure.
          </p>
        </td></tr>
        <tr><td style="background:#fafbfd;padding:18px 32px;border-top:1px solid #eef0f4;">
          <p style="margin:0;font-size:12px;color:#8892a6;text-align:center;line-height:1.5;">
            &copy; Portf4olio &middot; This is an automated message, please do not reply.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>'''


def _send_branded_email(*, recipient_email, subject, title, greeting, body_paragraphs, cta_url=None, cta_text=None, code=None, plain_body):
    """Send a multipart email — plain text for clients that reject HTML, HTML for the rest."""
    from django.core.mail import EmailMultiAlternatives
    html_body = _render_branded_email_html(
        title=title, greeting=greeting, body_paragraphs=body_paragraphs,
        cta_url=cta_url, cta_text=cta_text, code=code,
    )
    msg = EmailMultiAlternatives(
        subject=subject,
        body=plain_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[recipient_email],
    )
    msg.attach_alternative(html_body, 'text/html')
    msg.send(fail_silently=False)


def _send_verification_email(user, verify_url):
    """Send an email containing the verification link."""
    plain = (
        f"Hi {user.username},\n\n"
        f"Click the link below to verify your email and activate your account:\n"
        f"{verify_url}\n\n"
        f"This link expires in 24 hours.\n\n"
        f"If you did not sign up, you can ignore this email."
    )
    _send_branded_email(
        recipient_email=user.email,
        subject='Verify your email',
        title='Verify your email address',
        greeting=f'Hi {user.username},',
        body_paragraphs=[
            'Welcome to Portf4olio! Please confirm your email address to activate your account.',
            'This link expires in 24 hours.',
        ],
        cta_url=verify_url,
        cta_text='Verify email',
        plain_body=plain,
    )


def _send_message_notification_email(recipient, sender_username, preview, *, is_group=False, group_name=None):
    """Notify a user by email that they received a new message.

    Safe to call from message-send paths — never raises. Silently no-ops if
    the recipient has no email, has disabled email notifications, or is the
    sender themselves.
    """
    if not recipient or not recipient.email:
        return
    if not getattr(recipient, 'email_notifications_enabled', True):
        return
    if is_group:
        subject = f"New message in {group_name}"
        title = f'New message in {group_name}'
        opener = f'You have a new message in {group_name} from @{sender_username}.'
    else:
        subject = f"New message from {sender_username}"
        title = f'New message from @{sender_username}'
        opener = f'You just received a new message from @{sender_username}.'

    snippet = (preview or '').strip()
    if len(snippet) > 200:
        snippet = snippet[:200] + '...'

    paragraphs = [opener]
    if snippet:
        # Show snippet as a quote — extra styling injected via a stub paragraph
        # so we don't need another template branch.
        paragraphs.append(
            f'<span style="display:block;padding:12px 14px;background:#f4f6fb;border-left:3px solid #0d6efd;'
            f'border-radius:6px;color:#556377;font-style:italic;">{snippet}</span>'
        )
    paragraphs.append('Open the app to reply.')

    frontend_url = getattr(settings, 'FRONTEND_URL', '') or ''
    cta = frontend_url.rstrip('/') if frontend_url else None

    plain_lines = [f"Hi {recipient.username},", "", opener, ""]
    if snippet:
        plain_lines += [f'"{snippet}"', ""]
    plain_lines.append("Open the app to reply.")

    try:
        _send_branded_email(
            recipient_email=recipient.email,
            subject=subject,
            title=title,
            greeting=f'Hi {recipient.username},',
            body_paragraphs=paragraphs,
            cta_url=cta,
            cta_text='Open Portf4olio' if cta else None,
            plain_body="\n".join(plain_lines),
        )
    except Exception:  # noqa: BLE001 — never block a message send on email issues
        logger.exception('Failed to send message notification email to %s', recipient.email)


def _send_message_reminder_email(recipient, sender_username, *, is_group=False, group_name=None):
    """Send a 'you haven't replied yet' reminder email. Silent on any error."""
    if not recipient or not recipient.email:
        return
    if not getattr(recipient, 'email_notifications_enabled', True):
        return

    if is_group:
        subject = f"Unread messages in {group_name}"
        title = f'Unread messages in {group_name}'
        opener = f'You still have unread messages in {group_name} from @{sender_username}.'
    else:
        subject = f"Waiting for your reply — @{sender_username}"
        title = f'@{sender_username} is waiting for your reply'
        opener = f'You received a message from @{sender_username} over an hour ago and haven\'t replied yet.'

    frontend_url = getattr(settings, 'FRONTEND_URL', '') or ''
    cta = frontend_url.rstrip('/') if frontend_url else None

    paragraphs = [opener, 'Open the app to catch up.']
    plain_body = f"Hi {recipient.username},\n\n{opener}\n\nOpen the app to catch up."

    try:
        _send_branded_email(
            recipient_email=recipient.email,
            subject=subject,
            title=title,
            greeting=f'Hi {recipient.username},',
            body_paragraphs=paragraphs,
            cta_url=cta,
            cta_text='Open Portf4olio' if cta else None,
            plain_body=plain_body,
        )
    except Exception:  # noqa: BLE001
        logger.exception('Failed to send message reminder email to %s', recipient.email)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_user_view(request):
    """Register a new regular user account and send an email verification OTP.

    The user is NOT logged in on signup; they must verify their email first.
    """
    serializer = UserRegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        token = user.generate_email_verification_token()
        try:
            _send_verification_email(user, _build_email_verify_link(request, token))
        except Exception as e:
            # If email dispatch fails, still return success so the user can request a resend.
            # Log the error so it's visible in the server console.
            print(f"[register_user_view] email send failed for {user.email}: {e}")
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Registration successful. Please check your email for a verification link.',
            'verification_required': True,
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def verify_email_view(request):
    """Verify an account by submitting the 6-digit OTP.

    POST body: { "email": "...", "code": "123456" }
    """
    email = (request.data.get('email') or '').strip()
    code = (request.data.get('code') or '').strip()
    if not email or not code:
        return Response({'error': 'email and code are required.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        user = User.objects.get(email__iexact=email, account_type='user')
    except User.DoesNotExist:
        return Response({'error': 'No pending verification for that email.'}, status=status.HTTP_404_NOT_FOUND)
    except User.MultipleObjectsReturned:
        return Response({'error': 'Ambiguous account. Contact support.'}, status=status.HTTP_400_BAD_REQUEST)

    ok, reason = user.verify_email_code(code)
    if ok:
        # Log the user in on successful verification for a smoother UX.
        login(request, user)
        return Response({
            'message': 'Email verified successfully.',
            'user': UserSerializer(user).data,
        }, status=status.HTTP_200_OK)

    error_messages = {
        'no_code_pending': 'No verification code is pending. Request a new one.',
        'expired': 'This code has expired. Request a new one.',
        'too_many_attempts': 'Too many failed attempts. Request a new code.',
        'invalid_code': 'The code is incorrect.',
    }
    return Response(
        {'error': error_messages.get(reason, 'Verification failed.'), 'reason': reason},
        status=status.HTTP_400_BAD_REQUEST,
    )


# Bio rich-text: Bold/Italic/Underline, line breaks, paragraphs and lists.
# Bleach is applied on save so what's stored is already safe; DOMPurify is a
# second belt on the client, not a substitute. <div> is allowed because
# contentEditable in most browsers wraps Enter presses in <div> even when
# lists aren't active — sanitizing it out would destroy line breaks on save.
BIO_ALLOWED_TAGS = ['b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'ul', 'ol', 'li']
BIO_MAX_LENGTH = 2000  # counted on the raw HTML string, before rendering.


def _sanitize_bio_html(raw: str) -> str:
    import bleach
    return bleach.clean(raw or '', tags=BIO_ALLOWED_TAGS, attributes={}, strip=True, strip_comments=True)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def google_signin_view(request):
    """Sign in / sign up with a Google Identity Services ID token.

    POST body: { "credential": "<ID_TOKEN>" }

    Flow:
      1. Verify the ID token against Google's public keys, checking `aud` matches
         our GOOGLE_OAUTH_CLIENT_ID.
      2. Extract the caller's verified email + name from the payload.
      3. If a `user`-type account with that email exists, log them in.
         (Email is our identity anchor — matches the "log into existing account"
         choice the product owner made.)
      4. Otherwise create a new `user` account with is_email_verified=True (Google
         already verified the address), assign an unusable password so it can't
         be logged into via /login/ unless the user later sets one via password
         reset, log the new user in.

    DEBUG bypass: when settings.DEBUG is True and the body contains
    `debug_email` / `debug_name`, we skip Google's verifier and trust the
    payload directly. This is how the Playwright suite exercises the flow
    without minting real Google tokens.
    """
    if not settings.GOOGLE_OAUTH_CLIENT_ID:
        return Response(
            {'error': 'Google sign-in is not configured on this server.'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    email = None
    name = None
    google_sub = None

    debug_email = request.data.get('debug_email')
    if settings.DEBUG and debug_email:
        email = debug_email
        name = request.data.get('debug_name') or ''
        google_sub = f'debug-{debug_email}'
    else:
        credential = request.data.get('credential') or ''
        if not credential:
            return Response({'error': 'credential is required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            from google.oauth2 import id_token
            from google.auth.transport import requests as google_requests
            from google.auth.exceptions import TransportError, GoogleAuthError
            payload = id_token.verify_oauth2_token(
                credential,
                google_requests.Request(),
                settings.GOOGLE_OAUTH_CLIENT_ID,
            )
        except ValueError as e:
            return Response({'error': f'Invalid Google credential: {e}'}, status=status.HTTP_400_BAD_REQUEST)
        except TransportError as e:
            # Can't reach Google's cert endpoint (network/SSL issue). Give the
            # client a useful JSON error instead of a Django 500 HTML page.
            logger.exception('Google cert fetch failed')
            return Response(
                {'error': 'Could not reach Google to verify your sign-in. Please try again.'},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        except GoogleAuthError as e:
            logger.exception('Google auth error')
            return Response({'error': f'Google authentication failed: {e}'}, status=status.HTTP_400_BAD_REQUEST)

        if not payload.get('email_verified'):
            return Response(
                {'error': 'Google account email is not verified.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        email = (payload.get('email') or '').lower()
        name = payload.get('name') or ''
        google_sub = payload.get('sub')

    if not email:
        return Response({'error': 'Google payload missing email.'}, status=status.HTTP_400_BAD_REQUEST)

    # Match by email against every non-admin account, not only `user`-type ones:
    # an account keeps its email when it upgrades to talent/agency, so matching
    # basic accounts only would sign the owner into a new duplicate account.
    # When one email owns several accounts, prefer a paid one, then the most
    # recently used.
    existing = (
        User.objects.filter(email__iexact=email)
        .exclude(account_type__in=('admin', 'superadmin'))
        .annotate(is_basic=Case(When(account_type='user', then=1), default=0, output_field=IntegerField()))
        .order_by('is_basic', F('last_login').desc(nulls_last=True), '-date_joined')
        .first()
    )
    created = False
    if existing:
        if not existing.is_active:
            return Response({'error': 'User account is disabled.'}, status=status.HTTP_403_FORBIDDEN)
        user = existing
        # Keep is_email_verified in sync — Google's verification counts.
        if not user.is_email_verified:
            user.is_email_verified = True
            user.save(update_fields=['is_email_verified'])
    else:
        # Derive a unique username. Prefer the local part of the email; fall back
        # to appending the Google `sub` if that's taken (or empty).
        base = (email.split('@')[0] or 'user').lower()
        candidate = base
        suffix = 0
        while User.objects.filter(username__iexact=candidate).exists():
            suffix += 1
            candidate = f'{base}{suffix}'
        user = User(
            username=candidate,
            email=email,
            account_type='user',
            is_email_verified=True,
        )
        # Unusable password — matches Django's convention for external-only auth.
        user.set_unusable_password()
        user.save()
        created = True

    login(request, user)
    return Response({
        'user': UserSerializer(user).data,
        'created': created,
        'message': 'Signed in with Google.',
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def delete_account_view(request):
    """Hard-delete the currently logged-in user's account.

    POST body: { "username": "...", "password": "..." }

    Both fields are checked to prevent accidental / stolen-cookie deletion:
      - username must match the caller's username (typo guard)
      - password must match the current session's password (auth guard)

    Order matters:
      1. If the user is an agency, detach their agency_talents so they survive
         as standalone talent accounts (avoids the FK CASCADE wiping them).
      2. Cancel Stripe subscription (best-effort — a failure here shouldn't
         block the delete, since the user has already asked to leave).
      3. Log out the session, then delete the user row. CASCADE handles the
         user's own posts, notifications, folders, etc.
    """
    user = request.user
    submitted_username = (request.data.get('username') or '').strip()
    submitted_password = request.data.get('password') or ''

    if not submitted_username or not submitted_password:
        return Response({'error': 'Username and password are required.'}, status=status.HTTP_400_BAD_REQUEST)
    if submitted_username != user.username:
        return Response({'error': 'Username does not match your account.'}, status=status.HTTP_400_BAD_REQUEST)
    if not user.check_password(submitted_password):
        return Response({'error': 'Password is incorrect.'}, status=status.HTTP_400_BAD_REQUEST)

    # 1. Detach agency talents so they aren't cascade-deleted alongside their agency.
    detached_talents = 0
    if user.account_type == 'agency':
        detached = User.objects.filter(account_type='agency_talent', agency=user)
        detached_talents = detached.count()
        detached.update(agency=None, account_type='talent')

    # 2. Cancel Stripe subscription if attached — best-effort.
    if user.stripe_subscription_id:
        try:
            import stripe as _stripe
            _stripe.api_key = settings.STRIPE_SECRET_KEY
            _stripe.Subscription.delete(user.stripe_subscription_id)
        except Exception as e:
            # Log but don't block deletion — user has requested to leave.
            print(f"[delete_account_view] Stripe cancel failed for user {user.id}: {e}")

    # 3. Log out then delete.
    username_snapshot = user.username
    logout(request)
    user.delete()

    return Response({
        'message': f'Account "{username_snapshot}" has been deleted.',
        'detached_talents': detached_talents,
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_bio_view(request):
    """Update the caller's bio. Accepts a small subset of HTML (b/i/u/br)."""
    raw = request.data.get('bio', '')
    if not isinstance(raw, str):
        return Response({'error': 'bio must be a string.'}, status=status.HTTP_400_BAD_REQUEST)
    if len(raw) > BIO_MAX_LENGTH:
        return Response(
            {'error': f'Bio too long (max {BIO_MAX_LENGTH} characters).', 'max_length': BIO_MAX_LENGTH, 'length': len(raw)},
            status=status.HTTP_400_BAD_REQUEST,
        )
    sanitized = _sanitize_bio_html(raw)
    request.user.bio = sanitized
    request.user.save(update_fields=['bio'])
    return Response({'bio': sanitized, 'user': UserSerializer(request.user).data}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_profile_view(request):
    """Edit the caller's display name and/or email.

    Accepts a partial payload: any subset of {'name', 'email'} may be omitted
    to leave that field untouched. Email changes respect the per-(email,
    account_type) unique constraint so a second user can't collide with an
    account of the same type. On email change we also flip
    is_email_verified back to False — the user will need to re-verify the
    new address on their next verification-gated action.
    """
    from django.core.exceptions import ValidationError
    from django.core.validators import validate_email
    import re

    user = request.user
    update_fields = []

    if 'username' in request.data:
        raw_username = request.data.get('username') or ''
        if not isinstance(raw_username, str):
            return Response({'error': 'username must be a string.'}, status=status.HTTP_400_BAD_REQUEST)
        new_username = raw_username.strip()
        # Same shape rules signup uses: 3-30 chars, alphanumerics plus . _ -
        if not re.fullmatch(r'[A-Za-z0-9._-]{3,30}', new_username):
            return Response(
                {'error': 'Username must be 3–30 characters and use only letters, numbers, dots, underscores, or hyphens.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if new_username.lower() != (user.username or '').lower():
            # Uniqueness is case-insensitive here to prevent lookalike squatting
            # even though the DB constraint on `username` is case-sensitive.
            conflict = User.objects.filter(username__iexact=new_username).exclude(pk=user.pk).exists()
            if conflict:
                return Response(
                    {'error': 'This username is already taken.'},
                    status=status.HTTP_409_CONFLICT,
                )
            user.username = new_username
            update_fields.append('username')

    if 'name' in request.data:
        name = request.data.get('name') or ''
        if not isinstance(name, str):
            return Response({'error': 'name must be a string.'}, status=status.HTTP_400_BAD_REQUEST)
        name = name.strip()
        if len(name) > 150:
            return Response(
                {'error': 'Name too long (max 150 characters).'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if user.first_name != name:
            user.first_name = name
            update_fields.append('first_name')

    if 'email' in request.data:
        raw_email = request.data.get('email') or ''
        if not isinstance(raw_email, str):
            return Response({'error': 'email must be a string.'}, status=status.HTTP_400_BAD_REQUEST)
        new_email = raw_email.strip()
        if not new_email:
            return Response({'error': 'Email cannot be empty.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_email(new_email)
        except ValidationError:
            return Response({'error': 'Invalid email address.'}, status=status.HTTP_400_BAD_REQUEST)
        if new_email.lower() != (user.email or '').lower():
            # A different account with same email + same account_type would
            # trip the per-type unique constraint — reject cleanly.
            conflict = User.objects.filter(
                email__iexact=new_email, account_type=user.account_type,
            ).exclude(pk=user.pk).exists()
            if conflict:
                return Response(
                    {'error': 'This email is already used by another account of the same type.'},
                    status=status.HTTP_409_CONFLICT,
                )
            user.email = new_email
            user.is_email_verified = False
            update_fields.extend(['email', 'is_email_verified'])

    if update_fields:
        user.save(update_fields=update_fields)

    return Response({'user': UserSerializer(user).data}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def change_password_view(request):
    """Change password for the currently logged-in user.

    POST body: { "current_password": "...", "new_password": "...", "new_password_confirm": "..." }
    """
    current_password = request.data.get('current_password') or ''
    new_password = request.data.get('new_password') or ''
    new_password_confirm = request.data.get('new_password_confirm') or ''

    if not current_password or not new_password or not new_password_confirm:
        return Response({'error': 'All fields are required.'}, status=status.HTTP_400_BAD_REQUEST)
    if new_password != new_password_confirm:
        return Response({'error': 'New passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)
    if len(new_password) < 8:
        return Response({'error': 'Password must be at least 8 characters.'}, status=status.HTTP_400_BAD_REQUEST)
    if not request.user.check_password(current_password):
        return Response({'error': 'Current password is incorrect.'}, status=status.HTTP_400_BAD_REQUEST)
    if current_password == new_password:
        return Response({'error': 'New password must differ from current password.'}, status=status.HTTP_400_BAD_REQUEST)

    request.user.set_password(new_password)
    request.user.save(update_fields=['password'])
    # Re-log the user in so the session hash update doesn't invalidate the cookie.
    from django.contrib.auth import update_session_auth_hash
    update_session_auth_hash(request, request.user)
    return Response({'message': 'Password changed successfully.'}, status=status.HTTP_200_OK)


RESET_CODE_ERRORS = {
    'no_code_pending': 'No reset code is pending. Request a new one.',
    'expired': 'This code has expired. Request a new one.',
    'too_many_attempts': 'Too many failed attempts. Request a new code.',
    'invalid_code': 'The code is incorrect.',
}


def _mask_email(email):
    name, _, domain = email.partition('@')
    return f'{name[:1]}{"*" * max(len(name) - 1, 1)}@{domain}'


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def my_password_reset_request_view(request):
    """Email a password-reset code to the signed-in user (no current password needed)."""
    user = request.user
    can_resend, seconds_left = user.can_resend_password_reset()
    if not can_resend:
        return Response(
            {'error': f'Please wait {seconds_left} seconds before requesting another code.', 'retry_after': seconds_left},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )
    code = user.generate_password_reset_code()
    try:
        _send_password_reset_email(user, code)
    except Exception:  # noqa: BLE001
        logger.exception('Password reset email failed for user_id=%s', user.id)
        return Response({'error': 'Failed to send email. Try again shortly.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    return Response({'message': 'Code sent.', 'email': _mask_email(user.email)}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def my_password_reset_confirm_view(request):
    """Set a new password for the signed-in user with the emailed code.

    POST body: { "code": "123456", "new_password": "...", "new_password_confirm": "..." }
    """
    code = (request.data.get('code') or '').strip()
    new_password = request.data.get('new_password') or ''
    new_password_confirm = request.data.get('new_password_confirm') or ''
    if not code or not new_password or not new_password_confirm:
        return Response({'error': 'Code, new password and confirmation are required.'}, status=status.HTTP_400_BAD_REQUEST)
    if new_password != new_password_confirm:
        return Response({'error': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)
    if len(new_password) < 8:
        return Response({'error': 'Password must be at least 8 characters.'}, status=status.HTTP_400_BAD_REQUEST)

    user = request.user
    ok, reason = user.verify_password_reset_code(code)
    if not ok:
        return Response({'error': RESET_CODE_ERRORS.get(reason, 'Reset failed.'), 'reason': reason},
                        status=status.HTTP_400_BAD_REQUEST)
    user.set_password(new_password)
    user.save(update_fields=['password'])
    user.consume_password_reset()
    from django.contrib.auth import update_session_auth_hash
    update_session_auth_hash(request, user)  # stay signed in
    return Response({'message': 'Password reset successfully.'}, status=status.HTTP_200_OK)


def _send_password_reset_email(user, code):
    plain = (
        f"Hi {user.username},\n\n"
        f"Your password reset code is: {code}\n\n"
        f"This code expires in 10 minutes.\n\n"
        f"If you did not request a password reset, you can ignore this email."
    )
    _send_branded_email(
        recipient_email=user.email,
        subject='Your password reset code',
        title='Reset your password',
        greeting=f'Hi {user.username},',
        body_paragraphs=[
            'We received a request to reset the password for your account.',
            'Enter the code below in the password reset form. It expires in 10 minutes.',
        ],
        code=code,
        plain_body=plain,
    )


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def password_reset_request_view(request):
    """Send a password-reset OTP to the account with the given email.

    Always returns 200 with a generic message so account existence is not leaked.
    POST body: { "email": "..." }
    """
    email = (request.data.get('email') or '').strip()
    if not email:
        return Response({'error': 'email is required.'}, status=status.HTTP_400_BAD_REQUEST)

    generic = {'message': 'If an account exists for that email, a reset code has been sent.'}
    user = User.objects.filter(email__iexact=email, account_type='user').first()
    if not user:
        return Response(generic, status=status.HTTP_200_OK)

    can_resend, seconds_left = user.can_resend_password_reset()
    if not can_resend:
        return Response(
            {'error': f'Please wait {seconds_left} seconds before requesting another code.', 'retry_after': seconds_left},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    code = user.generate_password_reset_code()
    try:
        _send_password_reset_email(user, code)
    except Exception as e:
        print(f"[password_reset_request_view] email send failed for {user.email}: {e}")
        return Response({'error': 'Failed to send email. Try again shortly.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    return Response(generic, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def password_reset_confirm_view(request):
    """Verify OTP and set a new password.

    POST body: { "email": "...", "code": "123456", "new_password": "...", "new_password_confirm": "..." }
    """
    email = (request.data.get('email') or '').strip()
    code = (request.data.get('code') or '').strip()
    new_password = request.data.get('new_password') or ''
    new_password_confirm = request.data.get('new_password_confirm') or ''

    if not email or not code or not new_password or not new_password_confirm:
        return Response(
            {'error': 'email, code, new_password and new_password_confirm are required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if new_password != new_password_confirm:
        return Response({'error': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)
    if len(new_password) < 8:
        return Response({'error': 'Password must be at least 8 characters.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        user = User.objects.get(email__iexact=email, account_type='user')
    except User.DoesNotExist:
        return Response({'error': 'Invalid code.'}, status=status.HTTP_400_BAD_REQUEST)
    except User.MultipleObjectsReturned:
        return Response({'error': 'Ambiguous account. Contact support.'}, status=status.HTTP_400_BAD_REQUEST)

    ok, reason = user.verify_password_reset_code(code)
    if not ok:
        error_messages = {
            'no_code_pending': 'No reset code is pending. Request a new one.',
            'expired': 'This code has expired. Request a new one.',
            'too_many_attempts': 'Too many failed attempts. Request a new code.',
            'invalid_code': 'The code is incorrect.',
        }
        return Response(
            {'error': error_messages.get(reason, 'Reset failed.'), 'reason': reason},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user.set_password(new_password)
    user.save(update_fields=['password'])
    user.consume_password_reset()
    return Response({'message': 'Password has been reset. You can now log in.'}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def resend_verification_code_view(request):
    """Send a fresh verification OTP to an unverified account.

    POST body: { "email": "..." }
    Rate-limited to one send per 60 seconds per user.
    """
    email = (request.data.get('email') or '').strip()
    if not email:
        return Response({'error': 'email is required.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        user = User.objects.get(email__iexact=email, account_type='user')
    except User.DoesNotExist:
        # Do not leak account existence.
        return Response({'message': 'If an unverified account exists, a code has been sent.'}, status=status.HTTP_200_OK)
    except User.MultipleObjectsReturned:
        return Response({'error': 'Ambiguous account. Contact support.'}, status=status.HTTP_400_BAD_REQUEST)

    if user.is_email_verified:
        return Response({'message': 'Account is already verified. Please log in.'}, status=status.HTTP_200_OK)

    can_resend, seconds_left = user.can_resend_verification()
    if not can_resend:
        return Response(
            {'error': f'Please wait {seconds_left} seconds before requesting another code.', 'retry_after': seconds_left},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    token = user.generate_email_verification_token()
    try:
        _send_verification_email(user, _build_email_verify_link(request, token))
    except Exception as e:
        print(f"[resend_verification_code_view] email send failed for {user.email}: {e}")
        return Response({'error': 'Failed to send email. Try again shortly.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    return Response({'message': 'Verification link sent.'}, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([AllowAny])
def verify_email_link_view(request):
    """Verify email via a magic link, then auto-login and redirect to the frontend.

    Success: 302 → FRONTEND_URL/?verified=1
    Failure: 302 → FRONTEND_URL/?verify_error=<reason>
    """
    from django.http import HttpResponseRedirect

    frontend = settings.FRONTEND_URL.rstrip('/')
    token = (request.query_params.get('token') or '').strip()
    if not token:
        return HttpResponseRedirect(f"{frontend}/?verify_error=missing_token")

    try:
        user = User.objects.get(email_verification_token=token)
    except User.DoesNotExist:
        return HttpResponseRedirect(f"{frontend}/?verify_error=invalid_token")

    ok, reason = user.verify_email_token(token)
    if not ok:
        return HttpResponseRedirect(f"{frontend}/?verify_error={reason}")

    # Auto-login. django.contrib.auth.login requires the backend to be set;
    # the model's default backend is fine for our custom User with password.
    from django.contrib.auth import login as auth_login
    user.backend = 'django.contrib.auth.backends.ModelBackend'
    auth_login(request, user)
    return HttpResponseRedirect(f"{frontend}/?verified=1")


def _check_admin_signup_token(request):
    """Constant-time check of the shared admin signup token.

    Returns None if the token matches, or a Response to short-circuit with.
    Reads the expected token from the ADMIN_SIGNUP_TOKEN env var. If that env
    var is unset or empty, admin signup is disabled entirely.
    """
    expected = config('ADMIN_SIGNUP_TOKEN', default='') or os.environ.get('ADMIN_SIGNUP_TOKEN', '')
    if not expected:
        return Response(
            {'error': 'Admin signup is disabled on this server.'},
            status=status.HTTP_403_FORBIDDEN,
        )
    provided = (
        request.headers.get('X-Admin-Signup-Token')
        or request.data.get('signup_token')
        or ''
    )
    if not hmac.compare_digest(str(provided), str(expected)):
        return Response({'error': 'Invalid signup token.'}, status=status.HTTP_403_FORBIDDEN)
    return None


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_admin_view(request):
    """Bootstrap a new admin account (backend-only URL, token-gated).

    Fails if an admin already exists (single-admin DB constraint) or if the
    ADMIN_SIGNUP_TOKEN header/body value does not match the server env var.
    Sends an email verification OTP; admin must verify before logging in.
    """
    gate = _check_admin_signup_token(request)
    if gate is not None:
        return gate

    serializer = AdminRegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        token = user.generate_email_verification_token()
        try:
            _send_verification_email(user, _build_email_verify_link(request, token))
        except Exception as e:
            print(f"[register_admin_view] email send failed for {user.email}: {e}")
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Admin registered. Please check your email for a verification link.',
            'verification_required': True,
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def admin_verify_email_view(request):
    """Verify an admin account's email via OTP.

    POST body: { "email": "...", "code": "123456" }
    """
    email = (request.data.get('email') or '').strip()
    code = (request.data.get('code') or '').strip()
    if not email or not code:
        return Response({'error': 'email and code are required.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        user = User.objects.get(email__iexact=email, account_type='admin')
    except User.DoesNotExist:
        return Response({'error': 'No pending verification for that email.'}, status=status.HTTP_404_NOT_FOUND)

    ok, reason = user.verify_email_code(code)
    if ok:
        login(request, user)
        return Response({
            'message': 'Email verified successfully.',
            'user': UserSerializer(user).data,
        }, status=status.HTTP_200_OK)

    error_messages = {
        'no_code_pending': 'No verification code is pending. Request a new one.',
        'expired': 'This code has expired. Request a new one.',
        'too_many_attempts': 'Too many failed attempts. Request a new code.',
        'invalid_code': 'The code is incorrect.',
    }
    return Response(
        {'error': error_messages.get(reason, 'Verification failed.'), 'reason': reason},
        status=status.HTTP_400_BAD_REQUEST,
    )


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def admin_resend_verification_view(request):
    """Resend the email verification OTP to an unverified admin account.

    POST body: { "email": "..." }
    """
    email = (request.data.get('email') or '').strip()
    if not email:
        return Response({'error': 'email is required.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        user = User.objects.get(email__iexact=email, account_type='admin')
    except User.DoesNotExist:
        return Response({'message': 'If an unverified admin exists, a code has been sent.'}, status=status.HTTP_200_OK)

    if user.is_email_verified:
        return Response({'message': 'Account is already verified. Please log in.'}, status=status.HTTP_200_OK)

    can_resend, seconds_left = user.can_resend_verification()
    if not can_resend:
        return Response(
            {'error': f'Please wait {seconds_left} seconds before requesting another code.', 'retry_after': seconds_left},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    token = user.generate_email_verification_token()
    try:
        _send_verification_email(user, _build_email_verify_link(request, token))
    except Exception as e:
        print(f"[admin_resend_verification_view] email send failed for {user.email}: {e}")
        return Response({'error': 'Failed to send email. Try again shortly.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    return Response({'message': 'Verification link sent.'}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def admin_password_reset_request_view(request):
    """Send a password-reset OTP to the admin account with the given email.

    Always returns 200 with a generic message so account existence is not leaked.
    POST body: { "email": "..." }
    """
    email = (request.data.get('email') or '').strip()
    if not email:
        return Response({'error': 'email is required.'}, status=status.HTTP_400_BAD_REQUEST)

    generic = {'message': 'If an admin account exists for that email, a reset code has been sent.'}
    user = User.objects.filter(email__iexact=email, account_type__in=['admin', 'superadmin']).order_by('id').first()
    if not user:
        return Response(generic, status=status.HTTP_200_OK)

    can_resend, seconds_left = user.can_resend_password_reset()
    if not can_resend:
        return Response(
            {'error': f'Please wait {seconds_left} seconds before requesting another code.', 'retry_after': seconds_left},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    code = user.generate_password_reset_code()
    try:
        _send_password_reset_email(user, code)
    except Exception as e:
        print(f"[admin_password_reset_request_view] email send failed for {user.email}: {e}")
        return Response({'error': 'Failed to send email. Try again shortly.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    return Response(generic, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def admin_password_reset_confirm_view(request):
    """Verify OTP and set a new admin password.

    POST body: { "email": "...", "code": "123456",
                 "new_password": "...", "new_password_confirm": "..." }
    """
    email = (request.data.get('email') or '').strip()
    code = (request.data.get('code') or '').strip()
    new_password = request.data.get('new_password') or ''
    new_password_confirm = request.data.get('new_password_confirm') or ''

    if not email or not code or not new_password or not new_password_confirm:
        return Response(
            {'error': 'email, code, new_password and new_password_confirm are required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if new_password != new_password_confirm:
        return Response({'error': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)
    if len(new_password) < 8:
        return Response({'error': 'Password must be at least 8 characters.'}, status=status.HTTP_400_BAD_REQUEST)

    # An admin and a superadmin may share an email; reset the one the code was
    # sent to (falling back to any with a pending code, so errors stay specific).
    candidates = list(User.objects.filter(
        email__iexact=email, account_type__in=['admin', 'superadmin'],
    ).exclude(password_reset_code__isnull=True).order_by('id'))
    user = next((u for u in candidates if u.password_reset_code == code), None) or (candidates[0] if candidates else None)
    if user is None:
        return Response({'error': 'No reset code is pending. Request a new one.', 'reason': 'no_code_pending'},
                        status=status.HTTP_400_BAD_REQUEST)

    ok, reason = user.verify_password_reset_code(code)
    if not ok:
        error_messages = {
            'no_code_pending': 'No reset code is pending. Request a new one.',
            'expired': 'This code has expired. Request a new one.',
            'too_many_attempts': 'Too many failed attempts. Request a new code.',
            'invalid_code': 'The code is incorrect.',
        }
        return Response(
            {'error': error_messages.get(reason, 'Reset failed.'), 'reason': reason},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user.set_password(new_password)
    user.save(update_fields=['password'])
    user.consume_password_reset()
    return Response({'message': 'Password has been reset. You can now log in.'}, status=status.HTTP_200_OK)


_ADMIN_BOOTSTRAP_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Admin Bootstrap</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    :root { color-scheme: light dark; }
    body { font-family: system-ui, sans-serif; max-width: 480px; margin: 40px auto; padding: 24px; }
    h1 { font-size: 22px; margin: 0 0 8px; }
    h2 { font-size: 16px; margin-top: 32px; }
    p.hint { color: #666; font-size: 13px; margin: 0 0 24px; }
    label { display: block; margin: 12px 0 4px; font-size: 14px; }
    input { width: 100%; box-sizing: border-box; padding: 8px 10px; font-size: 14px; }
    button { margin-top: 16px; padding: 8px 16px; font-size: 14px; cursor: pointer; }
    .msg { padding: 10px 12px; border-radius: 4px; margin-bottom: 16px; font-size: 14px; }
    .msg.ok { background: #d4edda; color: #155724; }
    .msg.err { background: #f8d7da; color: #721c24; }
    hr { margin: 32px 0; border: none; border-top: 1px solid #ddd; }
    small { color: #666; }
  </style>
</head>
<body>
  <h1>Admin Bootstrap</h1>
  <p class="hint">Backend-only page. Use this to create a new admin account.
  A verification link will be emailed to the address you enter; clicking it verifies the account and logs the admin in.</p>
  __MSG__

  <h2>Create admin</h2>
  <form method="post" action="">
    <input type="hidden" name="csrfmiddlewaretoken" value="__CSRF__">
    <input type="hidden" name="form" value="signup">
    <label>Signup token <small>(ADMIN_SIGNUP_TOKEN env var)</small></label>
    <input name="signup_token" required autocomplete="off">
    <label>Username</label>
    <input name="username" required autocomplete="off">
    <label>Email</label>
    <input name="email" type="email" required autocomplete="off">
    <label>Password</label>
    <input name="password" type="password" required minlength="8" autocomplete="new-password">
    <label>Confirm password</label>
    <input name="password_confirm" type="password" required minlength="8" autocomplete="new-password">
    <button type="submit">Create admin</button>
  </form>
</body>
</html>"""


def _admin_bootstrap_flatten_errors(errors):
    parts = []
    if isinstance(errors, dict):
        for k, v in errors.items():
            if isinstance(v, list):
                parts.append(f"{k}: {'; '.join(str(x) for x in v)}")
            else:
                parts.append(f"{k}: {v}")
    elif isinstance(errors, list):
        parts = [str(x) for x in errors]
    else:
        parts = [str(errors)]
    return " | ".join(parts) or "Validation failed."


def admin_bootstrap_page_view(request):
    """Backend-only HTML page to create the first admin and verify their email.

    Signup is gated by the ADMIN_SIGNUP_TOKEN env var (same as the API endpoint).
    Nothing on the React frontend links here; open it directly in a browser.
    """
    from django.http import HttpResponse
    from django.middleware.csrf import get_token
    from django.utils.html import escape

    if request.method not in ("GET", "POST"):
        return HttpResponse(status=405)

    msg_html = ""
    if request.method == "POST":
        which = request.POST.get("form", "")
        if which == "signup":
            token_expected = config("ADMIN_SIGNUP_TOKEN", default="") or os.environ.get("ADMIN_SIGNUP_TOKEN", "")
            token_provided = request.POST.get("signup_token", "")
            if not token_expected:
                msg_html = '<div class="msg err">Admin signup is disabled on this server.</div>'
            elif not hmac.compare_digest(str(token_provided), str(token_expected)):
                msg_html = '<div class="msg err">Invalid signup token.</div>'
            else:
                serializer = AdminRegisterSerializer(data={
                    "username": (request.POST.get("username") or "").strip(),
                    "email": (request.POST.get("email") or "").strip(),
                    "password": request.POST.get("password") or "",
                    "password_confirm": request.POST.get("password_confirm") or "",
                })
                if serializer.is_valid():
                    user = serializer.save()
                    token = user.generate_email_verification_token()
                    sent_ok = True
                    try:
                        _send_verification_email(user, _build_email_verify_link(request, token))
                    except Exception as e:
                        sent_ok = False
                        print(f"[admin_bootstrap_page_view] email send failed: {e}")
                    if sent_ok:
                        msg_html = (
                            f'<div class="msg ok">Admin \'{escape(user.username)}\' created. '
                            f'A verification link was sent to {escape(user.email)}. '
                            f'Click the link in that email to activate and log in.</div>'
                        )
                    else:
                        msg_html = (
                            f'<div class="msg ok">Admin \'{escape(user.username)}\' created, but the '
                            f'verification email failed to send. Check email settings and use the '
                            f'resend endpoint /api/auth/admin/resend-verification/.</div>'
                        )
                else:
                    msg_html = (
                        f'<div class="msg err">{escape(_admin_bootstrap_flatten_errors(serializer.errors))}</div>'
                    )

    html = _ADMIN_BOOTSTRAP_HTML.replace("__CSRF__", get_token(request)).replace("__MSG__", msg_html)
    return HttpResponse(html)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_agency_view(request):
    """DISABLED: public agency signup is no longer allowed.

    Public sign-up is restricted to `user` accounts. Agency accounts are created
    by upgrading from an existing user account (see /api/auth/account/upgrade/).
    """
    return Response(
        {'error': 'Public signup is restricted to user accounts. Upgrade an existing user account to become an agency.'},
        status=status.HTTP_403_FORBIDDEN,
    )


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_agency_talent_view(request):
    """Register a new agency talent account directly with invite code"""
    serializer = AgencyTalentRegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        
        # Notify the agency that a new talent has been created
        if user.agency:
            Notification.create_notification(
                recipient=user.agency,
                notification_type='agency_talent_linked',
                message=f'New talent account "{user.username}" has been created via invite link',
                actor=user,
                related_object_type='user',
                related_object_id=user.id
            )
        
        # Notify admins of new agency talent signup
        Notification.notify_admins(
            notification_type='admin_new_agency_talent',
            message=f'New agency talent signed up: @{user.username}',
            actor=user,
            related_object_type='user',
            related_object_id=user.id
        )
        
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Agency talent registration successful'
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['GET'])
@permission_classes([AllowAny])
def agencies_list_view(request):
    """Get list of all agencies for dropdown"""
    agencies = User.objects.filter(account_type='agency').values('id', 'username', 'email')
    return Response({
        'agencies': list(agencies)
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def agency_invite_link_view(request):
    """Get or generate agency invite link for talent registration"""
    # Only agency accounts can access this
    if not _is_agency(request.user):
        return Response({'error': 'Only agency accounts can manage invite links.'}, status=status.HTTP_403_FORBIDDEN)
    
    if request.method == 'GET':
        # Return existing invite code or None
        return Response({
            'invite_code': request.user.agency_invite_code,
            'invite_link': f"{request.build_absolute_uri('/auth/register/agency-talent-invite/')}?invite_code={request.user.agency_invite_code}" if request.user.agency_invite_code else None
        }, status=status.HTTP_200_OK)
    
    elif request.method == 'POST':
        # Generate new invite code
        invite_code = request.user.generate_agency_invite_code()
        return Response({
            'invite_code': invite_code,
            'invite_link': f"{request.build_absolute_uri('/auth/register/agency-talent-invite/')}?invite_code={invite_code}"
        }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def register_agency_talent_invite_view(request):
    """Register a new agency-talent account via invite code.

    Any logged-in user can join — they don't need to be a talent first. If
    they aren't, we auto-promote their current account to 'talent' so the
    resulting talent/agency_talent pair behaves identically to users who
    started as a talent. The two accounts are also auto-linked here so
    Switch Account works immediately (previously required a manual link).
    """
    caller = request.user

    # Already an agency_talent for this email? Nothing to do.
    existing_agency_talent = User.objects.filter(
        email__iexact=caller.email,
        account_type='agency_talent',
    ).first()
    if existing_agency_talent:
        return Response({
            'error': 'You already have an agency talent account.'
        }, status=status.HTTP_400_BAD_REQUEST)

    # Promote the caller to 'talent' if they aren't already. Uses the same
    # per-email/per-account-type check as upgrade_account_view so we can turn
    # a DB IntegrityError into a friendly 409.
    from django.db import IntegrityError
    from django.utils import timezone as _tz
    if caller.account_type != 'talent':
        conflict = User.objects.filter(
            email__iexact=caller.email,
            account_type='talent',
        ).exclude(pk=caller.pk).exists()
        if conflict:
            return Response({
                'error': 'Another account with your email is already a talent. Sign in as that account first.'
            }, status=status.HTTP_409_CONFLICT)
        caller.account_type = 'talent'
        if not caller.talent_date:
            caller.talent_date = _tz.now()
        try:
            caller.save(update_fields=['account_type', 'talent_date'])
        except IntegrityError:
            logger.exception('Talent promotion failed during agency-talent invite')
            return Response({
                'error': 'Could not promote your account to talent. Contact support.'
            }, status=status.HTTP_409_CONFLICT)

    # Add caller's email + hashed password so the serializer creates the
    # agency_talent user with the same credentials.
    data = request.data.copy()
    data['email'] = caller.email
    data['password'] = caller.password
    data['password_confirm'] = caller.password

    serializer = AgencyTalentInviteRegisterSerializer(data=data)
    if serializer.is_valid():
        try:
            new_user = serializer.save()
        except IntegrityError:
            logger.exception('agency_talent creation IntegrityError')
            return Response({
                'error': 'That username or email is already in use.'
            }, status=status.HTTP_409_CONFLICT)

        # Bidirectional link so Switch Account works out of the box. Only
        # link if neither side already has a linked account; skip silently
        # otherwise to avoid overwriting deliberate links.
        if not caller.linked_account and not new_user.linked_account:
            caller.linked_account = new_user
            new_user.linked_account = caller
            caller.save(update_fields=['linked_account'])
            new_user.save(update_fields=['linked_account'])

        # Notify the agency that a new talent has been linked.
        if new_user.agency:
            Notification.create_notification(
                recipient=new_user.agency,
                notification_type='agency_talent_linked',
                message=f'New talent account "{new_user.username}" has been created via invite link',
                actor=new_user,
                related_object_type='user',
                related_object_id=new_user.id
            )

        return Response({
            'user': UserSerializer(new_user).data,
            'message': 'Agency talent registration successful'
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def users_list_view(request):
    """Admin-only user directory.

    Previously this powered the "compose new DM" picker (any user could see all
    users). That was removed in the messaging refactor — DMs are now started
    only from a user's profile page. The endpoint stays as an admin utility.
    """
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized.'}, status=status.HTTP_403_FORBIDDEN)
    users = User.objects.exclude(id=request.user.id).values(
        'id', 'username', 'email', 'account_type', 'profile_picture'
    )
    return Response({'users': list(users)}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def link_account_view(request):
    """Link two accounts for switching between talent and agency_talent"""
    username_or_email = request.data.get('username_or_email')
    password = request.data.get('password')
    
    if not username_or_email or not password:
        return Response({'error': 'Username/email and password are required'}, status=status.HTTP_400_BAD_REQUEST)
    
    # Authenticate the account to be linked
    try:
        # Try to find user by username first
        target_user = User.objects.filter(username=username_or_email).first()
        
        # If not found by username, try by email
        if not target_user:
            target_user = User.objects.filter(email=username_or_email).first()
        
        if not target_user:
            return Response({'error': 'Account not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Check password
        if not target_user.check_password(password):
            return Response({'error': 'Invalid password'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate that accounts can be linked
        current_user = request.user
        
        # Check account types are compatible (talent <-> agency_talent)
        valid_combinations = [
            (current_user.account_type == 'talent' and target_user.account_type == 'agency_talent'),
            (current_user.account_type == 'agency_talent' and target_user.account_type == 'talent')
        ]
        
        if not any(valid_combinations):
            return Response({
                'error': 'Can only link talent and agency_talent accounts'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check if either account is already linked
        if current_user.linked_account or target_user.linked_account:
            return Response({'error': 'One or both accounts are already linked to another account'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Create bidirectional link
        current_user.linked_account = target_user
        target_user.linked_account = current_user
        current_user.save()
        target_user.save()
        
        return Response({
            'message': f'Successfully linked accounts: {current_user.username} <-> {target_user.username}',
            'linked_account': UserSerializer(target_user).data
        }, status=status.HTTP_200_OK)
        
    except Exception as e:
        return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def switch_account_type_view(request):
    """Switch between 'talent' and 'agency_talent' account types for the current user."""
    # Check if user can switch accounts
    if not request.user.can_switch_account_type():
        return Response({'error': 'No linked account found. Use the link account feature to connect your talent and agency talent accounts.'}, status=status.HTTP_400_BAD_REQUEST)

    # Get the other account to switch to
    other_account = request.user.get_switchable_account()
    if not other_account:
        return Response({'error': 'Unable to find switchable account.'}, status=status.HTTP_400_BAD_REQUEST)

    # Log the user into the other account
    from django.contrib.auth import login
    login(request, other_account)
    
    return Response({
        'message': f'Switched from {request.user.account_type} to {other_account.account_type}', 
        'user': UserSerializer(other_account).data
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def login_view(request):
    """Login a user with username or email"""
    serializer = LoginSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.validated_data['user']
        # Disallow admin accounts via regular login endpoint
        if getattr(user, 'account_type', None) in ('admin', 'superadmin'):
            return Response({
                'error': 'Admin accounts must use the admin login endpoint.'
            }, status=status.HTTP_403_FORBIDDEN)
        login(request, user)
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Login successful'
        }, status=status.HTTP_200_OK)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def login_admin_view(request):
    """Login for admin accounts only."""
    serializer = LoginSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.validated_data['user']
        if getattr(user, 'account_type', None) not in ('admin', 'superadmin'):
            return Response({
                'error': 'Only admin accounts can log in here.'
            }, status=status.HTTP_403_FORBIDDEN)
        login(request, user)
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Admin login successful'
        }, status=status.HTTP_200_OK)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def logout_view(request):
    """Logout current user"""
    logout(request)
    return Response({'message': 'Logout successful'}, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def current_user_view(request):
    """Get current authenticated user"""
    return Response({
        'user': UserSerializer(request.user).data,
        # [TESTING] Present when admin has temporarily switched role
        'impersonation_original_role': request.session.get('impersonation_original_role'),
        'email_notifications_enabled': getattr(request.user, 'email_notifications_enabled', True),
    })


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_notification_preferences_view(request):
    """Update the caller's notification preferences."""
    email_enabled = request.data.get('email_notifications_enabled')
    if email_enabled is None:
        return Response({'error': 'email_notifications_enabled is required.'}, status=status.HTTP_400_BAD_REQUEST)

    request.user.email_notifications_enabled = bool(email_enabled)
    request.user.save(update_fields=['email_notifications_enabled'])
    return Response({
        'email_notifications_enabled': request.user.email_notifications_enabled,
    })


@api_view(['GET'])
@permission_classes([AllowAny])
def user_profile_view(request, username):
    """Get user profile by username"""
    try:
        user = User.objects.get(username__iexact=username)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=status.HTTP_404_NOT_FOUND)

    viewing_user = request.user if request.user.is_authenticated else None
    is_own_profile = viewing_user and viewing_user.id == user.id

    # Check profile privacy
    if user.privacy_setting == 'private' and not is_own_profile:
        # Check if viewer has access
        has_access = False
        access_status = None

        if viewing_user:
            # Check if granted access
            has_access = ProfileAccess.objects.filter(
                profile_owner=user, granted_to=viewing_user
            ).exists()

            if not has_access:
                # Check if there's a pending request
                access_request = ProfileAccessRequest.objects.filter(
                    profile_owner=user, requester=viewing_user
                ).first()
                if access_request:
                    access_status = access_request.status

        if not has_access:
            # Return limited profile info for private profiles
            return Response({
                'profile': {
                    'id': user.id,
                    'username': user.username,
                    'account_type': user.account_type,
                    'privacy_setting': user.privacy_setting,
                    'is_private': True,
                    'has_access': False,
                    'access_status': access_status,  # 'pending', 'denied', or None
                },
                'message': 'This profile is private. Request access to view.'
            }, status=status.HTTP_200_OK)

    # Full profile access (owner, public profile, or has access)
    from .models import Subfolder
    all_subfolders = Subfolder.objects.filter(user=user)

    serializer = UserProfileSerializer(user, context={'request': request})
    profile_data = serializer.data

    # Add public subfolders to the profile data
    public_subfolders = all_subfolders.filter(privacy_type='public')
    subfolder_data = []
    for folder in public_subfolders:
        # Count posts in this subfolder
        video_count = user.videos.filter(subfolder=folder, privacy='public').count()
        photo_count = user.photo_posts.filter(subfolder=folder, privacy='public').count()

        subfolder_data.append({
            'id': folder.id,
            'name': folder.name,
            'privacy_type': folder.privacy_type,
            'video_count': video_count,
            'photo_post_count': photo_count
        })

    profile_data['public_subfolders'] = subfolder_data
    profile_data['is_private'] = user.privacy_setting == 'private'
    profile_data['has_access'] = True

    _record_profile_view(viewing_user, user)

    return Response({
        'profile': profile_data
    }, status=status.HTTP_200_OK)


# Paid roles get view analytics (profile, post and folder views); anything
# else has no dashboard to show views on.
_VIEW_TRACKED_ROLES = ('talent', 'agency', 'agency_talent')


def _record_view(model, viewer, owner, **target):
    """Log a view of `target` (owned by `owner`), at most one row per viewer per day.

    Skipped for anonymous viewers, self-views and owners outside
    `_VIEW_TRACKED_ROLES`. get_or_create makes repeat views the same day a no-op.
    """
    if viewer is None or not viewer.is_authenticated or viewer.id == owner.id:
        return
    if viewer.account_type in ('admin', 'superadmin'):  # moderation isn't an audience view
        return
    if owner.account_type not in _VIEW_TRACKED_ROLES:
        return
    try:
        model.objects.get_or_create(viewer=viewer, viewed_on=timezone.now().date(), **target)
    except Exception:  # noqa: BLE001 — analytics must never break the caller's response
        logger.exception('Failed to record %s for owner_id=%s', model.__name__, owner.id)


def _record_profile_view(viewer, profile_owner):
    _record_view(ProfileView, viewer, profile_owner, profile_owner=profile_owner)


def _monthly_view_counts(queryset, today):
    """Current month's total plus zero-filled totals for the previous six months.

    `queryset` must already be filtered to one owner; rows are bucketed by
    `viewed_on`. Returns {'current_month': {...}, 'previous_months': [...]},
    with previous months in reverse-chronological order.
    """
    from datetime import date
    from django.db.models import Count
    from django.db.models.functions import TruncMonth

    def shift(y, m, months_back):
        m -= months_back
        while m <= 0:
            m += 12
            y -= 1
        return y, m

    # 6 previous months + current month = a 7-slot window.
    window_start = date(*shift(today.year, today.month, 6), 1)
    rows = (
        queryset
        .filter(viewed_on__gte=window_start)
        .annotate(bucket=TruncMonth('viewed_on'))
        .values('bucket')
        .annotate(views=Count('id'))
    )
    by_month = {r['bucket'].strftime('%Y-%m'): r['views'] for r in rows}

    def slot(months_back):
        y, m = shift(today.year, today.month, months_back)
        key = f'{y:04d}-{m:02d}'
        return {'month': key, 'views': by_month.get(key, 0)}

    return {
        'current_month': slot(0),
        'previous_months': [slot(n) for n in range(1, 7)],
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_profile_views_view(request):
    """Return the caller's view analytics.

    Top-level `current_month` / `previous_months` are profile views (kept at
    the top level for older clients); `post_views` and `folder_views` have the
    same shape. Callers outside `_VIEW_TRACKED_ROLES` get eligible=false.
    """
    user = request.user
    if user.account_type not in _VIEW_TRACKED_ROLES:
        return Response({
            'eligible': False,
            'current_month': None,
            'previous_months': [],
        }, status=status.HTTP_200_OK)

    today = timezone.now().date()
    post_views = PostView.objects.filter(post_owner=user)
    folder_views = FolderView.objects.filter(folder_owner=user)
    return Response({
        'eligible': True,
        **_monthly_view_counts(ProfileView.objects.filter(profile_owner=user), today),
        'total_views': ProfileView.objects.filter(profile_owner=user).count(),
        'post_views': _monthly_view_counts(post_views, today),
        'folder_views': _monthly_view_counts(folder_views, today),
        # All-time views of each post / folder, shown on the item itself.
        'post_view_counts': {
            'video': _view_counts_by(post_views.filter(video__isnull=False), 'video'),
            'photo': _view_counts_by(post_views.filter(photo_post__isnull=False), 'photo_post'),
        },
        'folder_view_counts': _view_counts_by(folder_views, 'folder'),
    }, status=status.HTTP_200_OK)


def _view_counts_by(queryset, field):
    """{<field id>: view count} over `queryset`."""
    from django.db.models import Count
    rows = queryset.values(field).annotate(views=Count('id'))
    return {row[field]: row['views'] for row in rows}


# post_type in URLs -> (model, PostView FK field, serializer)
_POST_TYPES = {
    'video': (Video, 'video', VideoSerializer),
    'photo': (PhotoPost, 'photo_post', PhotoPostSerializer),
}


def _get_viewable_post(post_type, post_id, request):
    """The post if `request`'s user may see it, else None.

    Hides suspended posts and posts by suspended/deactivated accounts, and
    applies the post's own privacy (anonymous visitors see public posts only).
    Admins reviewing reports see any post.
    """
    model = _POST_TYPES.get(post_type, (None,))[0]
    if model is None:
        return None
    if request.user.is_authenticated and request.user.account_type in ('admin', 'superadmin'):
        return model.objects.select_related('user', 'subfolder', 'folder').filter(id=post_id).first()
    post = (
        model.objects.select_related('user', 'subfolder', 'folder')
        .filter(id=post_id, is_suspended=False, user__is_active=True, user__is_suspended=False)
        .first()
    )
    viewer = request.user if request.user.is_authenticated else None
    if post and post.approval_status != 'approved' and not _sees_unapproved(viewer, post.user):
        return None
    return post if post and post.can_view(viewer) else None


@api_view(['GET'])
@permission_classes([AllowAny])
def post_detail_view(request, post_type, post_id):
    """A single post for shareable post links (/p/<post_type>/<id>)."""
    post = _get_viewable_post(post_type, post_id, request)
    if post is None:
        return Response({'error': 'Post not found'}, status=status.HTTP_404_NOT_FOUND)
    serializer = _POST_TYPES[post_type][2]
    return Response({'post': {'type': post_type, **serializer(post, context={'request': request}).data}})


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def record_post_view_view(request, post_type, post_id):
    """Record that the caller viewed a post (`post_type` is 'video' or 'photo')."""
    post = _get_viewable_post(post_type, post_id, request)
    if post is None:
        return Response({'error': 'Post not found'}, status=status.HTTP_404_NOT_FOUND)
    field = _POST_TYPES[post_type][1]
    _record_view(PostView, request.user, post.user, post_owner=post.user, **{field: post})
    return Response(status=status.HTTP_204_NO_CONTENT)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def record_folder_view_view(request, subfolder_id):
    """Record that the caller opened a folder."""
    folder = Subfolder.objects.select_related('user').filter(id=subfolder_id).first()
    if not folder or not folder.can_view(request.user):
        return Response({'error': 'Folder not found'}, status=status.HTTP_404_NOT_FOUND)
    _record_view(FolderView, request.user, folder.user, folder_owner=folder.user, folder=folder)
    return Response(status=status.HTTP_204_NO_CONTENT)


# Privacy Settings views
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_privacy_settings_view(request):
    """Get current user's privacy settings"""
    return Response({
        'privacy_setting': request.user.privacy_setting,
        'choices': [
            {'value': 'public', 'label': 'Public', 'description': 'Your profile and public folder are visible to everyone'},
            {'value': 'private', 'label': 'Private', 'description': 'All content moves to private folder. Users need to request access.'},
            {'value': 'hidden', 'label': 'Hidden', 'description': 'Profile not discoverable in search, but accessible via direct link.'},
        ]
    }, status=status.HTTP_200_OK)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_privacy_settings_view(request):
    """Update current user's privacy settings and bulk-move all content"""
    privacy_setting = request.data.get('privacy_setting')

    valid_choices = ['public', 'private', 'hidden']
    if privacy_setting not in valid_choices:
        return Response({
            'error': f'Invalid privacy setting. Must be one of: {valid_choices}'
        }, status=status.HTTP_400_BAD_REQUEST)

    # Agency talents can only use public or hidden (not private)
    if request.user.account_type == 'agency_talent' and privacy_setting == 'private':
        return Response({
            'error': 'Agency talents can only use public or hidden privacy settings'
        }, status=status.HTTP_400_BAD_REQUEST)

    old_setting = request.user.privacy_setting
    request.user.privacy_setting = privacy_setting
    request.user.save(update_fields=['privacy_setting'])

    if old_setting != privacy_setting:
        # Move all videos to the appropriate privacy folder
        Video.objects.filter(user=request.user).update(privacy=privacy_setting, subfolder=None)
        # Move all photo posts to the appropriate privacy folder
        PhotoPost.objects.filter(user=request.user).update(privacy=privacy_setting, subfolder=None)
        # Update all subfolders to match the new privacy type
        Subfolder.objects.filter(user=request.user).update(privacy_type=privacy_setting)

    return Response({
        'message': 'Privacy settings updated successfully.',
        'privacy_setting': request.user.privacy_setting
    }, status=status.HTTP_200_OK)


# Messaging views

@csrf_exempt
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def conversations_list_view(request):
    """Get all conversations for the current user"""
    user = request.user
    conversations = Conversation.objects.filter(
        Q(participant1=user) | Q(participant2=user)
    ).select_related('participant1', 'participant2').prefetch_related('messages')
    
    serializer = ConversationSerializer(conversations, many=True, context={'request': request})
    return Response({
        'conversations': serializer.data
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_or_get_conversation_view(request):
    """Create a new conversation or get existing one"""
    user = request.user
    serializer = CreateConversationSerializer(data=request.data, context={'request': request})
    
    if serializer.is_valid():
        participant_id = serializer.validated_data['participant_id']
        other_user = User.objects.get(id=participant_id)
        
        # Check if conversation already exists
        conversation = Conversation.objects.filter(
            (Q(participant1=user) & Q(participant2=other_user)) |
            (Q(participant1=other_user) & Q(participant2=user))
        ).first()
        
        if not conversation:
            # Create new conversation
            conversation = Conversation.objects.create(
                participant1=user,
                participant2=other_user
            )
        
        serializer = ConversationSerializer(conversation, context={'request': request})
        return Response({
            'conversation': serializer.data
        }, status=status.HTTP_200_OK)
    
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def conversation_messages_view(request, conversation_id):
    """Get messages in a conversation.

    Supports delta-fetch via `?since=<message_id>`. When present, returns only
    messages strictly newer than that id, keeping the polling payload tiny.
    Without `since` the client gets everything (initial load).
    """
    user = request.user

    conversation = Conversation.objects.filter(
        id=conversation_id
    ).filter(
        Q(participant1=user) | Q(participant2=user)
    ).first()

    if not conversation:
        return Response({'error': 'Conversation not found'}, status=status.HTTP_404_NOT_FOUND)

    messages_qs = conversation.messages.all().order_by('id')
    since = request.query_params.get('since')
    if since is not None:
        try:
            since_id = int(since)
            messages_qs = messages_qs.filter(id__gt=since_id)
        except (TypeError, ValueError):
            return Response({'error': 'since must be an integer.'}, status=status.HTTP_400_BAD_REQUEST)

    serializer = MessageSerializer(messages_qs, many=True)
    return Response({'messages': serializer.data}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_conversation_read_view(request, conversation_id):
    """Mark every message in this conversation (that the caller didn't send) as read.

    Single request replaces the old pattern of one PATCH per unread message.
    """
    from django.utils import timezone
    user = request.user
    conversation = Conversation.objects.filter(
        id=conversation_id
    ).filter(
        Q(participant1=user) | Q(participant2=user)
    ).first()
    if not conversation:
        return Response({'error': 'Conversation not found'}, status=status.HTTP_404_NOT_FOUND)

    updated = conversation.messages.filter(
        read_at__isnull=True,
    ).exclude(sender=user).update(read_at=timezone.now())
    return Response({'marked_read': updated}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def messages_unread_summary_view(request):
    """Return the badge data used by the Messages tab in the bottom nav.

    `unread_conversations` = number of DMs that have at least one message the
    caller hasn't read. Matches the iMessage/WhatsApp badge convention.
    """
    user = request.user
    convos = Conversation.objects.filter(
        Q(participant1=user) | Q(participant2=user)
    )
    unread_count = 0
    for c in convos:
        if c.messages.filter(read_at__isnull=True).exclude(sender=user).exists():
            unread_count += 1
    return Response({'unread_conversations': unread_count}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def send_message_view(request, conversation_id):
    """Send a message in a conversation (with optional attachment)"""
    user = request.user

    conversation = Conversation.objects.filter(
        id=conversation_id
    ).filter(
        Q(participant1=user) | Q(participant2=user)
    ).first()

    if not conversation:
        return Response(
            {'error': 'Conversation not found'},
            status=status.HTTP_404_NOT_FOUND
        )

    serializer = CreateMessageSerializer(data=request.data)
    if serializer.is_valid():
        # Handle reply_to
        reply_to_id = request.data.get('reply_to')
        reply_to_message = None
        if reply_to_id:
            try:
                reply_to_message = Message.objects.get(id=reply_to_id, conversation=conversation)
            except Message.DoesNotExist:
                pass  # Ignore invalid reply_to

        message = Message.objects.create(
            conversation=conversation,
            sender=user,
            content=serializer.validated_data.get('content', ''),
            attachment_type=serializer.validated_data.get('attachment_type', 'none'),
            attachment_url=serializer.validated_data.get('attachment_url'),
            reply_to=reply_to_message,
        )
        # Update conversation's updated_at
        conversation.save()

        # Email notification — send only if this is the first unread from
        # sender to recipient in this conversation (one email per unread batch).
        recipient = conversation.participant2 if conversation.participant1_id == user.id else conversation.participant1
        prior_unread_from_sender = Message.objects.filter(
            conversation=conversation,
            sender=user,
            read_at__isnull=True,
        ).exclude(id=message.id).exists()
        if not prior_unread_from_sender:
            _send_message_notification_email(recipient, user.username, message.content)

        response_serializer = MessageSerializer(message)
        return Response({
            'message': response_serializer.data
        }, status=status.HTTP_201_CREATED)

    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_message_view(request, message_id):
    """Delete a DM message. Only the sender can delete their own message.

    Attachment blobs on R2 are intentionally left behind — cheap enough at
    R2 pricing and cleaning them up on delete introduces failure modes
    (partial deletes, replay-in-flight, etc.) we don't need right now.
    """
    try:
        message = Message.objects.select_related('sender').get(id=message_id)
    except Message.DoesNotExist:
        return Response({'error': 'Message not found.'}, status=status.HTTP_404_NOT_FOUND)
    if message.sender_id != request.user.id:
        return Response({'error': 'You can only delete your own messages.'}, status=status.HTTP_403_FORBIDDEN)
    message.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@csrf_exempt
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_group_message_view(request, group_id, message_id):
    """Delete a group message. Only the sender can delete their own message."""
    try:
        message = GroupMessage.objects.select_related('sender', 'group').get(id=message_id, group_id=group_id)
    except GroupMessage.DoesNotExist:
        return Response({'error': 'Message not found.'}, status=status.HTTP_404_NOT_FOUND)
    if message.sender_id != request.user.id:
        return Response({'error': 'You can only delete your own messages.'}, status=status.HTTP_403_FORBIDDEN)
    message.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@csrf_exempt
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def mark_message_read_view(request, message_id):
    """Mark a message as read"""
    user = request.user
    
    try:
        message = Message.objects.select_related('conversation').get(id=message_id)
        # Verify user is a participant in the conversation
        conversation = message.conversation
        if conversation.participant1 != user and conversation.participant2 != user:
            return Response(
                {'error': 'Not authorized'},
                status=status.HTTP_403_FORBIDDEN
            )
        # Only mark as read if user is not the sender
        if message.sender != user and not message.read_at:
            from django.utils import timezone
            message.read_at = timezone.now()
            message.save()
        
        serializer = MessageSerializer(message)
        return Response({
            'message': serializer.data
        }, status=status.HTTP_200_OK)
    except Message.DoesNotExist:
        return Response(
            {'error': 'Message not found'},
            status=status.HTTP_404_NOT_FOUND
        )


# Post Report views
@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_post_report_view(request):
    """Submit a post report (video or photo) and send email notification to admin.

    Duplicate-guard: a given reporter can only have ONE open (non-dismissed)
    report per post. Repeat attempts on the same post return 200 with the
    existing report — no spam, no error for the user.
    """
    import pytz

    serializer = CreatePostReportSerializer(data=request.data, context={'request': request})
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    video_id = serializer.validated_data.get('video_id')
    photo_post_id = serializer.validated_data.get('photo_post_id')

    existing_qs = PostReport.objects.filter(reporter=request.user).exclude(status='dismissed')
    if video_id:
        existing = existing_qs.filter(video_id=video_id).first()
    else:
        existing = existing_qs.filter(photo_post_id=photo_post_id).first()

    if existing:
        return Response({
            'report': PostReportSerializer(existing).data,
            'message': 'You have already reported this post; it is awaiting review.',
            'duplicate': True,
        }, status=status.HTTP_200_OK)

    report = serializer.save()

    # Determine post type and get relevant info
    if report.video:
        post_type = 'Video'
        post_id = report.video.id
        post_title = report.video.description[:50] if report.video.description else f'Video #{report.video.id}'
        post_owner = report.video.user
    else:
        post_type = 'Photo Post'
        post_id = report.photo_post.id
        post_title = report.photo_post.description[:50] if report.photo_post.description else f'Photo #{report.photo_post.id}'
        post_owner = report.photo_post.user

    try:
        mountain_tz = pytz.timezone('America/Edmonton')
        local_time = report.created_at.astimezone(mountain_tz)
        formatted_date = local_time.strftime('%B %d, %Y at %I:%M %p %Z')

        subject = f"Post Report: {post_type} by @{post_owner.username} - {report.get_reason_display()}"
        message = f"""Post Report Details

Reporter: @{report.reporter.username} (ID: {report.reporter.id})
Post Type: {post_type}
Post ID: {post_id}
Post Title: {post_title}
Post Owner: @{post_owner.username} (ID: {post_owner.id})
Reason: {report.get_reason_display()}
Additional Details: {report.note or 'None provided'}
Date: {formatted_date}
Report ID: {report.id}

---
SkillArea Admin Panel
"""
        send_mail(
            subject=subject,
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[settings.ADMIN_EMAIL],
            fail_silently=True,
        )
    except Exception as e:
        print(f"Failed to send report email: {e}")

    extra_data = {'reason': report.reason}
    if report.video:
        extra_data['video_id'] = report.video.id
    else:
        extra_data['photo_post_id'] = report.photo_post.id

    Notification.notify_admins(
        notification_type='admin_post_report',
        message=f'New post report: {report.get_reason_display()} - {post_type} by @{post_owner.username}',
        actor=request.user,
        related_object_type='post_report',
        related_object_id=report.id,
        extra_data=extra_data
    )

    response_serializer = PostReportSerializer(report)
    return Response({
        'report': response_serializer.data,
        'message': 'Report submitted successfully'
    }, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_post_reports_view(request):
    """Get all post reports for admin panel (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
    reports = PostReport.objects.all().select_related(
        'reporter', 'video', 'video__user', 'photo_post', 'photo_post__user'
    )

    reporter_type = request.query_params.get('reporter_type')
    if reporter_type and reporter_type != 'all':
        reports = reports.filter(reporter__account_type=reporter_type)

    serializer = AdminPostReportSerializer(reports, many=True)
    return Response({
        'reports': serializer.data,
        'total_count': reports.count(),
        'pending_count': reports.filter(status='pending').count(),
        'resolved_count': reports.filter(status='resolved').count()
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_post_report_status_view(request, report_id):
    """Update a post report's status (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
    try:
        report = PostReport.objects.get(id=report_id)
    except PostReport.DoesNotExist:
        return Response(
            {'error': 'Report not found'},
            status=status.HTTP_404_NOT_FOUND
        )
    
    serializer = UpdatePostReportStatusSerializer(report, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        response_serializer = PostReportSerializer(report)
        return Response({
            'report': response_serializer.data,
            'message': 'Report status updated successfully'
        }, status=status.HTTP_200_OK)

    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_message_report_view(request):
    """Submit a message report and send email notification to admin"""
    import pytz

    serializer = CreateMessageReportSerializer(data=request.data)

    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data
    message_id = data.get('message_id')
    group_message_id = data.get('group_message_id')
    reason = data.get('reason')
    note = data.get('note', '')

    message_obj = None
    group_message_obj = None
    reported_user = None
    message_content = ''

    if message_id:
        try:
            message_obj = Message.objects.select_related('sender', 'conversation').get(id=message_id)
            reported_user = message_obj.sender
            message_content = message_obj.content or '[Attachment]'
            conv = message_obj.conversation
            if request.user != conv.participant1 and request.user != conv.participant2:
                return Response({'error': 'You cannot report messages from conversations you are not part of'},
                                status=status.HTTP_403_FORBIDDEN)
        except Message.DoesNotExist:
            return Response({'error': 'Message not found'}, status=status.HTTP_404_NOT_FOUND)
    else:
        try:
            group_message_obj = GroupMessage.objects.select_related('sender', 'group').get(id=group_message_id)
            reported_user = group_message_obj.sender
            message_content = group_message_obj.content or '[Attachment]'
            if not group_message_obj.group.members.filter(user=request.user).exclude(role='pending').exists():
                return Response({'error': 'You cannot report messages from groups you are not part of'},
                                status=status.HTTP_403_FORBIDDEN)
        except GroupMessage.DoesNotExist:
            return Response({'error': 'Group message not found'}, status=status.HTTP_404_NOT_FOUND)

    if reported_user == request.user:
        return Response({'error': 'You cannot report your own message'}, status=status.HTTP_400_BAD_REQUEST)

    report = MessageReport.objects.create(
        reporter=request.user,
        message=message_obj,
        group_message=group_message_obj,
        reported_user=reported_user,
        reason=reason,
        note=note,
        message_content=message_content,
    )

    try:
        mountain_tz = pytz.timezone('America/Edmonton')
        local_time = report.created_at.astimezone(mountain_tz)
        formatted_date = local_time.strftime('%B %d, %Y at %I:%M %p %Z')

        msg_type = 'Direct Message' if message_obj else 'Group Message'
        subject = f"Message Report: @{reported_user.username} - {report.get_reason_display()}"
        email_message = f"""Message Report Details

Reporter: @{report.reporter.username} (ID: {report.reporter.id})
Reported User: @{reported_user.username} (ID: {reported_user.id})
Message Type: {msg_type}
Reason: {report.get_reason_display()}
Additional Details: {note or 'None provided'}
Date: {formatted_date}
Report ID: {report.id}

Message Content:
"{message_content}"

---
SkillArea Admin Panel
"""
        send_mail(
            subject=subject,
            message=email_message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[settings.ADMIN_EMAIL],
            fail_silently=True,
        )
    except Exception as e:
        print(f"Failed to send message report email: {e}")

    msg_type = 'DM' if message_obj else 'Group'
    Notification.notify_admins(
        notification_type='admin_message_report',
        message=f'New message report: {report.get_reason_display()} - {msg_type} from @{reported_user.username}',
        actor=request.user,
        related_object_type='message_report',
        related_object_id=report.id,
        extra_data={'reported_user_id': reported_user.id, 'reason': reason}
    )

    response_serializer = MessageReportSerializer(report)
    return Response({
        'report': response_serializer.data,
        'message': 'Report submitted successfully'
    }, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_message_reports_view(request):
    """Get all message reports for admin panel (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    reports = MessageReport.objects.all().select_related('reporter', 'reported_user', 'message', 'group_message')

    reporter_type = request.query_params.get('reporter_type')
    if reporter_type and reporter_type != 'all':
        reports = reports.filter(reporter__account_type=reporter_type)

    serializer = MessageReportSerializer(reports, many=True)
    return Response({
        'reports': serializer.data,
        'total_count': reports.count(),
        'pending_count': reports.filter(status='pending').count(),
        'resolved_count': reports.filter(status='resolved').count()
    }, status=status.HTTP_200_OK)


MESSAGE_CONTEXT_SIZE = 5  # messages shown on each side of a reported message


def _context_message(msg, reported_id):
    return {
        'id': msg.id,
        'sender_username': msg.sender.username if msg.sender_id else None,
        'content': msg.content,
        'attachment_type': msg.attachment_type,
        'attachment_url': msg.attachment_url,
        'created_at': msg.created_at,
        'is_reported': msg.id == reported_id,
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_message_report_context_view(request, report_id):
    """The reported message with a few messages before and after it (admin only, read-only)."""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
    report = MessageReport.objects.select_related('reporter', 'reported_user', 'message', 'group_message').filter(id=report_id).first()
    if report is None:
        return Response({'error': 'Report not found'}, status=status.HTTP_404_NOT_FOUND)

    msg = report.message or report.group_message
    if msg is None:  # message gone; the report keeps a copy of its text
        return Response({'report': MessageReportSerializer(report).data, 'where': None, 'messages': [],
                         'has_earlier': False, 'has_later': False}, status=status.HTTP_200_OK)
    if report.message:
        conv = msg.conversation
        thread = Message.objects.filter(conversation=conv)
        where = f'Direct messages between @{conv.participant1.username} and @{conv.participant2.username}'
    else:
        thread = GroupMessage.objects.filter(group=msg.group)
        where = f'Group "{msg.group.name}"'
    thread = thread.select_related('sender')

    same_time = Q(created_at=msg.created_at)
    before = thread.filter(Q(created_at__lt=msg.created_at) | (same_time & Q(id__lt=msg.id))).order_by('-created_at', '-id')
    after = thread.filter(Q(created_at__gt=msg.created_at) | (same_time & Q(id__gt=msg.id))).order_by('created_at', 'id')
    earlier = list(before[:MESSAGE_CONTEXT_SIZE + 1])
    later = list(after[:MESSAGE_CONTEXT_SIZE + 1])
    messages = earlier[:MESSAGE_CONTEXT_SIZE][::-1] + [msg] + later[:MESSAGE_CONTEXT_SIZE]

    return Response({
        'report': MessageReportSerializer(report).data,
        'where': where,
        'messages': [_context_message(m, msg.id) for m in messages],
        'has_earlier': len(earlier) > MESSAGE_CONTEXT_SIZE,
        'has_later': len(later) > MESSAGE_CONTEXT_SIZE,
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_message_report_status_view(request, report_id):
    """Update a message report's status (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    try:
        report = MessageReport.objects.get(id=report_id)
    except MessageReport.DoesNotExist:
        return Response({'error': 'Report not found'}, status=status.HTTP_404_NOT_FOUND)

    serializer = UpdateMessageReportStatusSerializer(report, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        response_serializer = MessageReportSerializer(report)
        return Response({
            'report': response_serializer.data,
            'message': 'Report status updated successfully'
        }, status=status.HTTP_200_OK)

    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

def get_total_collaborations():
    """Platform-wide collaboration total.

    Same source of truth as the per-user dashboard number: a "collaboration"
    is a DM conversation where both participants have sent >= 1 message. Each
    such conversation is counted once here (not doubled), whereas per-user
    counts credit both parties.
    """
    from .models import qualifying_collab_conversation_ids
    return qualifying_collab_conversation_ids().count()

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_analytics_stats_view(request):
    """Get overview statistics for admin dashboard (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    # Count users by account type
    total_users = User.objects.filter(account_type='user').count()
    total_talents = User.objects.filter(account_type='talent').count()
    total_agencies = User.objects.filter(account_type='agency').count()
    total_groups = GroupConversation.objects.count()

    # Referrals - count users who were referred (have referred_by set)
    total_referrals = User.objects.filter(referred_by__isnull=False).count()
    user_referrals = User.objects.filter(referred_by__isnull=False, account_type='user').count()
    talent_referrals = User.objects.filter(referred_by__isnull=False, account_type='talent').count()
    agency_referrals = User.objects.filter(referred_by__isnull=False, account_type='agency').count()

    # Collabs
    total_collabs = get_total_collaborations()

    # Suspended accounts - count users with is_suspended=True
    total_suspended = User.objects.filter(is_suspended=True).count()

    # Suspended posts - count videos and photos with is_suspended=True
    suspended_videos = Video.objects.filter(is_suspended=True).count()
    suspended_photos = PhotoPost.objects.filter(is_suspended=True).count()
    total_suspended_posts = suspended_videos + suspended_photos

    # Customer support: reports still waiting for an admin
    pending_reports = (
        PostReport.objects.filter(status='pending').count()
        + MessageReport.objects.filter(status='pending').count()
    )

    return Response({
        'stats': {
            'total_users': total_users,
            'total_talents': total_talents,
            'total_agencies': total_agencies,
            'total_referrals': total_referrals,
            'total_collabs': total_collabs,
            'total_groups': total_groups,
            'total_suspended': total_suspended,
            'total_suspended_posts': total_suspended_posts,
            'pending_reports': pending_reports,
        },
        'referral_breakdown': {
            'user_referrals': user_referrals,
            'talent_referrals': talent_referrals,
            'agency_referrals': agency_referrals,
        }
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_users_list_view(request):
    """Get list of all regular users with their stats (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    from django.db.models import Count

    users = User.objects.filter(account_type='user').annotate(
        message_reports_count=Count('message_reports_against')
    ).order_by('-date_joined')

    users_data = []
    for idx, user in enumerate(users, 1):
        users_data.append({
            'no': idx,
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'join_date': user.date_joined.isoformat(),
            'message_reports': user.message_reports_count,
        })

    return Response({
        'users': users_data,
        'total': len(users_data)
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_talents_list_view(request):
    """Get list of all talents with their stats (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    from django.db.models import Count, Q

    talents = User.objects.filter(account_type='talent').annotate(
        message_reports_count=Count('message_reports_against'),
        post_reports_count=Count('videos__reports'),
        post_suspends_count=Count('videos', filter=Q(videos__is_suspended=True))
    ).order_by('-date_joined')

    talents_data = []
    for idx, talent in enumerate(talents, 1):
        talents_data.append({
            'no': idx,
            'id': talent.id,
            'username': talent.username,
            'email': talent.email,
            'join_date': talent.date_joined.isoformat(),
            'talent_date': talent.upgraded_at.isoformat() if talent.upgraded_at else None,
            'message_reports': talent.message_reports_count,
            'post_reports': talent.post_reports_count,
            'post_suspends': talent.post_suspends_count,
            'is_suspended': talent.is_suspended,
        })

    return Response({
        'talents': talents_data,
        'total': len(talents_data)
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_agencies_list_view(request):
    """Get list of all agencies with their stats (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    from django.db.models import Count, Q

    agencies = User.objects.filter(account_type='agency').annotate(
        message_reports_count=Count('message_reports_against'),
        post_reports_count=Count('videos__reports'),
        post_suspends_count=Count('videos', filter=Q(videos__is_suspended=True))
    ).order_by('-date_joined')

    agencies_data = []
    for idx, agency in enumerate(agencies, 1):
        agencies_data.append({
            'no': idx,
            'id': agency.id,
            'username': agency.username,
            'email': agency.email,
            'join_date': agency.date_joined.isoformat(),
            'agency_date': agency.upgraded_at.isoformat() if agency.upgraded_at else None,
            'message_reports': agency.message_reports_count,
            'post_reports': agency.post_reports_count,
            'post_suspends': agency.post_suspends_count,
            'is_suspended': agency.is_suspended,
        })

    return Response({
        'agencies': agencies_data,
        'total': len(agencies_data)
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_suspended_accounts_view(request):
    """Get list of suspended accounts (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    # Filter by account type if provided
    account_type = request.query_params.get('type', None)

    suspended_users = User.objects.filter(is_suspended=True)

    if account_type and account_type in ['user', 'talent', 'agency', 'agency_talent']:
        suspended_users = suspended_users.filter(account_type=account_type)

    suspended_users = suspended_users.order_by('-suspended_date')

    suspended_data = []
    for idx, user in enumerate(suspended_users, 1):
        suspended_data.append({
            'no': idx,
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'account_type': user.account_type,
            'suspended_date': user.suspended_date.isoformat() if user.suspended_date else None,
            'suspension_note': user.suspension_note or '',
        })

    return Response({
        'suspended_accounts': suspended_data,
        'total': len(suspended_data)
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_suspended_posts_view(request):
    """Get list of all suspended posts (videos and photos) - admin only"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    # Filter by post type if provided
    post_type = request.query_params.get('type', None)

    suspended_posts = []

    # Get suspended videos
    if post_type is None or post_type == 'video':
        suspended_videos = Video.objects.filter(is_suspended=True).select_related('user').order_by('-suspended_at')
        for video in suspended_videos:
            suspended_posts.append({
                'id': video.id,
                'post_type': 'video',
                'owner_id': video.user.id,
                'owner_username': video.user.username,
                'description': video.description[:100] + '...' if len(video.description) > 100 else video.description,
                'suspended_at': video.suspended_at.isoformat() if video.suspended_at else None,
                'suspension_reason': video.suspension_reason or '',
                'video_url': video.video_url,
            })

    # Get suspended photo posts
    if post_type is None or post_type == 'photo':
        suspended_photos = PhotoPost.objects.filter(is_suspended=True).select_related('user').order_by('-suspended_at')
        for photo in suspended_photos:
            # Get the first image URL for preview
            first_image = photo.photos.order_by('order', 'id').first()
            suspended_posts.append({
                'id': photo.id,
                'post_type': 'photo',
                'owner_id': photo.user.id,
                'owner_username': photo.user.username,
                'description': photo.description[:100] + '...' if len(photo.description) > 100 else photo.description,
                'suspended_at': photo.suspended_at.isoformat() if photo.suspended_at else None,
                'suspension_reason': photo.suspension_reason or '',
                'image_url': first_image.image_url if first_image else None,
            })

    # Sort by suspended_at date descending
    suspended_posts.sort(key=lambda x: x['suspended_at'] or '', reverse=True)

    return Response({
        'suspended_posts': suspended_posts,
        'total': len(suspended_posts)
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_recent_signups_view(request):
    """Get recent signups as notifications (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    # Get recent talents and agencies (last 20)
    recent_talents = User.objects.filter(
        account_type='talent'
    ).order_by('-date_joined')[:10]

    recent_agencies = User.objects.filter(
        account_type='agency'
    ).order_by('-date_joined')[:10]

    notifications = []

    for talent in recent_talents:
        notifications.append({
            'id': f'talent_{talent.id}',
            'type': 'new_talent',
            'message': f'{talent.username} joined as a {talent.genre} creator' if talent.genre else f'{talent.username} joined as a talent',
            'timestamp': talent.date_joined.isoformat(),
            'read': True,  # Mark as read by default
        })

    for agency in recent_agencies:
        notifications.append({
            'id': f'agency_{agency.id}',
            'type': 'new_agency',
            'message': f'{agency.username} registered as an agency',
            'timestamp': agency.date_joined.isoformat(),
            'read': True,
        })

    # Sort by timestamp descending
    notifications.sort(key=lambda x: x['timestamp'], reverse=True)

    return Response({
        'notifications': notifications[:20]
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def user_notifications_view(request):
    """Get all notifications for the authenticated user"""
    notifications = Notification.objects.filter(recipient=request.user)

    # Filter by type if provided (supports comma-separated types)
    notification_type = request.query_params.get('type')
    if notification_type:
        types = [t.strip() for t in notification_type.split(',')]
        notifications = notifications.filter(notification_type__in=types)

    # Filter by category if provided (admin = all admin notification types)
    category = request.query_params.get('category')
    if category == 'admin':
        admin_types = ['admin_new_talent', 'admin_new_agency', 'admin_post_report', 'admin_message_report']
        notifications = notifications.filter(notification_type__in=admin_types)

    # Filter by read status if provided
    is_read = request.query_params.get('is_read')
    if is_read is not None:
        notifications = notifications.filter(is_read=is_read.lower() == 'true')

    serializer = NotificationSerializer(notifications, many=True)

    # Also return unread count
    unread_count = Notification.objects.filter(recipient=request.user, is_read=False).count()

    return Response({
        'notifications': serializer.data,
        'unread_count': unread_count
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def notification_detail_view(request, notification_id):
    """Get a single notification"""
    try:
        notification = Notification.objects.get(id=notification_id, recipient=request.user)
    except Notification.DoesNotExist:
        return Response({'error': 'Notification not found'}, status=status.HTTP_404_NOT_FOUND)

    serializer = NotificationSerializer(notification)
    return Response(serializer.data)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def mark_notification_read_view(request, notification_id):
    """Mark a notification as read"""
    from django.utils import timezone

    try:
        notification = Notification.objects.get(id=notification_id, recipient=request.user)
    except Notification.DoesNotExist:
        return Response({'error': 'Notification not found'}, status=status.HTTP_404_NOT_FOUND)

    notification.is_read = True
    notification.read_at = timezone.now()
    notification.save()

    serializer = NotificationSerializer(notification)
    return Response(serializer.data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_all_notifications_read_view(request):
    """Mark all notifications as read for the authenticated user"""
    from django.utils import timezone

    updated_count = Notification.objects.filter(
        recipient=request.user,
        is_read=False
    ).update(is_read=True, read_at=timezone.now())

    return Response({
        'message': f'Marked {updated_count} notifications as read',
        'updated_count': updated_count
    })


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_notification_view(request, notification_id):
    """Delete a notification"""
    try:
        notification = Notification.objects.get(id=notification_id, recipient=request.user)
    except Notification.DoesNotExist:
        return Response({'error': 'Notification not found'}, status=status.HTTP_404_NOT_FOUND)

    notification.delete()
    return Response({'message': 'Notification deleted'}, status=status.HTTP_204_NO_CONTENT)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def clear_all_notifications_view(request):
    """Delete all notifications for the authenticated user"""
    deleted_count, _ = Notification.objects.filter(recipient=request.user).delete()
    return Response({
        'message': f'Deleted {deleted_count} notifications',
        'deleted_count': deleted_count
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_suspend_post_view(request):
    """Suspend a video or photo post (admin only)"""
    from django.utils import timezone

    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    post_type = request.data.get('post_type')  # 'video' or 'photo'
    post_id = request.data.get('post_id')
    reason = request.data.get('reason', '')

    if not post_type or not post_id:
        return Response(
            {'error': 'post_type and post_id are required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if post_type not in ['video', 'photo']:
        return Response(
            {'error': 'post_type must be "video" or "photo"'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Get the post
    if post_type == 'video':
        try:
            post = Video.objects.get(id=post_id)
        except Video.DoesNotExist:
            return Response({'error': 'Video not found'}, status=status.HTTP_404_NOT_FOUND)
    else:
        try:
            post = PhotoPost.objects.get(id=post_id)
        except PhotoPost.DoesNotExist:
            return Response({'error': 'Photo post not found'}, status=status.HTTP_404_NOT_FOUND)

    # Suspend the post
    post.is_suspended = True
    post.suspended_at = timezone.now()
    post.suspension_reason = reason
    post.save()

    # Send notification to post owner
    post_type_display = 'video' if post_type == 'video' else 'photo post'
    Notification.create_notification(
        recipient=post.user,
        notification_type='post_suspended',
        message=f'Your {post_type_display} has been suspended.' + (f' Reason: {reason}' if reason else ''),
        actor=request.user,
        related_object_type=post_type,
        related_object_id=post.id,
        extra_data={'reason': reason} if reason else None
    )

    return Response({
        'message': f'{post_type.capitalize()} suspended successfully',
        'post_id': post.id,
        'post_type': post_type,
        'suspended_at': post.suspended_at.isoformat(),
        'reason': reason
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_unsuspend_post_view(request):
    """Unsuspend a video or photo post (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    post_type = request.data.get('post_type')
    post_id = request.data.get('post_id')

    if not post_type or not post_id:
        return Response(
            {'error': 'post_type and post_id are required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if post_type not in ['video', 'photo']:
        return Response(
            {'error': 'post_type must be "video" or "photo"'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Get the post
    if post_type == 'video':
        try:
            post = Video.objects.get(id=post_id)
        except Video.DoesNotExist:
            return Response({'error': 'Video not found'}, status=status.HTTP_404_NOT_FOUND)
    else:
        try:
            post = PhotoPost.objects.get(id=post_id)
        except PhotoPost.DoesNotExist:
            return Response({'error': 'Photo post not found'}, status=status.HTTP_404_NOT_FOUND)

    # Unsuspend the post
    post.is_suspended = False
    post.suspended_at = None
    post.suspension_reason = None
    post.save()

    return Response({
        'message': f'{post_type.capitalize()} unsuspended successfully',
        'post_id': post.id,
        'post_type': post_type
    })


# Account Suspension Views 

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_suspend_account_view(request):
    """Suspend a user account (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    user_id = request.data.get('user_id')
    reason = request.data.get('reason', '')

    if not user_id:
        return Response({'error': 'User ID is required'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=status.HTTP_404_NOT_FOUND)

    # Don't allow suspending admin accounts
    if user.account_type == 'admin':
        return Response({'error': 'Cannot suspend admin accounts'}, status=status.HTTP_400_BAD_REQUEST)

    # Already suspended check
    if user.is_suspended:
        return Response({'error': 'Account is already suspended'}, status=status.HTTP_400_BAD_REQUEST)

    # Suspend the account
    from django.utils import timezone
    user.is_suspended = True
    user.suspended_date = timezone.now()
    user.suspension_note = reason
    user.save()

    return Response({
        'message': 'Account suspended successfully',
        'user_id': user.id,
        'username': user.username
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_unsuspend_account_view(request):
    """Unsuspend a user account (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    user_id = request.data.get('user_id')

    if not user_id:
        return Response({'error': 'User ID is required'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=status.HTTP_404_NOT_FOUND)

    # Not suspended check
    if not user.is_suspended:
        return Response({'error': 'Account is not suspended'}, status=status.HTTP_400_BAD_REQUEST)

    # Unsuspend the account
    user.is_suspended = False
    user.suspended_date = None
    user.suspension_note = None
    user.save()

    return Response({
        'message': 'Account unsuspended successfully',
        'user_id': user.id,
        'username': user.username
    })


# --- Folder Management Views ---

class FolderListView(APIView):
    """List all folders for the current user"""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from .models import PostFolder
        from .serializers import PostFolderSerializer
        
        user = request.user
        
        # Agency talent sees folders created by their agency
        if user.account_type == 'agency_talent' and user.agency:
            folders = PostFolder.objects.filter(user=user.agency).order_by('parent_id', 'name')
        # Agency and others see their own folders
        else:
            folders = PostFolder.objects.filter(user=user).order_by('parent_id', 'name')
        
        serializer = PostFolderSerializer(folders, many=True)
        return Response(serializer.data)


class FolderCreateView(APIView):
    """Create a new folder or subfolder"""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from .models import PostFolder
        from .serializers import PostFolderSerializer

        if request.user.account_type in NO_FOLDER_ROLES:
            return Response({'error': NO_FOLDER_ERROR}, status=403)

        name = request.data.get('name', '').strip()
        parent_id = request.data.get('parent_id', None)
        privacy = request.data.get('privacy', 'public')
        
        if not name:
            return Response({'error': 'Folder name is required.'}, status=400)
        
        if len(name) > 100:
            return Response({'error': 'Folder name too long (max 100 characters).'}, status=400)
        
        if privacy not in ['public', 'private', 'hidden']:
            return Response({'error': 'Invalid privacy setting.'}, status=400)
        
        # Get parent if specified
        parent = None
        if parent_id:
            try:
                parent = PostFolder.objects.get(id=parent_id, user=request.user)
                # Don't allow subsubfolders (max 2 levels)
                if parent.parent:
                    return Response({'error': 'Cannot create subfolders more than 2 levels deep.'}, status=400)
            except PostFolder.DoesNotExist:
                return Response({'error': 'Parent folder not found.'}, status=400)
        
        # Check for duplicate names in same parent
        existing = PostFolder.objects.filter(
            user=request.user,
            name=name,
            parent=parent
        ).exists()
        
        if existing:
            parent_name = parent.name if parent else 'root'
            return Response({'error': f'A folder named "{name}" already exists in {parent_name}.'}, status=400)
        
        folder = PostFolder.objects.create(
            user=request.user,
            name=name,
            parent=parent,
            privacy=privacy
        )
        
        serializer = PostFolderSerializer(folder)
        return Response(serializer.data, status=201)


class FolderUpdateView(APIView):
    """Update folder name"""
    permission_classes = [IsAuthenticated]

    def patch(self, request, folder_id):
        from .models import PostFolder
        from .serializers import PostFolderSerializer
        
        try:
            folder = PostFolder.objects.get(id=folder_id)
        except PostFolder.DoesNotExist:
            return Response({'error': 'Folder not found.'}, status=404)
        
        # Check permissions: owner or agency managing their talent's folder
        user = request.user
        if folder.user == user:
            # Owner can update their own folder
            pass
        elif user.account_type == 'agency' and folder.user.account_type == 'agency_talent' and folder.user.agency == user:
            # Agency can update their talent's folder
            pass
        else:
            return Response({'error': 'Not authorized to update this folder'}, status=403)
        
        if folder.is_default:
            return Response({'error': 'Cannot modify default folders.'}, status=400)
        
        name = request.data.get('name', '').strip()
        if not name:
            return Response({'error': 'Folder name is required.'}, status=400)
        
        if len(name) > 100:
            return Response({'error': 'Folder name too long (max 100 characters).'}, status=400)
        
        # Check for duplicate names in same parent
        existing = PostFolder.objects.filter(
            user=folder.user,
            name=name,
            parent=folder.parent
        ).exclude(id=folder.id).exists()
        
        if existing:
            parent_name = folder.parent.name if folder.parent else 'root'
            return Response({'error': f'A folder named "{name}" already exists in {parent_name}.'}, status=400)
        
        folder.name = name
        folder.save()
        
        serializer = PostFolderSerializer(folder)
        return Response(serializer.data)


class FolderDeleteView(APIView):
    """Delete a folder"""
    permission_classes = [IsAuthenticated]

    def delete(self, request, folder_id):
        from .models import PostFolder
        
        try:
            folder = PostFolder.objects.get(id=folder_id)
        except PostFolder.DoesNotExist:
            return Response({'error': 'Folder not found.'}, status=404)
        
        # Check permissions: owner or agency managing their talent's folder
        user = request.user
        if folder.user == user:
            # Owner can delete their own folder
            pass
        elif user.account_type == 'agency' and folder.user.account_type == 'agency_talent' and folder.user.agency == user:
            # Agency can delete their talent's folder
            pass
        else:
            return Response({'error': 'Not authorized to delete this folder'}, status=403)
        
        if folder.is_default:
            return Response({'error': 'Cannot delete default folders.'}, status=400)
        
        # Check if this is a root folder (parent=None) with subfolders
        if folder.parent is None:
            subfolder_count = PostFolder.objects.filter(parent=folder).count()
            if subfolder_count > 0:
                return Response({'error': 'Cannot delete root folders that contain subfolders. Delete the subfolders first.'}, status=400)
        
        # Delete all videos and photo posts in this folder
        folder.videos.all().delete()
        folder.photo_posts.all().delete()
        
        # Delete the folder
        folder.delete()
        return Response({'message': 'Folder and its contents deleted successfully.'})


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_folder_privacy_view(request, folder_id):
    """Update privacy setting for a PostFolder"""
    from .models import PostFolder
    from .serializers import PostFolderSerializer
    
    try:
        folder = PostFolder.objects.get(id=folder_id)
    except PostFolder.DoesNotExist:
        return Response({'error': 'Folder not found.'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check permissions: owner or agency managing their talent's folder
    user = request.user
    if folder.user == user:
        # Owner can update their own folder privacy
        pass
    elif user.account_type == 'agency' and folder.user.account_type == 'agency_talent' and folder.user.agency == user:
        # Agency can update their talent's folder privacy
        pass
    else:
        return Response({'error': 'Not authorized to update this folder'}, status=status.HTTP_403_FORBIDDEN)
    
    privacy = request.data.get('privacy')
    if privacy not in ['public', 'private', 'hidden']:
        return Response({'error': 'Invalid privacy setting. Must be public, private, or hidden.'}, 
                       status=status.HTTP_400_BAD_REQUEST)
    
    folder.privacy = privacy
    folder.save()
    
    serializer = PostFolderSerializer(folder)
    return Response(serializer.data)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_subfolder_privacy_view(request, subfolder_id):
    """Update privacy setting for a Subfolder"""
    from .models import Subfolder
    from .serializers import SubfolderSerializer
    
    try:
        subfolder = Subfolder.objects.get(id=subfolder_id)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found.'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check permissions: owner or agency managing their talent's folder
    user = request.user
    if subfolder.user == user:
        # Owner can update their own subfolder privacy
        pass
    elif user.account_type == 'agency' and subfolder.user.account_type == 'agency_talent' and subfolder.user.agency == user:
        # Agency can update their talent's subfolder privacy
        pass
    else:
        return Response({'error': 'Not authorized to update this subfolder'}, status=status.HTTP_403_FORBIDDEN)
    
    privacy = request.data.get('privacy')
    if privacy not in ['public', 'private', 'hidden']:
        return Response({'error': 'Invalid privacy setting. Must be public, private, or hidden.'}, 
                       status=status.HTTP_400_BAD_REQUEST)
    
    subfolder.privacy = privacy
    subfolder.privacy_type = privacy  # Keep old field in sync for now
    subfolder.save()
    
    serializer = SubfolderSerializer(subfolder)
    return Response(serializer.data)


# Admin Password Change

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_change_password_view(request):
    """Allow admin to change their password"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    current_password = request.data.get('current_password', '')
    new_password = request.data.get('new_password', '')
    confirm_password = request.data.get('confirm_password', '')

    # Validate inputs
    if not current_password or not new_password or not confirm_password:
        return Response(
            {'error': 'All fields are required'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if new_password != confirm_password:
        return Response(
            {'error': 'New passwords do not match'},
            status=status.HTTP_400_BAD_REQUEST
        )

    if len(new_password) < 6:
        return Response(
            {'error': 'Password must be at least 6 characters'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check current password
    if not request.user.check_password(current_password):
        return Response(
            {'error': 'Current password is incorrect'},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Set new password
    request.user.set_password(new_password)
    request.user.save()

    return Response({'message': 'Password changed successfully'})


# Profile Access Views
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def request_profile_access_view(request):
    """Request access to view a private profile"""
    username = request.data.get('username')
    message = request.data.get('message', '')

    if not username:
        return Response({'error': 'username is required'}, status=400)

    try:
        profile_owner = User.objects.get(username=username)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=404)

    if profile_owner == request.user:
        return Response({'error': 'You cannot request access to your own profile'}, status=400)

    # Check if profile is public (no need to request)
    if profile_owner.privacy_setting == 'public':
        return Response({'error': 'This profile is public, no access request needed'}, status=400)

    # Check if already has access
    if ProfileAccess.objects.filter(profile_owner=profile_owner, granted_to=request.user).exists():
        return Response({'error': 'You already have access to this profile'}, status=400)

    # Check if already requested
    existing_request = ProfileAccessRequest.objects.filter(profile_owner=profile_owner, requester=request.user).first()
    if existing_request:
        if existing_request.status == 'pending':
            return Response({'error': 'You already have a pending request'}, status=400)
        elif existing_request.status == 'denied':
            # Allow re-request if previously denied
            existing_request.status = 'pending'
            existing_request.message = message
            existing_request.save()
            return Response({
                'message': 'Access request re-submitted',
                'request': ProfileAccessRequestSerializer(existing_request).data
            })

    # Create new request
    access_request = ProfileAccessRequest.objects.create(
        profile_owner=profile_owner,
        requester=request.user,
        message=message
    )

    # Create notification for the profile owner
    Notification.create_notification(
        recipient=profile_owner,
        notification_type='profile_access_request',
        message=f'{request.user.username} requested access to view your profile',
        actor=request.user,
        related_object_type='profile_access_request',
        related_object_id=access_request.id
    )

    return Response({
        'message': f'Access request sent to {profile_owner.username}',
        'request': ProfileAccessRequestSerializer(access_request).data
    }, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_profile_access_requests_view(request):
    """Get all pending access requests for user's profile (as owner)"""
    requests = ProfileAccessRequest.objects.filter(profile_owner=request.user, status='pending')
    return Response({
        'requests': ProfileAccessRequestSerializer(requests, many=True).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def respond_to_profile_access_request_view(request, request_id):
    """Approve or deny a profile access request"""
    action = request.data.get('action')

    if action not in ['approve', 'deny']:
        return Response({'error': 'action must be "approve" or "deny"'}, status=400)

    try:
        access_request = ProfileAccessRequest.objects.get(id=request_id, profile_owner=request.user)
    except ProfileAccessRequest.DoesNotExist:
        return Response({'error': 'Access request not found'}, status=404)

    if access_request.status != 'pending':
        return Response({'error': f'Request already {access_request.status}'}, status=400)

    if action == 'approve':
        access_request.status = 'approved'
        access_request.save()
        ProfileAccess.objects.get_or_create(
            profile_owner=request.user,
            granted_to=access_request.requester
        )
        # Notify requester that access was granted
        Notification.create_notification(
            recipient=access_request.requester,
            notification_type='profile_access_granted',
            message=f'{request.user.username} approved your profile access request',
            actor=request.user,
            related_object_type='profile_access',
            related_object_id=access_request.id
        )
        return Response({'message': f'Access granted to {access_request.requester.username}'})
    else:
        access_request.status = 'denied'
        access_request.save()
        # Notify requester that access was denied
        Notification.create_notification(
            recipient=access_request.requester,
            notification_type='profile_access_denied',
            message=f'{request.user.username} denied your profile access request',
            actor=request.user,
            related_object_type='profile_access_request',
            related_object_id=access_request.id
        )
        return Response({'message': 'Access request denied'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def profile_access_list_view(request):
    """Get list of users who have access to view current user's profile"""
    access_list = ProfileAccess.objects.filter(profile_owner=request.user)
    return Response({
        'access_list': ProfileAccessSerializer(access_list, many=True).data
    })


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def revoke_profile_access_view(request, user_id):
    """Revoke a user's access to view current user's profile"""
    try:
        access = ProfileAccess.objects.get(profile_owner=request.user, granted_to_id=user_id)
        access.delete()
        # Also delete any existing access request
        ProfileAccessRequest.objects.filter(profile_owner=request.user, requester_id=user_id).delete()
        return Response({'message': 'Access revoked successfully'})
    except ProfileAccess.DoesNotExist:
        return Response({'error': 'Access not found'}, status=404)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_profile_access_view(request, username):
    """Check if current user has access to view another user's profile"""
    try:
        profile_owner = User.objects.get(username=username)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=404)

    # Owner always has access to their own profile
    if profile_owner == request.user:
        return Response({'has_access': True, 'is_owner': True})

    # Check if public profile
    if profile_owner.privacy_setting == 'public':
        return Response({'has_access': True, 'is_public': True})

    # Check if hidden profile - accessible via direct link but not in search
    if profile_owner.privacy_setting == 'hidden':
        return Response({'has_access': True, 'is_hidden': True})

    # For private profiles, check if granted access
    has_access = ProfileAccess.objects.filter(profile_owner=profile_owner, granted_to=request.user).exists()

    # Check for pending request
    pending_request = ProfileAccessRequest.objects.filter(
        profile_owner=profile_owner, requester=request.user, status='pending'
    ).exists()

    # Check if denied
    denied_request = ProfileAccessRequest.objects.filter(
        profile_owner=profile_owner, requester=request.user, status='denied'
    ).exists()

    return Response({
        'has_access': has_access,
        'is_private': True,
        'pending_request': pending_request,
        'denied_request': denied_request
    })


@api_view(['GET'])
def search_accounts_view(request):
    """
    Search for user accounts by username.
    Query params:
    - q: search query (@ prefix is stripped automatically)
    - limit: max results (default 20)
    """
    query = request.GET.get('q', '').strip()
    limit = min(int(request.GET.get('limit', 20)), 50)  # Max 50 results

    if not query:
        return Response({'accounts': [], 'query': ''})

    # Strip @ prefix if present
    if query.startswith('@'):
        query = query[1:]

    if not query:
        return Response({'accounts': [], 'query': ''})

    # Search for accounts (talents, agencies, users) - exclude admins, suspended, and hidden profiles
    accounts = User.objects.filter(
        username__icontains=query,
    ).exclude(
        account_type='admin'
    ).exclude(
        is_suspended=True
    ).exclude(
        privacy_setting='hidden'  # Hidden profiles are not discoverable in search
    ).order_by('username')[:limit]

    print(f"Search query: {query}, Found {accounts.count()} accounts")

    results = []
    for account in accounts:
        results.append({
            'id': account.id,
            'username': account.username,
            'account_type': account.account_type,
            'account_type_display': dict(User.ACCOUNT_TYPE_CHOICES).get(account.account_type, account.account_type),
            'bio': account.bio[:100] if account.bio else None,
            'genre': account.genre if account.genre else None,
            'is_private': account.privacy_setting == 'private',
            'is_hidden': account.privacy_setting == 'hidden',
            'profile_picture': account.profile_picture if account.profile_picture else None,
        })

    return Response({
        'accounts': results,
        'query': query,
        'count': len(results)
    })


@api_view(['GET'])
def search_posts_view(request):
    """
    Search for posts (videos and photos) by description.
    Query params:
    - q: search query (# prefix searches hashtags in description)
    - limit: max results (default 20)
    - type: 'all', 'videos', 'photos' (default 'all')
    """
    query = request.GET.get('q', '').strip()
    post_type = request.GET.get('type', 'all')
    limit = min(int(request.GET.get('limit', 20)), 50)  # Max 50 results

    if not query:
        return Response({'posts': [], 'query': ''})

    # Check if searching for hashtag
    is_hashtag_search = query.startswith('#')
    if is_hashtag_search:
        query = query[1:]  # Remove # prefix

    if not query:
        return Response({'posts': [], 'query': ''})

    results = []

    # Search videos
    if post_type in ['all', 'videos']:
        video_query = Video.objects.filter(
            is_suspended=False,
            approval_status='approved',
            privacy='public',
            user__is_active=True,
            user__is_suspended=False
        ).exclude(
            user__account_type='admin'
        ).exclude(
            user__privacy_setting='hidden'  # Exclude posts from hidden profiles
        )

        if is_hashtag_search:
            # Search for hashtag pattern in description
            video_query = video_query.filter(description__icontains=f'#{query}')
        else:
            video_query = video_query.filter(description__icontains=query)

        videos = video_query.select_related('user').order_by('-created_at')[:limit]

        for video in videos:
            results.append({
                'id': video.id,
                'type': 'video',
                'description': video.description[:150] if video.description else '',
                'video_url': video.video_url,
                'thumbnail_url': getattr(video, 'thumbnail_url', None),
                'created_at': video.created_at.isoformat(),
                'user': {
                    'id': video.user.id,
                    'username': video.user.username,
                }
            })

    # Search photo posts
    if post_type in ['all', 'photos']:
        photo_query = PhotoPost.objects.filter(
            is_suspended=False,
            approval_status='approved',
            privacy='public',
            user__is_active=True,
            user__is_suspended=False
        ).exclude(
            user__account_type='admin'
        ).exclude(
            user__privacy_setting='hidden'  # Exclude posts from hidden profiles
        )

        if is_hashtag_search:
            photo_query = photo_query.filter(description__icontains=f'#{query}')
        else:
            photo_query = photo_query.filter(description__icontains=query)

        photos = photo_query.select_related('user').prefetch_related('photos').order_by('-created_at')[:limit]

        for photo_post in photos:
            first_photo = photo_post.photos.first()
            results.append({
                'id': photo_post.id,
                'type': 'photo',
                'description': photo_post.description[:150] if photo_post.description else '',
                'thumbnail_url': first_photo.image_url if first_photo else None,
                'photo_count': photo_post.photos.count(),
                'created_at': photo_post.created_at.isoformat(),
                'user': {
                    'id': photo_post.user.id,
                    'username': photo_post.user.username,
                }
            })

    # Sort combined results by created_at
    results.sort(key=lambda x: x['created_at'], reverse=True)
    results = results[:limit]

    return Response({
        'posts': results,
        'query': query,
        'count': len(results),
        'is_hashtag_search': is_hashtag_search
    })


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def upgrade_account_view(request):
    """Legacy no-op — role changes must go through Stripe Checkout.

    Historically this endpoint flipped account_type synchronously, which let
    unpaid clients grant themselves paid roles. It's kept here so any old
    client still hitting `/auth/account/upgrade/` gets a clear 410 pointing at
    the payment flow rather than silently succeeding.
    """
    return Response({
        'error': (
            'This endpoint is retired. Paid roles are granted only after a '
            'successful Stripe payment. Start a checkout session via '
            'POST /auth/payments/create-checkout-session/ instead.'
        ),
        'next': '/auth/payments/create-checkout-session/',
    }, status=status.HTTP_410_GONE)


# ===== Stripe Payment Views =====

import stripe
from django.conf import settings
from django.http import HttpResponse

stripe.api_key = settings.STRIPE_SECRET_KEY

# Roles limited to one account per email (see User.Meta.constraints). Agency
# is deliberately absent so any account can buy an Agency plan.
EMAIL_UNIQUE_PAID_ROLES = ('talent', 'agency_talent')


def _email_role_taken(user, role):
    """True if another account with this user's email already holds `role`."""
    if role not in EMAIL_UNIQUE_PAID_ROLES:
        return False
    return User.objects.filter(
        email__iexact=user.email, account_type=role,
    ).exclude(pk=user.pk).exists()


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_checkout_session_view(request):
    """Create a Stripe Checkout Session for a subscription plan.

    Body:
        account_type : 'talent' | 'agency' | 'agency_talent'   (desired role)
        agency_tier  : 'tier1' | 'tier2'                       (required when account_type='agency')
        embedded     : true for Embedded Checkout inside the website; otherwise
                       a hosted page to redirect to (used by the mobile app)

    Any authenticated user (including plain `user` accounts) can hit this — the
    account_type flip happens in `handle_checkout_session_completed` AFTER
    payment succeeds. If body params are omitted, we fall back to the caller's
    current role/tier so already-subscribed users can create a portal-style
    "update payment method" session for their existing plan.
    """
    user = request.user

    # Desired plan — from body if the client provided it, otherwise infer from
    # the current account for renewals / payment-method updates.
    desired_role = (request.data.get('account_type') or user.account_type or '').strip().lower()
    desired_tier = (request.data.get('agency_tier') or (user.agency_tier or '')).strip().lower() or None

    if desired_role not in ('talent', 'agency', 'agency_talent'):
        return Response({
            'error': 'Choose a plan: talent, agency, or agency_talent.'
        }, status=status.HTTP_400_BAD_REQUEST)
    if desired_role == 'agency' and desired_tier not in ('tier1', 'tier2'):
        return Response({
            'error': 'Agency plans require a tier (tier1 or tier2).'
        }, status=status.HTTP_400_BAD_REQUEST)

    # Reject checkouts that couldn't ever succeed — someone else with this
    # email already claims the target role. Better to fail here than after
    # the customer types their card in.
    if desired_role != user.account_type and _email_role_taken(user, desired_role):
        return Response({
            'error': (
                f'Another account with this email is already a {desired_role}. '
                'Please sign in to that account instead, or use a different email.'
            )
        }, status=status.HTTP_409_CONFLICT)

    try:
        # Compute price from the DESIRED plan, not the caller's current role.
        if desired_role in ('talent', 'agency_talent'):
            price_amount = 1099  # $10.99 CAD
            subscription_name = 'Talent Subscription'
        elif desired_tier == 'tier1':
            price_amount = 3999  # $39.99 CAD
            subscription_name = 'Agency Subscription - Tier 1'
        else:  # agency + tier2
            price_amount = 6999  # $69.99 CAD
            subscription_name = 'Agency Subscription - Tier 2'

        # Create or retrieve Stripe customer
        if user.stripe_customer_id:
            customer_id = user.stripe_customer_id
        else:
            customer = stripe.Customer.create(
                email=user.email,
                metadata={
                    'user_id': user.id,
                    'username': user.username,
                    'account_type': user.account_type,
                }
            )
            user.stripe_customer_id = customer.id
            user.save()
            customer_id = customer.id

        # Get the frontend URL for success/cancel redirects. Prefer the
        # request Origin (matches whatever domain the user is on), fall back
        # to settings.FRONTEND_URL so server-to-server retries still work.
        frontend_url = request.headers.get('Origin') or getattr(settings, 'FRONTEND_URL', '') or 'http://localhost:5173'

        embedded = request.data.get('embedded') is True
        checkout_mode = (
            {'ui_mode': 'embedded', 'redirect_on_completion': 'never'} if embedded
            else {'success_url': f'{frontend_url}/?payment=success', 'cancel_url': f'{frontend_url}/?payment=canceled'}
        )

        # Create Checkout Session. `desired_role` + `desired_tier` in metadata
        # is what the webhook uses to promote the account after payment.
        checkout_session = stripe.checkout.Session.create(
            customer=customer_id,
            payment_method_types=['card'],
            line_items=[{
                'price_data': {
                    'currency': 'cad',
                    'product_data': {
                        'name': subscription_name,
                        'description': f'Monthly subscription for {user.username}',
                    },
                    'unit_amount': price_amount,
                    'recurring': {'interval': 'month'},
                },
                'quantity': 1,
            }],
            mode='subscription',
            **checkout_mode,
            metadata={
                'user_id': user.id,
                'desired_role': desired_role,
                'desired_tier': desired_tier or '',
            }
        )

        return Response({
            'checkout_url': checkout_session.url,
            'session_id': checkout_session.id,
            'client_secret': checkout_session.client_secret,
            'publishable_key': settings.STRIPE_PUBLIC_KEY,
        }, status=status.HTTP_200_OK)

    except Exception as e:
        return Response({
            'error': f'Failed to create checkout session: {str(e)}'
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def confirm_checkout_session_view(request):
    """Apply a finished Embedded Checkout right away instead of waiting for the webhook.

    Stripe is asked for the session's real state, so the client can't fake a
    payment. Running this and the webhook for the same session is harmless.
    Body: { "session_id": "cs_..." }
    """
    session_id = request.data.get('session_id') or ''
    try:
        session = stripe.checkout.Session.retrieve(session_id)
    except stripe.error.StripeError:
        return Response({'error': 'Checkout session not found.'}, status=status.HTTP_404_NOT_FOUND)
    if str((session.get('metadata') or {}).get('user_id')) != str(request.user.id):
        return Response({'error': 'Checkout session not found.'}, status=status.HTTP_404_NOT_FOUND)
    if session.get('status') != 'complete':
        return Response({'error': 'Payment is not complete.'}, status=status.HTTP_409_CONFLICT)

    try:
        handle_checkout_session_completed(session)
    except stripe.error.StripeError:
        logger.exception('Could not confirm checkout session %s', session_id)
        return Response({'error': 'Could not confirm with Stripe yet.'}, status=status.HTTP_502_BAD_GATEWAY)
    return Response({'message': 'Subscription activated.'}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def cancel_subscription_view(request):
    """Cancel a user's Stripe subscription"""
    user = request.user
    
    if not user.stripe_subscription_id:
        return Response({
            'error': 'No active subscription found.'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        # Cancel the subscription at period end
        subscription = stripe.Subscription.modify(
            user.stripe_subscription_id,
            cancel_at_period_end=True
        )
        
        return Response({
            'message': 'Subscription will be canceled at the end of the current billing period.',
            'cancel_at': subscription.cancel_at
        }, status=status.HTTP_200_OK)
        
    except Exception as e:
        return Response({
            'error': f'Failed to cancel subscription: {str(e)}'
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@csrf_exempt
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_subscription_status_view(request):
    """Get the current subscription status from Stripe"""
    user = request.user
    
    if not user.stripe_subscription_id:
        return Response({
            'status': 'none',
            'message': 'No subscription found'
        }, status=status.HTTP_200_OK)
    
    try:
        subscription = stripe.Subscription.retrieve(user.stripe_subscription_id)
        
        return Response({
            'status': subscription.status,
            'current_period_end': subscription.current_period_end,
            'cancel_at_period_end': subscription.cancel_at_period_end,
            'canceled_at': subscription.canceled_at,
        }, status=status.HTTP_200_OK)
        
    except Exception as e:
        return Response({
            'error': f'Failed to retrieve subscription: {str(e)}'
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def stripe_webhook_view(request):
    """Handle Stripe webhook events"""
    payload = request.body
    sig_header = request.META.get('HTTP_STRIPE_SIGNATURE')
    webhook_secret = settings.STRIPE_WEBHOOK_SECRET
    
    if not webhook_secret:
        # If no webhook secret is set, we can't verify the webhook
        # In development, you might want to skip verification
        return HttpResponse(status=400)
    
    try:
        event = stripe.Webhook.construct_event(
            payload, sig_header, webhook_secret
        )
    except ValueError:
        # Invalid payload
        return HttpResponse(status=400)
    except stripe.error.SignatureVerificationError:
        # Invalid signature
        return HttpResponse(status=400)
    
    # Handle the event
    if event['type'] == 'checkout.session.completed':
        session = event['data']['object']
        handle_checkout_session_completed(session)
        
    elif event['type'] == 'customer.subscription.updated':
        subscription = event['data']['object']
        handle_subscription_updated(subscription)
        
    elif event['type'] == 'customer.subscription.deleted':
        subscription = event['data']['object']
        handle_subscription_deleted(subscription)
        
    elif event['type'] == 'invoice.payment_succeeded':
        invoice = event['data']['object']
        handle_invoice_payment_succeeded(invoice)
        
    elif event['type'] == 'invoice.payment_failed':
        invoice = event['data']['object']
        handle_invoice_payment_failed(invoice)
    
    return HttpResponse(status=200)


def handle_checkout_session_completed(session):
    """Payment succeeded — record the subscription and promote the account.

    The metadata carried through Stripe from `create_checkout_session_view` is
    the source of truth for which role the user paid for. We only flip
    account_type here (never at plan-select time) so unpaid pickers can't
    grant themselves talent / agency access.
    """
    metadata = session.get('metadata') or {}
    user_id = metadata.get('user_id')
    desired_role = (metadata.get('desired_role') or '').strip().lower()
    desired_tier = (metadata.get('desired_tier') or '').strip().lower() or None
    if not user_id:
        return

    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return

    # Only a live subscription may grant a plan: an old session (re-delivered
    # webhook or replayed confirm) must not re-activate one that has ended or
    # cancel the current one. A failed read raises, so the webhook returns 500
    # and Stripe retries it.
    subscription_id = session.get('subscription')
    if not subscription_id:
        return
    subscription = stripe.Subscription.retrieve(subscription_id)
    if subscription.status not in ('active', 'trialing'):
        logger.warning('Ignoring checkout session for %s subscription %s', subscription.status, subscription_id)
        return

    # Plan switch: if the user already had a different active Stripe
    # subscription, cancel it immediately so they aren't double-billed.
    previous_sub_id = user.stripe_subscription_id
    if previous_sub_id and previous_sub_id != subscription_id:
        try:
            stripe.Subscription.cancel(previous_sub_id)
        except Exception:  # noqa: BLE001 — old sub may already be gone / canceled
            logger.exception(
                'Failed to cancel previous subscription %s for user_id=%s during plan switch',
                previous_sub_id, user_id,
            )

    # Record the Stripe-side subscription state so the app can display it.
    user.stripe_subscription_id = subscription_id
    user.subscription_status = subscription.status
    user.subscription_current_period_end = timezone.datetime.fromtimestamp(
        subscription.current_period_end, tz=timezone.utc
    )

    # Now that money moved, promote the account to the paid role. Also handles
    # tier switches within the agency plan (tier1 <-> tier2), which the outer
    # role check alone would miss. Defensive conflict check mirrors the
    # pre-checkout guard so a race on the email constraint can't 500 the
    # webhook.
    role_change = desired_role in ('talent', 'agency', 'agency_talent') and user.account_type != desired_role
    tier_change = (
        desired_role == 'agency'
        and user.account_type == 'agency'
        and desired_tier in ('tier1', 'tier2')
        and user.agency_tier != desired_tier
    )
    if role_change or tier_change:
        collides = role_change and _email_role_taken(user, desired_role)
        if not collides:
            if role_change:
                user.account_type = desired_role
            if desired_role == 'agency':
                if desired_tier in ('tier1', 'tier2'):
                    user.agency_tier = desired_tier
                if not user.agency_invite_code:
                    user.agency_invite_code = uuid.uuid4().hex[:32]
            else:
                user.agency_tier = None
            if not user.talent_date and desired_role in ('talent', 'agency_talent'):
                user.talent_date = timezone.now()
            if not user.agency_date and desired_role == 'agency':
                user.agency_date = timezone.now()

    if not user.upgraded_at:
        user.upgraded_at = timezone.now()

    user.save()


def _invoice_subscription_id(invoice):
    """An invoice's subscription: newer Stripe API versions nest it under `parent`."""
    details = (invoice.get('parent') or {}).get('subscription_details') or {}
    return invoice.get('subscription') or details.get('subscription')


def _subscription_period_end(subscription):
    """A subscription's period end: newer Stripe API versions keep it on its items."""
    items = (subscription.get('items') or {}).get('data') or [{}]
    return subscription.get('current_period_end') or items[0].get('current_period_end')


def _matches_current_subscription(user, subscription_id):
    """Only process webhook events for the user's *current* Stripe subscription.

    During a plan switch we cancel the old sub, which makes Stripe fire
    `customer.subscription.deleted` / `.updated` for it. Without this guard
    those events would clobber the fresh subscription state we just wrote.
    """
    return bool(subscription_id) and user.stripe_subscription_id == subscription_id


def handle_subscription_updated(subscription):
    """Handle subscription updates — only for the user's current subscription."""
    customer_id = subscription['customer']
    subscription_id = subscription.get('id')
    try:
        user = User.objects.get(stripe_customer_id=customer_id)
    except User.DoesNotExist:
        return
    if not _matches_current_subscription(user, subscription_id):
        return  # stale event for a swapped-out subscription — ignore
    user.subscription_status = subscription['status']
    period_end = _subscription_period_end(subscription)
    if period_end:
        user.subscription_current_period_end = timezone.datetime.fromtimestamp(period_end, tz=timezone.utc)
    user.save()


def handle_subscription_deleted(subscription):
    """Handle subscription deletion.

    Only downgrades the account when the deleted subscription is the user's
    current one — otherwise this fires during a plan switch (old sub being
    torn down) and would wipe out the freshly-purchased new sub.
    """
    customer_id = subscription['customer']
    subscription_id = subscription.get('id')
    try:
        user = User.objects.get(stripe_customer_id=customer_id)
    except User.DoesNotExist:
        return
    if not _matches_current_subscription(user, subscription_id):
        return  # old subscription being cleaned up during a plan switch
    user.stripe_subscription_id = None
    user.subscription_status = 'canceled'
    user.subscription_current_period_end = None
    # Truly out of coverage — revert paid role back to plain user so the
    # plan picker reappears on their next Subscription page visit.
    if user.account_type in ('talent', 'agency', 'agency_talent'):
        user.account_type = 'user'
        user.agency_tier = None
    user.save()


def handle_invoice_payment_succeeded(invoice):
    """Handle successful invoice payment for the current subscription."""
    customer_id = invoice['customer']
    invoice_sub_id = _invoice_subscription_id(invoice)
    try:
        user = User.objects.get(stripe_customer_id=customer_id)
    except User.DoesNotExist:
        return
    if not _matches_current_subscription(user, invoice_sub_id):
        return
    subscription = stripe.Subscription.retrieve(user.stripe_subscription_id)
    user.subscription_status = subscription.status
    user.subscription_current_period_end = timezone.datetime.fromtimestamp(
        subscription.current_period_end, tz=timezone.utc
    )
    user.save()


def handle_invoice_payment_failed(invoice):
    """Mark past_due only when the invoice belongs to the current subscription."""
    customer_id = invoice['customer']
    invoice_sub_id = _invoice_subscription_id(invoice)
    try:
        user = User.objects.get(stripe_customer_id=customer_id)
    except User.DoesNotExist:
        return
    if not _matches_current_subscription(user, invoice_sub_id):
        return
    user.subscription_status = 'past_due'
    user.save()


# ============================================
# Agency Talent Management Views
# ============================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def agency_talents_list_view(request):
    """
    Get list of all agency talents under the current agency.
    Only accessible by agency accounts.
    """
    user = request.user

    if user.account_type != 'agency':
        return Response({'error': 'Only agency accounts can access this endpoint'}, status=403)

    agency_talents = User.objects.filter(
        account_type='agency_talent',
        agency=user
    ).order_by('username')

    talents = []
    for talent in agency_talents:
        # Count videos and photos
        video_count = Video.objects.filter(user=talent).count()
        photo_count = PhotoPost.objects.filter(user=talent).count()

        talents.append({
            'id': talent.id,
            'username': talent.username,
            'email': talent.email,
            'bio': talent.bio,
            'genre': talent.genre,
            'privacy_setting': talent.privacy_setting,
            'created_at': talent.created_at.isoformat(),
            'video_count': video_count,
            'photo_count': photo_count,
            'total_posts': video_count + photo_count,
        })

    return Response({
        'agency_talents': talents,
        'count': len(talents)
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def agency_talent_content_view(request, talent_id):
    """
    Get content (folders and posts) for a specific agency talent.
    Only accessible by the agency that owns the talent.
    """
    user = request.user

    if user.account_type != 'agency':
        return Response({'error': 'Only agency accounts can access this endpoint'}, status=403)

    try:
        talent = User.objects.get(id=talent_id, account_type='agency_talent', agency=user)
    except User.DoesNotExist:
        return Response({'error': 'Agency talent not found or not under your agency'}, status=404)

    # Get subfolders for this talent
    public_subfolders = Subfolder.objects.filter(user=talent, privacy_type='public')
    private_subfolders = Subfolder.objects.filter(user=talent, privacy_type='private')
    hidden_subfolders = Subfolder.objects.filter(user=talent, privacy_type='hidden')

    # Grab ALL of the talent's videos/photos regardless of which subfolder they
    # belong to. Folder-required uploads mean posts always sit inside a
    # subfolder now, and the frontend's Posts view is a flat grid across
    # everything the talent has posted. Subfolders themselves are still
    # returned separately below for the Folders view to enumerate.
    public_videos = Video.objects.filter(user=talent, privacy='public')
    private_videos = Video.objects.filter(user=talent, privacy='private')
    hidden_videos = Video.objects.filter(user=talent, privacy='hidden')
    public_photos = PhotoPost.objects.filter(user=talent, privacy='public')
    private_photos = PhotoPost.objects.filter(user=talent, privacy='private')
    hidden_photos = PhotoPost.objects.filter(user=talent, privacy='hidden')

    def serialize_subfolder(sf):
        return {
            'id': sf.id,
            'name': sf.name,
            'privacy_type': sf.privacy_type,
            'video_count': sf.videos.count(),
            'photo_post_count': sf.photo_posts.count(),
            'created_at': sf.created_at.isoformat(),
        }

    def serialize_video(v):
        return {
            'id': v.id,
            'video_url': v.video_url,
            'stream_url': v.stream_url,
            'description': v.description,
            'privacy': v.privacy,
            'created_at': v.created_at.isoformat(),
        }

    def serialize_photo(p):
        return {
            'id': p.id,
            'description': p.description,
            'privacy': p.privacy,
            'created_at': p.created_at.isoformat(),
            # First item only — matches the flat grid render. Include media_type
            # so the frontend knows whether to render <img> or <video>.
            'images': [
                {'id': img.id, 'image_url': img.image_url, 'media_type': img.media_type}
                for img in p.photos.all()[:1]
            ],
        }

    return Response({
        'talent': {
            'id': talent.id,
            'username': talent.username,
            'privacy_setting': talent.privacy_setting,
        },
        'public': {
            'subfolders': [serialize_subfolder(sf) for sf in public_subfolders],
            'videos': [serialize_video(v) for v in public_videos],
            'photo_posts': [serialize_photo(p) for p in public_photos],
        },
        'private': {
            'subfolders': [serialize_subfolder(sf) for sf in private_subfolders],
            'videos': [serialize_video(v) for v in private_videos],
            'photo_posts': [serialize_photo(p) for p in private_photos],
        },
        'hidden': {
            'subfolders': [serialize_subfolder(sf) for sf in hidden_subfolders],
            'videos': [serialize_video(v) for v in hidden_videos],
            'photo_posts': [serialize_photo(p) for p in hidden_photos],
        }
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def agency_update_talent_privacy_view(request, talent_id):
    """
    Update the privacy setting for an agency talent's profile.
    Only accessible by the agency that owns the talent.
    """
    user = request.user

    if user.account_type != 'agency':
        return Response({'error': 'Only agency accounts can access this endpoint'}, status=403)

    try:
        talent = User.objects.get(id=talent_id, account_type='agency_talent', agency=user)
    except User.DoesNotExist:
        return Response({'error': 'Agency talent not found or not under your agency'}, status=404)

    new_setting = request.data.get('privacy_setting')

    # Agency talents can only be public or hidden (not private)
    if new_setting not in ['public', 'hidden']:
        return Response({'error': 'Agency talents can only have public or hidden privacy'}, status=400)

    talent.privacy_setting = new_setting
    talent.save()

    return Response({
        'message': f'Privacy updated to {new_setting}',
        'privacy_setting': talent.privacy_setting
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def agency_update_talent_subfolder_privacy_view(request, talent_id, subfolder_id):
    """
    Update the privacy setting for a subfolder belonging to an agency talent.
    Only accessible by the agency that owns the talent.
    """
    user = request.user

    if user.account_type != 'agency':
        return Response({'error': 'Only agency accounts can access this endpoint'}, status=403)

    try:
        talent = User.objects.get(id=talent_id, account_type='agency_talent', agency=user)
    except User.DoesNotExist:
        return Response({'error': 'Agency talent not found or not under your agency'}, status=404)

    try:
        subfolder = Subfolder.objects.get(id=subfolder_id, user=talent)
    except Subfolder.DoesNotExist:
        return Response({'error': 'Subfolder not found'}, status=404)

    new_privacy = request.data.get('privacy_type')

    if new_privacy not in ['public', 'private', 'hidden']:
        return Response({'error': 'Invalid privacy type'}, status=400)

    subfolder.privacy_type = new_privacy
    subfolder.save()

    return Response({
        'message': f'Subfolder privacy updated to {new_privacy}',
        'subfolder': {
            'id': subfolder.id,
            'name': subfolder.name,
            'privacy_type': subfolder.privacy_type
        }
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def agency_create_talent_subfolder_view(request, talent_id):
    """
    Create a subfolder for an agency talent.
    Only accessible by the agency that owns the talent.
    """
    user = request.user

    if user.account_type != 'agency':
        return Response({'error': 'Only agency accounts can access this endpoint'}, status=403)

    try:
        talent = User.objects.get(id=talent_id, account_type='agency_talent', agency=user)
    except User.DoesNotExist:
        return Response({'error': 'Agency talent not found or not under your agency'}, status=404)

    name = request.data.get('name', '').strip()
    description = request.data.get('description', '').strip()
    privacy_type = request.data.get('privacy_type', 'public')

    if not name:
        return Response({'error': 'Subfolder name is required'}, status=400)

    if privacy_type not in ['public', 'private', 'hidden']:
        return Response({'error': 'privacy_type must be public, private, or hidden'}, status=400)

    # Check for duplicate name within same privacy type for this talent
    if Subfolder.objects.filter(user=talent, name=name, privacy_type=privacy_type).exists():
        return Response({'error': f'A subfolder with this name already exists in the talent\'s {privacy_type} section'}, status=400)

    # Create the subfolder for the talent
    subfolder = Subfolder.objects.create(
        user=talent,
        name=name,
        description=description,
        privacy_type=privacy_type
    )

    return Response({
        'message': 'Subfolder created successfully',
        'subfolder': {
            'id': subfolder.id,
            'name': subfolder.name,
            'description': subfolder.description,
            'privacy_type': subfolder.privacy_type,
            'video_count': 0,
            'photo_post_count': 0,
            'created_at': subfolder.created_at.isoformat(),
        }
    }, status=201)


# ---------------------------------------------------------------------------
# Super Admin views
# ---------------------------------------------------------------------------

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def superadmin_list_admins_view(request):
    """List all admin and superadmin accounts."""
    if not _is_super_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    admins = User.objects.filter(
        account_type__in=['admin', 'superadmin']
    ).order_by('date_joined').values(
        'id', 'username', 'email', 'account_type', 'is_active', 'date_joined'
    )
    return Response({'admins': list(admins)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def superadmin_create_admin_view(request):
    """Create a new admin account directly (no email verification needed)."""
    if not _is_super_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    username = request.data.get('username', '').strip()
    email = request.data.get('email', '').strip()
    password = request.data.get('password', '')

    if not username or not email or not password:
        return Response({'error': 'username, email, and password are required.'}, status=400)

    if User.objects.filter(username=username).exists():
        return Response({'error': 'Username already taken.'}, status=400)

    if len(password) < 8:
        return Response({'error': 'Password must be at least 8 characters.'}, status=400)

    admin = User.objects.create_user(
        username=username,
        email=email,
        password=password,
        account_type='admin',
        is_active=True,
    )
    admin.is_email_verified = True
    admin.save(update_fields=['is_email_verified'])

    return Response({
        'message': f'Admin "{username}" created successfully.',
        'admin': {
            'id': admin.id,
            'username': admin.username,
            'email': admin.email,
            'account_type': admin.account_type,
            'date_joined': admin.date_joined,
        }
    }, status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def superadmin_delete_admin_view(request, user_id):
    """Deactivate an admin account. Cannot delete yourself or another superadmin."""
    if not _is_super_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    if request.user.id == user_id:
        return Response({'error': 'You cannot delete your own account.'}, status=400)

    try:
        target = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({'error': 'Admin not found.'}, status=404)

    if target.account_type == 'superadmin':
        return Response({'error': 'Cannot delete another super admin.'}, status=403)

    if target.account_type not in ('admin', 'superadmin'):
        return Response({'error': 'Target is not an admin account.'}, status=400)

    target.is_active = False
    target.save(update_fields=['is_active'])
    return Response({'message': f'Admin "{target.username}" has been deactivated.'})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def superadmin_promote_user_view(request):
    """Promote a regular user/talent/agency account to admin."""
    if not _is_super_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    username = request.data.get('username', '').strip()
    if not username:
        return Response({'error': 'username is required.'}, status=400)

    try:
        target = User.objects.get(username=username)
    except User.DoesNotExist:
        return Response({'error': f'User "{username}" not found.'}, status=404)

    if target.account_type in ('admin', 'superadmin'):
        return Response({'error': f'"{username}" is already an admin account.'}, status=400)

    target.account_type = 'admin'
    target.is_email_verified = True
    target.save(update_fields=['account_type', 'is_email_verified'])
    return Response({'message': f'"{username}" has been promoted to admin.'})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def superadmin_reset_admin_password_view(request, user_id):
    """Force-reset any admin's password without email verification."""
    if not _is_super_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    new_password = request.data.get('new_password', '')
    if len(new_password) < 8:
        return Response({'error': 'Password must be at least 8 characters.'}, status=400)

    try:
        target = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({'error': 'Admin not found.'}, status=404)

    if target.account_type not in ('admin', 'superadmin'):
        return Response({'error': 'Target is not an admin account.'}, status=400)

    target.set_password(new_password)
    target.save(update_fields=['password'])
    return Response({'message': f'Password for "{target.username}" has been reset.'})


# ---------------------------------------------------------------------------
# [TESTING ONLY] Admin role impersonation
# ---------------------------------------------------------------------------
# Lets an admin temporarily flip their own account_type to test the app as
# another role. The real admin role is stashed in the session so we can
# restore it when they click "Return to admin". Remove this block (and the
# matching URLs + frontend UI) once client testing is complete.

_ROLE_SWITCH_ALLOWED = ('user', 'talent', 'agency', 'agency_talent', 'admin', 'superadmin')


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_switch_role_view(request):
    """[TESTING] Admin-only: switch own account_type to another role."""
    session_original = request.session.get('impersonation_original_role')
    is_original_admin = _is_admin(request.user)
    # Allowed if the caller is currently an admin OR is already impersonating
    # (needed so the second/third switch works after the first flip drops
    # them out of the admin role).
    if not (is_original_admin or session_original in ('admin', 'superadmin')):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)

    target_role = request.data.get('account_type')
    if target_role not in _ROLE_SWITCH_ALLOWED:
        return Response({'error': 'Invalid account_type.'}, status=status.HTTP_400_BAD_REQUEST)

    # Persist the original role on the first switch so we can restore later.
    if session_original is None:
        request.session['impersonation_original_role'] = request.user.account_type
        request.session.save()

    request.user.account_type = target_role
    request.user.save(update_fields=['account_type'])

    return Response({
        'user': UserSerializer(request.user).data,
        'impersonation_original_role': request.session.get('impersonation_original_role'),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_end_impersonation_view(request):
    """[TESTING] End an active role impersonation session — restore original role."""
    original = request.session.get('impersonation_original_role')
    if not original:
        return Response({'error': 'No active impersonation.'}, status=status.HTTP_400_BAD_REQUEST)

    request.user.account_type = original
    request.user.save(update_fields=['account_type'])

    del request.session['impersonation_original_role']
    request.session.save()

    return Response({
        'user': UserSerializer(request.user).data,
        'impersonation_original_role': None,
    })


# ---------------------------------------------------------------------------
# Saved posts + Collections (Instagram-style)
# ---------------------------------------------------------------------------

def _resolve_post(post_type, post_id):
    """Look up the Video or PhotoPost the caller wants to save. Returns
    (video_obj_or_None, photo_post_obj_or_None) or raises a DoesNotExist."""
    from .models import PhotoPost as _PhotoPost, Video as _Video
    pt = (post_type or '').lower()
    if pt == 'video':
        return _Video.objects.get(id=post_id), None
    if pt == 'photo':
        return None, _PhotoPost.objects.get(id=post_id)
    return None, None


def _serialize_collection(coll):
    """List-view serializer for a SavedCollection. Includes a small
    preview of the first few saved-post thumbnails so the list UI has
    something to render without an extra roundtrip per collection."""
    # Newest saves first — same order the collection detail view returns.
    links = coll.post_links.select_related(
        'saved_post__video', 'saved_post__photo_post'
    ).order_by('-saved_post__created_at')[:4]
    preview_urls = []
    for link in links:
        sp = link.saved_post
        if sp.video_id:
            url = sp.video.video_url
        elif sp.photo_post_id:
            first_photo = sp.photo_post.photos.first()
            url = first_photo.image_url if first_photo else None
        else:
            url = None
        if url:
            preview_urls.append(url)
    return {
        'id': coll.id,
        'name': coll.name,
        'is_default': coll.is_default,
        'count': coll.post_links.count(),
        'preview_urls': preview_urls,
        'created_at': coll.created_at,
        'updated_at': coll.updated_at,
    }


def _serialize_saved_post(sp):
    """Detail serializer for a SavedPost used inside a collection listing."""
    if sp.video_id:
        v = sp.video
        return {
            'saved_post_id': sp.id,
            'saved_at': sp.created_at,
            'post_type': 'video',
            'post_id': v.id,
            'thumbnail_url': v.video_url,
            'owner_username': v.user.username,
            'description': v.description,
        }
    if sp.photo_post_id:
        pp = sp.photo_post
        first_photo = pp.photos.first()
        return {
            'saved_post_id': sp.id,
            'saved_at': sp.created_at,
            'post_type': 'photo',
            'post_id': pp.id,
            'thumbnail_url': first_photo.image_url if first_photo else None,
            'photo_media_type': first_photo.media_type if first_photo else 'photo',
            'photo_count': pp.photos.count(),
            'owner_username': pp.user.username,
            'description': pp.description,
        }
    return None


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def saved_collections_list_view(request):
    """List every collection the caller owns. Empty on first call — the
    default 'All Saved' collection is created lazily on first save."""
    from .models import SavedCollection
    colls = SavedCollection.objects.filter(user=request.user)
    return Response({
        'collections': [_serialize_collection(c) for c in colls],
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def saved_collections_create_view(request):
    """Create a new (non-default) collection."""
    from .models import SavedCollection
    from django.db import IntegrityError

    name = (request.data.get('name') or '').strip()
    if not name:
        return Response({'error': 'Collection name is required.'}, status=400)
    if len(name) > 100:
        return Response({'error': 'Collection name must be at most 100 characters.'}, status=400)

    try:
        coll = SavedCollection.objects.create(user=request.user, name=name, is_default=False)
    except IntegrityError:
        return Response({'error': 'You already have a collection with that name.'}, status=409)
    return Response({'collection': _serialize_collection(coll)}, status=201)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def saved_collection_detail_view(request, collection_id):
    """PATCH renames a non-default collection. DELETE removes a non-default
    collection (its saved-post links go away; the SavedPost rows remain in
    the default 'All Saved' collection)."""
    from .models import SavedCollection
    from django.db import IntegrityError

    try:
        coll = SavedCollection.objects.get(id=collection_id, user=request.user)
    except SavedCollection.DoesNotExist:
        return Response({'error': 'Collection not found.'}, status=404)

    if request.method == 'DELETE':
        if coll.is_default:
            return Response({'error': 'The default collection cannot be deleted.'}, status=400)
        coll.delete()
        return Response(status=204)

    # PATCH — rename only
    if coll.is_default:
        return Response({'error': 'The default collection cannot be renamed.'}, status=400)
    name = (request.data.get('name') or '').strip()
    if not name:
        return Response({'error': 'Collection name is required.'}, status=400)
    if len(name) > 100:
        return Response({'error': 'Collection name must be at most 100 characters.'}, status=400)
    if name == coll.name:
        return Response({'collection': _serialize_collection(coll)})
    try:
        coll.name = name
        coll.save(update_fields=['name', 'updated_at'])
    except IntegrityError:
        return Response({'error': 'You already have a collection with that name.'}, status=409)
    return Response({'collection': _serialize_collection(coll)})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def saved_collection_posts_view(request, collection_id):
    """List the saved posts inside one collection, newest first."""
    from .models import SavedCollection
    try:
        coll = SavedCollection.objects.get(id=collection_id, user=request.user)
    except SavedCollection.DoesNotExist:
        return Response({'error': 'Collection not found.'}, status=404)

    links = coll.post_links.select_related(
        'saved_post__video__user', 'saved_post__photo_post__user'
    ).order_by('-saved_post__created_at')
    items = []
    for link in links:
        data = _serialize_saved_post(link.saved_post)
        if data:
            items.append(data)
    return Response({
        'collection': _serialize_collection(coll),
        'posts': items,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def saved_posts_save_view(request):
    """Save a post. Body:
        { post_type: 'video'|'photo', post_id: int, collection_ids?: [int] }

    If `collection_ids` is omitted, the post is added to the caller's default
    'All Saved' collection (created lazily on first use). If provided, the
    post is added to each listed collection AND to the default collection
    (Instagram semantics — the default always mirrors everything saved).
    Idempotent: re-saving a post is a no-op that returns the current state.
    """
    from .models import SavedCollection, SavedPost, SavedPostCollection

    try:
        video, photo_post = _resolve_post(request.data.get('post_type'), request.data.get('post_id'))
    except Exception:
        return Response({'error': 'Post not found.'}, status=404)
    if not video and not photo_post:
        return Response({'error': 'post_type must be "video" or "photo".'}, status=400)

    sp, _ = SavedPost.objects.get_or_create(
        user=request.user, video=video, photo_post=photo_post,
    )

    default_coll = SavedCollection.get_or_create_default(request.user)
    target_ids = set(request.data.get('collection_ids') or [])
    target_ids.add(default_coll.id)

    # Restrict to collections the caller actually owns — defensive.
    owned = set(SavedCollection.objects.filter(
        user=request.user, id__in=target_ids,
    ).values_list('id', flat=True))
    for cid in owned:
        SavedPostCollection.objects.get_or_create(saved_post=sp, collection_id=cid)

    return Response({
        'saved_post_id': sp.id,
        'is_saved': True,
        'collection_ids': sorted(sp.collection_links.values_list('collection_id', flat=True)),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def saved_posts_unsave_view(request):
    """Fully unsave a post — removes the SavedPost + all collection links.
    Body: { post_type: 'video'|'photo', post_id: int }"""
    from .models import SavedPost
    try:
        video, photo_post = _resolve_post(request.data.get('post_type'), request.data.get('post_id'))
    except Exception:
        return Response({'error': 'Post not found.'}, status=404)
    if not video and not photo_post:
        return Response({'error': 'post_type must be "video" or "photo".'}, status=400)

    SavedPost.objects.filter(
        user=request.user, video=video, photo_post=photo_post,
    ).delete()
    return Response({'is_saved': False})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def saved_posts_set_collections_view(request):
    """Replace the set of collections a saved post belongs to. Body:
        { post_type, post_id, collection_ids: [int] }

    The default 'All Saved' collection is always included; passing an
    empty `collection_ids` reduces the post to just the default.
    """
    from .models import SavedCollection, SavedPost, SavedPostCollection
    try:
        video, photo_post = _resolve_post(request.data.get('post_type'), request.data.get('post_id'))
    except Exception:
        return Response({'error': 'Post not found.'}, status=404)
    if not video and not photo_post:
        return Response({'error': 'post_type must be "video" or "photo".'}, status=400)

    sp, _ = SavedPost.objects.get_or_create(
        user=request.user, video=video, photo_post=photo_post,
    )
    default_coll = SavedCollection.get_or_create_default(request.user)
    target_ids = set(request.data.get('collection_ids') or [])
    target_ids.add(default_coll.id)
    owned = set(SavedCollection.objects.filter(
        user=request.user, id__in=target_ids,
    ).values_list('id', flat=True))

    current = set(sp.collection_links.values_list('collection_id', flat=True))
    to_add = owned - current
    to_remove = current - owned
    for cid in to_add:
        SavedPostCollection.objects.get_or_create(saved_post=sp, collection_id=cid)
    if to_remove:
        SavedPostCollection.objects.filter(saved_post=sp, collection_id__in=to_remove).delete()

    return Response({
        'saved_post_id': sp.id,
        'is_saved': True,
        'collection_ids': sorted(sp.collection_links.values_list('collection_id', flat=True)),
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def saved_posts_check_view(request):
    """Check whether the caller has saved a specific post. Query params:
        ?post_type=video|photo&post_id=<id>"""
    from .models import SavedPost
    try:
        video, photo_post = _resolve_post(request.query_params.get('post_type'), request.query_params.get('post_id'))
    except Exception:
        return Response({'is_saved': False, 'collection_ids': []})
    if not video and not photo_post:
        return Response({'error': 'post_type must be "video" or "photo".'}, status=400)

    sp = SavedPost.objects.filter(
        user=request.user, video=video, photo_post=photo_post,
    ).first()
    if not sp:
        return Response({'is_saved': False, 'collection_ids': []})
    return Response({
        'is_saved': True,
        'saved_post_id': sp.id,
        'collection_ids': sorted(sp.collection_links.values_list('collection_id', flat=True)),
    })


# ---------------------------------------------------------------------------
# Email-based agency-talent invites
# ---------------------------------------------------------------------------

def _build_agency_invite_link(token):
    """Build the absolute frontend URL the invitee clicks in the email."""
    frontend = getattr(settings, 'FRONTEND_URL', '') or 'http://localhost:5173'
    return f"{frontend.rstrip('/')}/agency-invite?token={token}"


def _send_agency_invite_email(invite):
    """Notify the invitee that an agency wants them to join.

    Uses the branded template so the styling matches the rest of the app.
    Never raises: a broken mailbox on the recipient side must NOT cause the
    invite-create API call to fail (the invite row is still valid and the
    agency can resend later).
    """
    agency_name = invite.agency.username
    link = _build_agency_invite_link(invite.token)
    paragraphs = [
        f'<strong>{agency_name}</strong> has invited you to join their agency on Portf4olio as an agency talent.',
    ]
    if invite.message:
        paragraphs.append(
            f'<span style="display:block;padding:12px 14px;background:#f4f6fb;border-left:3px solid #0d6efd;'
            f'border-radius:6px;color:#556377;font-style:italic;">{invite.message}</span>'
        )
    paragraphs.append('The invitation expires in 7 days.')

    plain_lines = [
        'Hi,',
        '',
        f'{agency_name} has invited you to join their agency on Portf4olio as an agency talent.',
        '',
    ]
    if invite.message:
        plain_lines += [f'"{invite.message}"', '']
    plain_lines += [f'Accept the invitation: {link}', '', 'This link expires in 7 days.']

    try:
        _send_branded_email(
            recipient_email=invite.email,
            subject=f"{agency_name} has invited you to join their agency",
            title='You have been invited',
            greeting='Hi,',
            body_paragraphs=paragraphs,
            cta_url=link,
            cta_text='Accept invitation',
            plain_body="\n".join(plain_lines),
        )
    except Exception:  # noqa: BLE001
        logger.exception('Failed to send agency-talent invite email to %s', invite.email)


def _serialize_invite(inv):
    return {
        'id': inv.id,
        'email': inv.email,
        'status': inv.status,
        'is_expired': inv.is_expired(),
        'expires_at': inv.expires_at,
        'created_at': inv.created_at,
        'accepted_at': inv.accepted_at,
        'accepted_by_username': inv.accepted_by.username if inv.accepted_by_id else None,
        'message': inv.message,
    }


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def agency_talent_invites_view(request):
    """GET: list the caller's invites (agency-only).
    POST: create a new invite. Body: { email, message? }"""
    from .models import AgencyTalentInvite

    if request.user.account_type != 'agency':
        return Response({'error': 'Only agency accounts can manage talent invites.'}, status=403)

    if request.method == 'GET':
        invites = AgencyTalentInvite.objects.filter(agency=request.user).order_by('-created_at')
        return Response({'invites': [_serialize_invite(i) for i in invites]})

    email = (request.data.get('email') or '').strip().lower()
    message = (request.data.get('message') or '').strip()[:500]
    if not email:
        return Response({'error': 'Recipient email is required.'}, status=400)
    if '@' not in email or '.' not in email.split('@')[-1]:
        return Response({'error': 'Please enter a valid email address.'}, status=400)

    already_linked = User.objects.filter(
        email__iexact=email, account_type='agency_talent', agency=request.user,
    ).exists()
    if already_linked:
        return Response({'error': 'This email is already an agency talent under your agency.'}, status=400)

    # Cancel any prior pending invite for the same (agency, email) so the
    # unique constraint doesn't collide, then create a fresh one.
    AgencyTalentInvite.objects.filter(
        agency=request.user, email=email, status='pending',
    ).update(status='canceled')

    import secrets
    from datetime import timedelta as _td
    from django.utils import timezone as _tz
    invite = AgencyTalentInvite.objects.create(
        agency=request.user,
        email=email,
        message=message,
        token=secrets.token_urlsafe(32),
        expires_at=_tz.now() + _td(days=7),
    )
    _send_agency_invite_email(invite)
    return Response({'invite': _serialize_invite(invite)}, status=201)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def agency_talent_invite_cancel_view(request, invite_id):
    """Agency cancels one of their pending invites."""
    from .models import AgencyTalentInvite

    if request.user.account_type != 'agency':
        return Response({'error': 'Only agencies can cancel invites.'}, status=403)

    try:
        invite = AgencyTalentInvite.objects.get(id=invite_id, agency=request.user)
    except AgencyTalentInvite.DoesNotExist:
        return Response({'error': 'Invite not found.'}, status=404)

    if invite.status != 'pending':
        return Response({'error': f'Cannot cancel an invite in status "{invite.status}".'}, status=400)

    invite.status = 'canceled'
    invite.save(update_fields=['status'])
    return Response(status=204)


@api_view(['GET'])
@permission_classes([AllowAny])
def agency_invite_verify_view(request):
    """Public: verify the token in an invite email. Returns the details the
    accept page needs to render (agency name, invited email, expired state,
    and whether a user already exists for that email — this drives whether
    the accept page shows a login form or a signup form)."""
    from .models import AgencyTalentInvite

    token = request.query_params.get('token', '')
    if not token:
        return Response({'error': 'Missing token.'}, status=400)
    try:
        invite = AgencyTalentInvite.objects.select_related('agency').get(token=token)
    except AgencyTalentInvite.DoesNotExist:
        return Response({'error': 'Invite not found.'}, status=404)

    has_existing_account = User.objects.filter(email__iexact=invite.email).exists()
    return Response({
        'agency_username': invite.agency.username,
        'agency_email': invite.agency.email,
        'invited_email': invite.email,
        'status': invite.status,
        'is_expired': invite.is_expired(),
        'expires_at': invite.expires_at,
        'has_existing_account': has_existing_account,
    })


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def agency_invite_complete_view(request):
    """Public one-step accept flow used from the invite landing page.

    Body: { token, password, username?, current_password? }

    Behaviour:
      * If a user already exists for the invited email, we validate their
        password (login flow) and then promote them to agency_talent under
        the inviting agency, logging them in.
      * If no user exists, we require a username + password, create a fresh
        agency_talent account already linked to the agency, mark it email-
        verified (the invite email proves control), and log them in.

    Compared with `agency_invite_accept_view`, this endpoint doesn't require
    the caller to be already logged in — it's the primary path for people
    who received the email but never signed up.
    """
    from .models import AgencyTalentInvite
    from django.contrib.auth import login as _login, authenticate as _authenticate
    from django.db import IntegrityError
    from django.utils import timezone as _tz
    from django.contrib.auth.password_validation import validate_password
    from django.core.exceptions import ValidationError as _ValidationError

    token = (request.data.get('token') or '').strip()
    password = request.data.get('password') or ''
    supplied_username = (request.data.get('username') or '').strip()

    if not token or not password:
        return Response({'error': 'Missing token or password.'}, status=400)

    try:
        invite = AgencyTalentInvite.objects.select_related('agency').get(token=token)
    except AgencyTalentInvite.DoesNotExist:
        return Response({'error': 'Invite not found.'}, status=404)

    if invite.status != 'pending':
        return Response({'error': f'This invite is no longer valid (status: {invite.status}).'}, status=400)
    if invite.is_expired():
        invite.status = 'canceled'
        invite.save(update_fields=['status'])
        return Response({'error': 'This invite has expired.'}, status=400)

    existing = User.objects.filter(email__iexact=invite.email).first()

    if existing:
        # Login path — verify password before promoting.
        user = _authenticate(request, username=existing.username, password=password)
        if user is None:
            return Response({'error': 'Incorrect password for this email.'}, status=400)
        if user.account_type == 'agency':
            return Response({'error': 'Agency accounts cannot be agency talents.'}, status=400)
        if user.account_type == 'agency_talent' and user.agency_id and user.agency_id != invite.agency_id:
            return Response({
                'error': 'You are already an agency talent under another agency. Leave that agency first.'
            }, status=409)
    else:
        # Signup path — need a valid username too.
        if not supplied_username:
            return Response({'error': 'Please pick a username to finish signing up.'}, status=400)
        if len(supplied_username) < 3 or len(supplied_username) > 30:
            return Response({'error': 'Username must be between 3 and 30 characters.'}, status=400)
        if User.objects.filter(username__iexact=supplied_username).exists():
            return Response({'error': 'That username is already taken.'}, status=409)
        try:
            validate_password(password)
        except _ValidationError as e:
            return Response({'error': ' '.join(list(e.messages))}, status=400)

        try:
            user = User.objects.create_user(
                username=supplied_username,
                email=invite.email,
                password=password,
            )
        except IntegrityError:
            logger.exception('Signup collided during invite accept')
            return Response({'error': 'Could not create your account. Please try a different username.'}, status=409)

        # New account: mark verified (invite email proves control) and prep
        # them as agency_talent.
        user.is_email_verified = True
        user.email_verification_token = None
        user.email_verification_code = None
        user.email_verification_expires_at = None
        user.email_verification_attempts = 0

    # Common promotion + finalize block.
    user.account_type = 'agency_talent'
    user.agency = invite.agency
    if not user.talent_date:
        user.talent_date = _tz.now()
    user.save()

    invite.status = 'accepted'
    invite.accepted_at = _tz.now()
    invite.accepted_by = user
    invite.save(update_fields=['status', 'accepted_at', 'accepted_by'])

    _login(request, user)
    Notification.create_notification(
        recipient=invite.agency,
        notification_type='agency_talent_linked',
        message=f'{user.username} accepted your invitation and joined your agency.',
        actor=user,
        related_object_type='user',
        related_object_id=user.id,
    )
    return Response({
        'message': 'Welcome to the agency.',
        'user': UserSerializer(user).data,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def agency_invite_accept_view(request):
    """Accept an agency-talent invite. Caller must be logged in with the
    same email the invite was sent to. Promotes their account to
    agency_talent under the inviting agency."""
    from .models import AgencyTalentInvite
    from django.utils import timezone as _tz

    token = request.data.get('token', '')
    if not token:
        return Response({'error': 'Missing token.'}, status=400)
    try:
        invite = AgencyTalentInvite.objects.select_related('agency').get(token=token)
    except AgencyTalentInvite.DoesNotExist:
        return Response({'error': 'Invite not found.'}, status=404)

    if invite.status != 'pending':
        return Response({'error': f'This invite is no longer valid (status: {invite.status}).'}, status=400)
    if invite.is_expired():
        invite.status = 'canceled'
        invite.save(update_fields=['status'])
        return Response({'error': 'This invite has expired.'}, status=400)

    caller = request.user
    if (caller.email or '').lower() != invite.email.lower():
        return Response({
            'error': f'This invite was sent to {invite.email}. Please log in with that email address.'
        }, status=403)

    if caller.account_type == 'agency':
        return Response({'error': 'Agency accounts cannot be agency talents.'}, status=400)
    if caller.account_type == 'agency_talent' and caller.agency_id and caller.agency_id != invite.agency_id:
        return Response({
            'error': 'You are already an agency talent under another agency. Leave that agency first.'
        }, status=409)

    caller.account_type = 'agency_talent'
    caller.agency = invite.agency
    if not caller.talent_date:
        caller.talent_date = _tz.now()
    caller.save(update_fields=['account_type', 'agency', 'talent_date'])

    invite.status = 'accepted'
    invite.accepted_at = _tz.now()
    invite.accepted_by = caller
    invite.save(update_fields=['status', 'accepted_at', 'accepted_by'])

    Notification.create_notification(
        recipient=invite.agency,
        notification_type='agency_talent_linked',
        message=f'{caller.username} accepted your invitation and joined your agency.',
        actor=caller,
        related_object_type='user',
        related_object_id=caller.id,
    )
    return Response({
        'message': 'You have joined the agency.',
        'user': UserSerializer(caller).data,
    })


# ---------------------------------------------------------------------------
# Agency deleting a talent's post
# ---------------------------------------------------------------------------

def _agency_can_moderate(caller, target_user):
    """True when `caller` is an agency and `target_user` is one of their
    linked agency_talents."""
    return (
        getattr(caller, 'account_type', None) == 'agency'
        and getattr(target_user, 'account_type', None) == 'agency_talent'
        and getattr(target_user, 'agency_id', None) == caller.id
    )


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def agency_delete_talent_video_view(request, video_id):
    """Agency deletes a video posted by one of their agency talents."""
    try:
        video = Video.objects.select_related('user').get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found.'}, status=404)
    if not _agency_can_moderate(request.user, video.user):
        return Response({'error': 'Not authorized to delete this post.'}, status=403)

    owner = video.user
    preview = (video.description or '')[:80]
    video.delete()
    Notification.create_notification(
        recipient=owner,
        notification_type='agency_talent_post_deleted',
        message=(
            f'Your agency ({request.user.username}) deleted your video'
            + (f': "{preview}..."' if preview else '.')
        ),
        actor=request.user,
        related_object_type='video',
        related_object_id=video_id,
    )
    return Response(status=204)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def agency_delete_talent_photo_post_view(request, post_id):
    """Agency deletes a photo post posted by one of their agency talents."""
    try:
        post = PhotoPost.objects.select_related('user').get(id=post_id)
    except PhotoPost.DoesNotExist:
        return Response({'error': 'Photo post not found.'}, status=404)
    if not _agency_can_moderate(request.user, post.user):
        return Response({'error': 'Not authorized to delete this post.'}, status=403)

    owner = post.user
    preview = (post.description or '')[:80]
    post.delete()
    Notification.create_notification(
        recipient=owner,
        notification_type='agency_talent_post_deleted',
        message=(
            f'Your agency ({request.user.username}) deleted your photo post'
            + (f': "{preview}..."' if preview else '.')
        ),
        actor=request.user,
        related_object_type='photo_post',
        related_object_id=post_id,
    )
    return Response(status=204)


def _agency_talent_post(agency, post_type, post_id):
    """A post by one of `agency`'s talents, or None."""
    model = _POST_TYPES.get(post_type, (None,))[0]
    if model is None:
        return None
    return model.objects.select_related('user').filter(
        id=post_id, user__account_type='agency_talent', user__agency=agency,
    ).first()


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def agency_pending_posts_view(request):
    """Posts by the caller's talents that are waiting for the agency's approval."""
    if request.user.account_type != 'agency':
        return Response({'error': 'Only agencies can review posts.'}, status=403)
    talents = User.objects.filter(account_type='agency_talent', agency=request.user)
    posts = []
    for post_type, (model, _, serializer) in _POST_TYPES.items():
        pending = model.objects.filter(user__in=talents, approval_status='pending').select_related('user', 'subfolder')
        posts += [{'type': post_type, **serializer(post, context={'request': request}).data} for post in pending]
    posts.sort(key=lambda p: p['created_at'], reverse=True)
    return Response({'posts': posts})


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def agency_review_post_view(request, post_type, post_id):
    """Approve or decline a talent's pending post. Body: {"decision": "approve" | "decline"}."""
    if request.user.account_type != 'agency':
        return Response({'error': 'Only agencies can review posts.'}, status=403)
    decision = request.data.get('decision')
    if decision not in ('approve', 'decline'):
        return Response({'error': 'decision must be "approve" or "decline".'}, status=400)
    post = _agency_talent_post(request.user, post_type, post_id)
    if post is None:
        return Response({'error': 'Post not found.'}, status=404)
    if post.approval_status != 'pending':
        return Response({'error': f'This post was already {post.approval_status}.'}, status=409)

    post.approval_status = 'approved' if decision == 'approve' else 'declined'
    post.save(update_fields=['approval_status'])
    preview = (post.description or '')[:40]
    Notification.create_notification(
        recipient=post.user,
        notification_type=f'agency_post_{post.approval_status}',
        message=(
            f'Your agency ({request.user.username}) {post.approval_status} your post'
            + (f': "{preview}"' if preview else '')
            + ('. It is now live.' if decision == 'approve' else '. It will not be shown on the feed.')
        ),
        actor=request.user,
        related_object_type='video' if post_type == 'video' else 'photo_post',
        related_object_id=post.id,
    )
    return Response({'id': post.id, 'type': post_type, 'approval_status': post.approval_status})
