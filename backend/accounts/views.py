from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.contrib.auth import login, logout
from django.views.decorators.csrf import csrf_exempt
from django.db.models import Q
from .models import User, Conversation, Message
from .serializers import (
    TalentRegisterSerializer,
    AgencyRegisterSerializer,
    AgencyTalentRegisterSerializer,
    LoginSerializer,
    UserSerializer,
    ConversationSerializer,
    MessageSerializer,
    CreateConversationSerializer,
    CreateMessageSerializer
)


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
