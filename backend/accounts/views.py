from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.contrib.auth import login, logout
from django.views.decorators.csrf import csrf_exempt
from django.db.models import Q
from django.core.mail import send_mail
from django.conf import settings
from .models import User, Conversation, Message, ProfileReport, Video
from .serializers import (
    UserRegisterSerializer,
    TalentRegisterSerializer,
    AgencyRegisterSerializer,
    AgencyTalentRegisterSerializer,
    LoginSerializer,
    UserSerializer,
    ConversationSerializer,
    MessageSerializer,
    CreateConversationSerializer,
    CreateMessageSerializer,
    ProfileReportSerializer,
    CreateProfileReportSerializer,
    UpdateReportStatusSerializer,
    VideoSerializer
)
import os
import uuid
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

class VideoUploadView(APIView):
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        if _is_agency(request.user) and not _is_admin(request.user):
            return Response({'error': 'Agency accounts cannot post videos.'}, status=403)

        file_obj = request.FILES.get('video')
        title = request.data.get('title', '')
        description = request.data.get('description', '')
        if not file_obj:
            return Response({'error': 'No video file provided.'}, status=400)

        content_type = getattr(file_obj, 'content_type', '') or ''
        if not content_type.startswith('video/'):
            return Response({'error': 'Only video files are allowed.'}, status=400)

        # Upload to Google Cloud Storage
        bucket_name = getattr(settings, 'GCS_BUCKET', '') or os.environ.get('GCS_BUCKET', '')
        if not bucket_name:
            return Response({'error': 'GCS_BUCKET is not set in your environment/.env'}, status=500)

        try:
            storage_client = storage.Client()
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

        # Ensure we're at the beginning of the uploaded stream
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
    """List all videos for the main feed (most recent first)"""
    videos = Video.objects.all().order_by('-created_at')[:100]
    serializer = VideoSerializer(videos, many=True, context={'request': request})
    return Response({'videos': serializer.data})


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
        storage_client = storage.Client()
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
@permission_classes([AllowAny])
def login_view(request):
    """Login a user with username or email"""
    serializer = LoginSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.validated_data['user']
        login(request, user)
        return Response({
            'user': UserSerializer(user).data,
            'message': 'Login successful'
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
    """Send a message in a conversation"""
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
            content=serializer.validated_data['content']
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


# Profile Report views
@csrf_exempt
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_report_view(request):
    """Submit a profile report and send email notification to admin"""
    from django.utils import timezone
    import pytz
    
    serializer = CreateProfileReportSerializer(data=request.data, context={'request': request})
    
    if serializer.is_valid():
        report = serializer.save()
        
        try:
            mountain_tz = pytz.timezone('America/Edmonton')
            local_time = report.created_at.astimezone(mountain_tz)
            formatted_date = local_time.strftime('%B %d, %Y at %I:%M %p %Z')
            
            subject = f"Profile Report: @{report.reported_user.username} - {report.get_reason_display()}"
            message = f"""Profile Report Details

Reporter: @{report.reporter.username} (ID: {report.reporter.id})
Reported User: @{report.reported_user.username} (ID: {report.reported_user.id})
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
        
        response_serializer = ProfileReportSerializer(report)
        return Response({
            'report': response_serializer.data,
            'message': 'Report submitted successfully'
        }, status=status.HTTP_201_CREATED)
    
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_reports_view(request):
    """Get all reports submitted by the current user"""
    reports = ProfileReport.objects.filter(reporter=request.user)
    serializer = ProfileReportSerializer(reports, many=True)
    return Response({
        'reports': serializer.data
    }, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_reports_view(request):
    """Get all reports for admin panel (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
    reports = ProfileReport.objects.all().select_related('reporter', 'reported_user')
    serializer = ProfileReportSerializer(reports, many=True)
    return Response({
        'reports': serializer.data,
        'total_count': reports.count(),
        'pending_count': reports.filter(status='pending').count(),
        'resolved_count': reports.filter(status='resolved').count()
    }, status=status.HTTP_200_OK)


@csrf_exempt
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_report_status_view(request, report_id):
    """Update a report's status (admin only)"""
    if not _is_admin(request.user):
        return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
    try:
        report = ProfileReport.objects.get(id=report_id)
    except ProfileReport.DoesNotExist:
        return Response(
            {'error': 'Report not found'},
            status=status.HTTP_404_NOT_FOUND
        )
    
    serializer = UpdateReportStatusSerializer(report, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        response_serializer = ProfileReportSerializer(report)
        return Response({
            'report': response_serializer.data,
            'message': 'Report status updated successfully'
        }, status=status.HTTP_200_OK)
    
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
