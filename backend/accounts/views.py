from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.contrib.auth import login, logout
from django.views.decorators.csrf import csrf_exempt
from django.db.models import Q
from django.core.mail import send_mail
from django.conf import settings
from .models import User, Conversation, Message, Video, PostReport, FavoriteVideo, FavoriteTalent, GroupConversation, GroupMember, GroupMessage, PhotoPost, Photo, VideoAccessPermission, VideoAccessRequest, MessageReport
from .serializers import (
    UserRegisterSerializer,
    TalentRegisterSerializer,
    AgencyRegisterSerializer,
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
)
import os
import uuid
import subprocess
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


def _is_admin(user):
    return getattr(user, 'account_type', None) == 'admin'


def _is_agency(user):
    return getattr(user, 'account_type', None) == 'agency'

def _is_user(user):
    return getattr(user, 'account_type', None) == 'user'

class VideoUploadView(APIView):
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        # Only allow talent, agency_talent, and admin to post
        if _is_admin(request.user):
            pass
        else:
            acct = getattr(request.user, 'account_type', None)
            if acct in ('agency', 'user'):
                return Response({'error': 'Agency and user accounts cannot post videos.'}, status=403)

        file_obj = request.FILES.get('video')
        title = request.data.get('title', '')
        description = request.data.get('description', '')
        if not file_obj:
            return Response({'error': 'No video file provided.'}, status=400)

        content_type = getattr(file_obj, 'content_type', '') or ''
        if not content_type.startswith('video/'):
            return Response({'error': 'Only video files are allowed.'}, status=400)

        bucket_name = getattr(settings, 'GCS_BUCKET', '') or os.environ.get('GCS_BUCKET', '')
        if not bucket_name:
            return Response({'error': 'GCS_BUCKET is not set in your environment/.env'}, status=500)

        try:
            project = getattr(settings, 'GCS_PROJECT', None)
            storage_client = storage.Client(project=project)
        except DefaultCredentialsError as e:
            return Response(
                {
                    'error': 'Google Cloud credentials not found for GCS upload.',
                    'details': str(e),
                    'hint': 'Local dev: run `gcloud auth application-default login` OR set GOOGLE_APPLICATION_CREDENTIALS to a service-account JSON. Cloud Run: use a service account with Storage permissions (no key file).',
                },
                status=500,
            )
        bucket = storage_client.bucket(bucket_name)

        ext = os.path.splitext(getattr(file_obj, 'name', '') or '')[1] or '.mp4'
        safe_name = f"{uuid.uuid4().hex}{ext}"
        blob_name = f'user_videos/{request.user.id}/{safe_name}'
        blob = bucket.blob(blob_name)

        # Ensure we are at the beginning of the uploaded stream
        try:
            file_obj.seek(0)
        except Exception:
            pass

        try:
            blob.upload_from_file(file_obj, content_type=content_type)

            is_public = False
            public_warning = None
            try:
                blob.make_public()
                is_public = True
            except BadRequest as e:
                # Common case: uniform bucket-level access enabled (ACLs disabled)
                public_warning = (
                    'Bucket has uniform bucket-level access enabled, so legacy ACLs are disabled and make_public() cannot be used. '
                    'If you need a publicly viewable URL, make the bucket public via IAM (allUsers:objectViewer) or switch to signed/proxied URLs.'
                )
            except Forbidden:
                public_warning = (
                    'Uploaded but could not set public ACL (forbidden). If you need public access, adjust bucket permissions or switch to signed/proxied URLs.'
                )

            video_url = blob.public_url
        except Forbidden as e:
            return Response(
                {
                    'error': 'GCS upload forbidden. This is usually bucket IAM permissions or billing is disabled for the bucket project.',
                    'details': str(e),
                    'bucket': bucket_name,
                },
                status=403,
            )

        # Save Video model
        video = Video.objects.create(
            user=request.user,
            video_url=video_url,
            title=title,
            description=description,
            duration=None,
            width=None,
            height=None
        )
        serializer = VideoSerializer(video)
        payload = serializer.data
        payload['is_public'] = is_public
        if not is_public:
            payload['warning'] = public_warning or 'Video uploaded but is not public.'

        return Response(payload, status=201)


class PhotoUploadView(APIView):
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        # Only allow talent, agency_talent, and admin to post
        if _is_admin(request.user):
            pass
        else:
            acct = getattr(request.user, 'account_type', None)
            if acct in ('agency', 'user'):
                return Response({'error': 'Agency and user accounts cannot post photos.'}, status=403)

        files = request.FILES.getlist('images')
        title = request.data.get('title', '')
        description = request.data.get('description', '')
        if not files:
            return Response({'error': 'No images provided.'}, status=400)
        if len(files) > 5:
            return Response({'error': 'You can upload at most 5 images.'}, status=400)

        bucket_name = getattr(settings, 'GCS_BUCKET', '') or os.environ.get('GCS_BUCKET', '')
        if not bucket_name:
            return Response({'error': 'GCS_BUCKET is not set in your environment/.env'}, status=500)

        try:
            storage_client = storage.Client()
        except DefaultCredentialsError as e:
            return Response({
                'error': 'Google Cloud credentials not found for GCS upload.',
                'details': str(e),
            }, status=500)

        bucket = storage_client.bucket(bucket_name)

        urls = []
        for idx, f in enumerate(files):
            content_type = getattr(f, 'content_type', '') or ''
            if not content_type.startswith('image/'):
                return Response({'error': 'Only image files are allowed.'}, status=400)

            ext = os.path.splitext(getattr(f, 'name', '') or '')[1] or '.jpg'
            safe_name = f"{uuid.uuid4().hex}{ext}"
            blob_name = f'user_photos/{request.user.id}/{safe_name}'
            blob = bucket.blob(blob_name)
            try:
                f.seek(0)
            except Exception:
                pass
            blob.upload_from_file(f, content_type=content_type)
            # Use public URL for simplicity; may be non-public depending on bucket settings
            urls.append(blob.public_url)

        post = PhotoPost.objects.create(
            user=request.user,
            title=title,
            description=description,
        )
        for order, url in enumerate(urls):
            Photo.objects.create(post=post, image_url=url, order=order)

        serializer = PhotoPostSerializer(post, context={'request': request})
        return Response(serializer.data, status=201)


class MessageAttachmentUploadView(APIView):
    """Upload a photo or video attachment for messages"""
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response({'error': 'No file provided.'}, status=400)

        content_type = getattr(file_obj, 'content_type', '') or ''

        if content_type.startswith('image/'):
            attachment_type = 'photo'
            folder = 'message_photos'
        elif content_type.startswith('video/'):
            attachment_type = 'video'
            folder = 'message_videos'
        else:
            return Response({'error': 'Only image and video files are allowed.'}, status=400)

        bucket_name = getattr(settings, 'GCS_BUCKET', '') or os.environ.get('GCS_BUCKET', '')
        if not bucket_name:
            return Response({'error': 'GCS_BUCKET is not set'}, status=500)

        try:
            project = getattr(settings, 'GCS_PROJECT', None)
            storage_client = storage.Client(project=project)
        except DefaultCredentialsError as e:
            return Response({
                'error': 'Google Cloud credentials not found.',
                'details': str(e),
            }, status=500)

        bucket = storage_client.bucket(bucket_name)

        ext = os.path.splitext(getattr(file_obj, 'name', '') or '')[1] or ('.jpg' if attachment_type == 'photo' else '.mp4')
        safe_name = f"{uuid.uuid4().hex}{ext}"
        blob_name = f'{folder}/{request.user.id}/{safe_name}'
        blob = bucket.blob(blob_name)

        try:
            file_obj.seek(0)
        except Exception:
            pass

        try:
            blob.upload_from_file(file_obj, content_type=content_type)
            try:
                blob.make_public()
            except (BadRequest, Forbidden):
                pass  

            attachment_url = blob.public_url
        except Forbidden as e:
            return Response({
                'error': 'GCS upload forbidden.',
                'details': str(e),
            }, status=403)

        return Response({
            'attachment_type': attachment_type,
            'attachment_url': attachment_url,
            'message': 'File uploaded successfully'
        }, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def user_videos_view(request):
    """List videos uploaded by the current user"""
    videos = Video.objects.filter(user=request.user).order_by('-created_at')
    serializer = VideoSerializer(videos, many=True, context={'request': request})
    return Response({'videos': serializer.data})


@api_view(['GET'])
@permission_classes([AllowAny])
def feed_videos_view(request):
    """List all public videos for the main feed (most recent first)"""
    # Only show public videos in the feed
    videos = Video.objects.filter(
        privacy='public',
        user__privacy_setting__in=['public', 'private']  
    ).order_by('-created_at')[:100]
    serializer = VideoSerializer(videos, many=True, context={'request': request})
    return Response({'videos': serializer.data})


@api_view(['GET'])
@permission_classes([AllowAny])
def posts_feed_view(request):
    """Unified feed: recent videos and photo posts ordered by created_at desc."""
    videos = Video.objects.all().order_by('-created_at')[:100]
    photos = PhotoPost.objects.all().order_by('-created_at')[:100]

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
    # Expected: https://storage.googleapis.com/<bucket>/<object>
    # Path: /<bucket>/<object>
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


# Video Privacy Management
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_videos_by_privacy_view(request):
    """Get current user's videos grouped by privacy setting"""
    user = request.user
    public_videos = Video.objects.filter(user=user, privacy='public').order_by('-created_at')
    private_videos = Video.objects.filter(user=user, privacy='private').order_by('-created_at')
    hidden_videos = Video.objects.filter(user=user, privacy='hidden').order_by('-created_at')

    return Response({
        'public': VideoSerializer(public_videos, many=True, context={'request': request}).data,
        'private': VideoSerializer(private_videos, many=True, context={'request': request}).data,
        'hidden': VideoSerializer(hidden_videos, many=True, context={'request': request}).data,
        'counts': {
            'public': public_videos.count(),
            'private': private_videos.count(),
            'hidden': hidden_videos.count(),
        }
    })


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_video_privacy_view(request, video_id):
    """Update video details (privacy, title, description)"""
    try:
        video = Video.objects.get(id=video_id, user=request.user)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found or not owned by you'}, status=404)

    update_fields = []

    new_privacy = request.data.get('privacy')
    if new_privacy is not None:
        if new_privacy not in ['public', 'private', 'hidden']:
            return Response({'error': 'Invalid privacy setting. Must be: public, private, or hidden'}, status=400)
        video.privacy = new_privacy
        update_fields.append('privacy')

    new_title = request.data.get('title')
    if new_title is not None:
        video.title = new_title.strip()[:255] 
        update_fields.append('title')

    new_description = request.data.get('description')
    if new_description is not None:
        video.description = new_description.strip()
        update_fields.append('description')

    if update_fields:
        video.save(update_fields=update_fields)

    return Response({
        'message': 'Video updated successfully',
        'video': VideoSerializer(video, context={'request': request}).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def bulk_update_video_privacy_view(request):
    """Bulk update privacy for multiple videos or all videos"""
    user = request.user
    new_privacy = request.data.get('privacy')
    video_ids = request.data.get('video_ids')  

    if new_privacy not in ['public', 'private', 'hidden']:
        return Response({'error': 'Invalid privacy setting. Must be: public, private, or hidden'}, status=400)

    if video_ids:
        videos = Video.objects.filter(id__in=video_ids, user=user)
    else:
        videos = Video.objects.filter(user=user)

    updated_count = videos.update(privacy=new_privacy)

    return Response({
        'message': f'{updated_count} videos updated to {new_privacy}',
        'updated_count': updated_count
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def grant_video_access_view(request):
    """Grant a user access to a private video"""
    video_id = request.data.get('video_id')
    user_id = request.data.get('user_id')

    if not video_id or not user_id:
        return Response({'error': 'video_id and user_id are required'}, status=400)

    try:
        video = Video.objects.get(id=video_id, user=request.user)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found or not owned by you'}, status=404)

    try:
        granted_to = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=404)

    if granted_to == request.user:
        return Response({'error': 'Cannot grant access to yourself'}, status=400)

    permission, created = VideoAccessPermission.objects.get_or_create(
        video=video,
        granted_to=granted_to,
        defaults={'granted_by': request.user}
    )

    VideoAccessRequest.objects.filter(video=video, requester=granted_to, status='pending').update(status='approved')

    return Response({
        'message': f'Access granted to {granted_to.username}',
        'created': created
    })


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def revoke_video_access_view(request, video_id, user_id):
    """Revoke a user's access to a private video"""
    try:
        video = Video.objects.get(id=video_id, user=request.user)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found or not owned by you'}, status=404)

    deleted, _ = VideoAccessPermission.objects.filter(video=video, granted_to_id=user_id).delete()

    if deleted:
        return Response({'message': 'Access revoked successfully'})
    else:
        return Response({'error': 'No access permission found for this user'}, status=404)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def video_access_list_view(request, video_id):
    """Get list of users who have access to a private video"""
    try:
        video = Video.objects.get(id=video_id, user=request.user)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found or not owned by you'}, status=404)

    permissions = VideoAccessPermission.objects.filter(video=video).select_related('granted_to')
    users_with_access = [{
        'id': p.granted_to.id,
        'username': p.granted_to.username,
        'granted_at': p.created_at
    } for p in permissions]

    return Response({
        'video_id': video_id,
        'users_with_access': users_with_access
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def request_video_access_view(request):
    """Request access to a private video"""
    video_id = request.data.get('video_id')
    message = request.data.get('message', '')

    if not video_id:
        return Response({'error': 'video_id is required'}, status=400)

    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=404)

    if video.user == request.user:
        return Response({'error': 'Cannot request access to your own video'}, status=400)

    if video.privacy != 'private':
        return Response({'error': 'This video does not require access permission'}, status=400)

    # Check if already has access
    if VideoAccessPermission.objects.filter(video=video, granted_to=request.user).exists():
        return Response({'error': 'You already have access to this video'}, status=400)

    access_request, created = VideoAccessRequest.objects.get_or_create(
        video=video,
        requester=request.user,
        defaults={'message': message}
    )

    if not created:
        if access_request.status == 'pending':
            return Response({'message': 'Access request already pending'})
        elif access_request.status == 'approved':
            return Response({'error': 'Your request was already approved'}, status=400)
        elif access_request.status == 'denied':
            # Allow re-requesting after denial
            access_request.status = 'pending'
            access_request.message = message
            access_request.save()
            return Response({'message': 'Access request resubmitted'})

    return Response({
        'message': 'Access request sent',
        'request_id': access_request.id
    }, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_access_requests_view(request):
    """Get all pending access requests for the current user's videos"""
    pending_requests = VideoAccessRequest.objects.filter(
        video__user=request.user,
        status='pending'
    ).select_related('video', 'requester').order_by('-created_at')

    requests_data = [{
        'id': req.id,
        'video_id': req.video.id,
        'video_title': req.video.title or 'Untitled',
        'requester_id': req.requester.id,
        'requester_username': req.requester.username,
        'message': req.message,
        'created_at': req.created_at
    } for req in pending_requests]

    return Response({
        'pending_requests': requests_data,
        'count': len(requests_data)
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def respond_to_access_request_view(request, request_id):
    """Approve or deny an access request"""
    action = request.data.get('action')  

    if action not in ['approve', 'deny']:
        return Response({'error': 'action must be "approve" or "deny"'}, status=400)

    try:
        access_request = VideoAccessRequest.objects.get(id=request_id, video__user=request.user)
    except VideoAccessRequest.DoesNotExist:
        return Response({'error': 'Access request not found'}, status=404)

    if access_request.status != 'pending':
        return Response({'error': f'Request already {access_request.status}'}, status=400)

    if action == 'approve':
        access_request.status = 'approved'
        access_request.save()
        VideoAccessPermission.objects.get_or_create(
            video=access_request.video,
            granted_to=access_request.requester,
            defaults={'granted_by': request.user}
        )
        return Response({'message': f'Access granted to {access_request.requester.username}'})
    else:
        access_request.status = 'denied'
        access_request.save()
        return Response({'message': 'Access request denied'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_video_access_view(request, video_id):
    """Check if current user can view a video and get access status"""
    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=404)

    can_view = video.can_view(request.user)
    is_owner = video.user == request.user

    response_data = {
        'video_id': video_id,
        'privacy': video.privacy,
        'can_view': can_view,
        'is_owner': is_owner,
    }

    if not can_view and video.privacy == 'private':
        pending_request = VideoAccessRequest.objects.filter(
            video=video, requester=request.user, status='pending'
        ).first()
        response_data['has_pending_request'] = pending_request is not None
        if pending_request:
            response_data['request_id'] = pending_request.id

    return Response(response_data)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_talent_view(request):
    """Register a new talent account"""
    serializer = TalentRegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Registration successful'
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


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

    message = GroupMessage.objects.create(
        group=group,
        sender=user,
        content=content,
        attachment_type=attachment_type,
        attachment_url=attachment_url,
    )
    # Update group's updated_at
    group.save()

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
    """Add or remove a video from favorites"""
    video_id = request.data.get('video_id')
    
    if not video_id:
        return Response({'error': 'video_id is required'}, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        video = Video.objects.get(id=video_id)
    except Video.DoesNotExist:
        return Response({'error': 'Video not found'}, status=status.HTTP_404_NOT_FOUND)
    
    # Check if already favorited
    existing = FavoriteVideo.objects.filter(user=request.user, video=video).first()
    
    if existing:
        # Remove from favorites
        existing.delete()
        return Response({
            'favorited': False,
            'message': 'Removed from favorites'
        }, status=status.HTTP_200_OK)
    else:
        # Add to favorites
        favorite = FavoriteVideo.objects.create(user=request.user, video=video)
        return Response({
            'favorited': True,
            'message': 'Added to favorites',
            'favorite_id': favorite.id
        }, status=status.HTTP_201_CREATED)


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
    """Check if a video is favorited by the current user"""
    is_favorited = FavoriteVideo.objects.filter(user=request.user, video_id=video_id).exists()
    return Response({
        'is_favorited': is_favorited
    }, status=status.HTTP_200_OK)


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


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_user_view(request):
    """Register a new regular user account"""
    serializer = UserRegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Registration successful'
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_agency_view(request):
    """Register a new agency account"""
    serializer = AgencyRegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Registration successful'
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def register_agency_talent_view(request):
    """Register a new agency talent account"""
    serializer = AgencyTalentRegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Registration successful'
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([AllowAny])
def agencies_list_view(request):
    """Get list of all agencies for dropdown"""
    agencies = User.objects.filter(account_type='agency').values('id', 'username', 'email')
    return Response({
        'agencies': list(agencies)
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def users_list_view(request):
    """Get list of all users (excluding current user) for messaging"""
    current_user = request.user
    users = User.objects.exclude(id=current_user.id).values('id', 'username', 'email', 'account_type')
    return Response({
        'users': list(users)
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def switch_account_type_view(request):
    """Switch between 'user' and 'talent' account types for the current user."""
    target_type = (request.data.get('target_type') or '').strip()
    if target_type not in ('user', 'talent'):
        return Response({'error': "target_type must be 'user' or 'talent'"}, status=status.HTTP_400_BAD_REQUEST)

    current_type = getattr(request.user, 'account_type', None)
    if current_type not in ('user', 'talent'):
        return Response({'error': 'Only user or talent accounts can switch between these types.'}, status=status.HTTP_403_FORBIDDEN)

    # No-op if already the target type
    if current_type == target_type:
        return Response({'message': 'Account type unchanged', 'user': UserSerializer(request.user).data}, status=status.HTTP_200_OK)

    request.user.account_type = target_type
    request.user.save(update_fields=['account_type'])
    return Response({'message': 'Account type updated', 'user': UserSerializer(request.user).data}, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def login_view(request):
    """Login a user with username or email"""
    serializer = LoginSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.validated_data['user']
        # Disallow admin accounts via regular login endpoint
        if getattr(user, 'account_type', None) == 'admin':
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
        if getattr(user, 'account_type', None) != 'admin':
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
        'user': UserSerializer(request.user).data
    })


@api_view(['GET'])
@permission_classes([AllowAny])
def user_profile_view(request, username):
    """Get user profile by username"""
    try:
        user = User.objects.get(username__iexact=username)
    except User.DoesNotExist:
        return Response({'error': 'User not found'}, status=status.HTTP_404_NOT_FOUND)

    serializer = UserProfileSerializer(user, context={'request': request})
    return Response({
        'profile': serializer.data
    }, status=status.HTTP_200_OK)


# Privacy Settings views
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_privacy_settings_view(request):
    """Get current user's privacy settings"""
    return Response({
        'privacy_setting': request.user.privacy_setting,
        'choices': [
            {'value': 'public', 'label': 'Public', 'description': 'Your profile and posts are visible to everyone'},
            {'value': 'private', 'label': 'Private', 'description': 'Only approved followers can see your content'},
            {'value': 'hidden', 'label': 'Hidden', 'description': 'Your profile won\'t appear in search or discovery'},
        ]
    }, status=status.HTTP_200_OK)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_privacy_settings_view(request):
    """Update current user's privacy settings"""
    privacy_setting = request.data.get('privacy_setting')

    valid_choices = ['public', 'private', 'hidden']
    if privacy_setting not in valid_choices:
        return Response({
            'error': f'Invalid privacy setting. Must be one of: {valid_choices}'
        }, status=status.HTTP_400_BAD_REQUEST)

    request.user.privacy_setting = privacy_setting
    request.user.save(update_fields=['privacy_setting'])

    return Response({
        'message': 'Privacy settings updated successfully',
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
    """Get all messages in a conversation"""
    user = request.user
    
    try:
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
    except Conversation.DoesNotExist:
        return Response(
            {'error': 'Conversation not found'},
            status=status.HTTP_404_NOT_FOUND
        )
    
    messages = conversation.messages.all()
    serializer = MessageSerializer(messages, many=True)
    return Response({
        'messages': serializer.data
    }, status=status.HTTP_200_OK)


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
        message = Message.objects.create(
            conversation=conversation,
            sender=user,
            content=serializer.validated_data.get('content', ''),
            attachment_type=serializer.validated_data.get('attachment_type', 'none'),
            attachment_url=serializer.validated_data.get('attachment_url'),
        )
        # Update conversation's updated_at
        conversation.save()

        response_serializer = MessageSerializer(message)
        return Response({
            'message': response_serializer.data
        }, status=status.HTTP_201_CREATED)

    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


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
    """Submit a post report and send email notification to admin"""
    import pytz
    
    serializer = CreatePostReportSerializer(data=request.data, context={'request': request})
    
    if serializer.is_valid():
        report = serializer.save()
        
        try:
            mountain_tz = pytz.timezone('America/Edmonton')
            local_time = report.created_at.astimezone(mountain_tz)
            formatted_date = local_time.strftime('%B %d, %Y at %I:%M %p %Z')
            
            subject = f"Post Report: Video by @{report.video.user.username} - {report.get_reason_display()}"
            message = f"""Post Report Details

Reporter: @{report.reporter.username} (ID: {report.reporter.id})
Video ID: {report.video.id}
Video Title: {report.video.title or 'Untitled'}
Video Owner: @{report.video.user.username} (ID: {report.video.user.id})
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
        
        response_serializer = PostReportSerializer(report)
        return Response({
            'report': response_serializer.data,
            'message': 'Report submitted successfully'
        }, status=status.HTTP_201_CREATED)
    
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_post_reports_view(request):
    """Get all post reports for admin panel (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
    reports = PostReport.objects.all().select_related('reporter', 'video', 'video__user')
    serializer = PostReportSerializer(reports, many=True)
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
    serializer = MessageReportSerializer(reports, many=True)
    return Response({
        'reports': serializer.data,
        'total_count': reports.count(),
        'pending_count': reports.filter(status='pending').count(),
        'resolved_count': reports.filter(status='resolved').count()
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

