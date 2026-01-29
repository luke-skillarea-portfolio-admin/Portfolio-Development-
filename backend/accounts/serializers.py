from rest_framework import serializers
from django.contrib.auth import authenticate
from .models import User, Conversation, Message, Video, PostReport, FavoriteVideo, GroupConversation, GroupMember, GroupMessage, PhotoPost, Photo

class VideoSerializer(serializers.ModelSerializer):
    stream_url = serializers.SerializerMethodField()
    user_username = serializers.CharField(source='user.username', read_only=True)

    class Meta:
        model = Video
        fields = ['id', 'user', 'user_username', 'video_url', 'stream_url', 'title', 'description', 'created_at', 'duration', 'width', 'height']
        read_only_fields = ['id', 'user', 'created_at', 'duration', 'width', 'height']

    def get_stream_url(self, obj):
        request = self.context.get('request')
        if not request:
            return None
        return request.build_absolute_uri(f"/api/auth/videos/{obj.id}/stream/")


class PhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = Photo
        fields = ['id', 'image_url', 'order']
        read_only_fields = ['id']


class PhotoPostSerializer(serializers.ModelSerializer):
    user_username = serializers.CharField(source='user.username', read_only=True)
    images = serializers.SerializerMethodField()

    class Meta:
        model = PhotoPost
        fields = ['id', 'user', 'user_username', 'title', 'description', 'created_at', 'images']
        read_only_fields = ['id', 'user', 'created_at']

    def get_images(self, obj):
        photos = obj.photos.all().order_by('order', 'id')
        return PhotoSerializer(photos, many=True).data

class UserSerializer(serializers.ModelSerializer):
    """Serializer for user data"""
    account_type_display = serializers.CharField(source='get_account_type_display', read_only=True)
    
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'account_type', 'account_type_display', 'date_joined', 'created_at']
        read_only_fields = ['id', 'date_joined', 'created_at']


class UserRegisterSerializer(serializers.ModelSerializer):
    """Serializer for regular user account registration"""
    password = serializers.CharField(write_only=True)
    password_confirm = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ['username', 'email', 'password', 'password_confirm']

    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({"password": "Password fields didn't match."})
        return attrs

    def create(self, validated_data):
        validated_data.pop('password_confirm')
        password = validated_data.pop('password')
        validated_data['account_type'] = 'user'
        user = User.objects.create_user(**validated_data)
        user.set_password(password)
        user.save()
        return user


class TalentRegisterSerializer(serializers.ModelSerializer):
    """Serializer for talent account registration"""
    password = serializers.CharField(write_only=True)
    password_confirm = serializers.CharField(write_only=True)
    
    class Meta:
        model = User
        fields = ['username', 'email', 'password', 'password_confirm']
    
    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({"password": "Password fields didn't match."})
        return attrs
    
    def create(self, validated_data):
        validated_data.pop('password_confirm')
        password = validated_data.pop('password')
        validated_data['account_type'] = 'talent'
        user = User.objects.create_user(**validated_data)
        user.set_password(password)
        user.save()
        return user


class AgencyRegisterSerializer(serializers.ModelSerializer):
    """Serializer for agency account registration"""
    password = serializers.CharField(write_only=True)
    password_confirm = serializers.CharField(write_only=True)
    
    class Meta:
        model = User
        fields = ['username', 'email', 'password', 'password_confirm']
    
    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({"password": "Password fields didn't match."})
        return attrs
    
    def create(self, validated_data):
        validated_data.pop('password_confirm')
        password = validated_data.pop('password')
        validated_data['account_type'] = 'agency'
        user = User.objects.create_user(**validated_data)
        user.set_password(password)
        user.save()
        return user


class AgencyTalentRegisterSerializer(serializers.ModelSerializer):
    """Serializer for agency talent account registration"""
    password = serializers.CharField(write_only=True)
    password_confirm = serializers.CharField(write_only=True)
    agency_id = serializers.IntegerField(write_only=True)
    
    class Meta:
        model = User
        fields = ['email', 'password', 'password_confirm', 'agency_id']
    
    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({"password": "Password fields didn't match."})
        
        # Validate agency exists and is an agency account
        agency_id = attrs.get('agency_id')
        try:
            agency = User.objects.get(id=agency_id, account_type='agency')
        except User.DoesNotExist:
            raise serializers.ValidationError({"agency_id": "Invalid agency selected."})
        
        return attrs
    
    def create(self, validated_data):
        validated_data.pop('password_confirm')
        password = validated_data.pop('password')
        agency_id = validated_data.pop('agency_id')
        agency = User.objects.get(id=agency_id, account_type='agency')
        
        # Generate username: Talent{N} where N is the count of agency talents for this agency + 1
        talent_count = User.objects.filter(agency=agency, account_type='agency_talent').count()
        username = f"Talent{talent_count + 1}"
        
        # Ensure username is unique (in case of edge cases)
        base_username = username
        counter = 1
        while User.objects.filter(username=username).exists():
            username = f"{base_username}{counter}"
            counter += 1
        
        validated_data['username'] = username
        validated_data['account_type'] = 'agency_talent'
        validated_data['agency'] = agency
        
        user = User.objects.create_user(**validated_data)
        user.set_password(password)
        user.save()
        return user


class LoginSerializer(serializers.Serializer):
    """Serializer for user login - accepts username or email"""
    username_or_email = serializers.CharField()
    password = serializers.CharField(write_only=True)
    
    def validate(self, attrs):
        username_or_email = attrs.get('username_or_email')
        password = attrs.get('password')
        
        if username_or_email and password:
            # Try to authenticate with username first
            user = authenticate(username=username_or_email, password=password)
            
            # If that fails, try to find user by email and authenticate
            if user is None:
                try:
                    user_obj = User.objects.get(email=username_or_email)
                    user = authenticate(username=user_obj.username, password=password)
                except User.DoesNotExist:
                    pass
            
            if not user:
                raise serializers.ValidationError('Invalid credentials.')
            if not user.is_active:
                raise serializers.ValidationError('User account is disabled.')
            attrs['user'] = user
        else:
            raise serializers.ValidationError('Must include "username_or_email" and "password".')
        
        return attrs


class MessageSerializer(serializers.ModelSerializer):
    """Serializer for messages"""
    sender_username = serializers.CharField(source='sender.username', read_only=True)
    sender_id = serializers.IntegerField(source='sender.id', read_only=True)
    
    class Meta:
        model = Message
        fields = ['id', 'conversation', 'sender', 'sender_id', 'sender_username', 'content', 'created_at', 'read_at']
        read_only_fields = ['id', 'sender', 'created_at', 'read_at']


class ConversationSerializer(serializers.ModelSerializer):
    """Serializer for conversations"""
    participant1_data = UserSerializer(source='participant1', read_only=True)
    participant2_data = UserSerializer(source='participant2', read_only=True)
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()
    
    class Meta:
        model = Conversation
        fields = ['id', 'participant1', 'participant2', 'participant1_data', 'participant2_data', 
                  'created_at', 'updated_at', 'last_message', 'unread_count']
        read_only_fields = ['id', 'created_at', 'updated_at']
    
    def get_last_message(self, obj):
        """Get the last message in the conversation"""
        last_msg = obj.messages.last()
        if last_msg:
            return MessageSerializer(last_msg).data
        return None
    
    def get_unread_count(self, obj):
        """Get count of unread messages for the current user"""
        request = self.context.get('request')
        if request and request.user:
            from django.db.models import Q
            return obj.messages.filter(
                ~Q(sender=request.user),
                read_at__isnull=True
            ).count()
        return 0


class CreateConversationSerializer(serializers.Serializer):
    """Serializer for creating a new conversation"""
    participant_id = serializers.IntegerField()
    
    def validate_participant_id(self, value):
        """Validate that participant exists and is not the current user"""
        request = self.context.get('request')
        if request and request.user:
            if value == request.user.id:
                raise serializers.ValidationError("Cannot create conversation with yourself.")
            try:
                User.objects.get(id=value)
            except User.DoesNotExist:
                raise serializers.ValidationError("User does not exist.")
        return value


# Group Messaging Serializers
class GroupMemberSerializer(serializers.ModelSerializer):
    """Serializer for group members"""
    user_data = serializers.SerializerMethodField()
    
    class Meta:
        model = GroupMember
        fields = ['id', 'user', 'user_data', 'role', 'joined_at']
        read_only_fields = ['id', 'joined_at']
    
    def get_user_data(self, obj):
        return {
            'id': obj.user.id,
            'username': obj.user.username,
            'email': obj.user.email,
            'account_type': obj.user.account_type,
        }


class GroupMessageSerializer(serializers.ModelSerializer):
    """Serializer for group messages"""
    sender_data = serializers.SerializerMethodField()
    
    class Meta:
        model = GroupMessage
        fields = ['id', 'group', 'sender', 'sender_data', 'content', 'created_at']
        read_only_fields = ['id', 'sender', 'created_at']
    
    def get_sender_data(self, obj):
        return {
            'id': obj.sender.id,
            'username': obj.sender.username,
        }


class GroupConversationSerializer(serializers.ModelSerializer):
    """Serializer for group conversations"""
    members_data = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    created_by_data = serializers.SerializerMethodField()
    my_role = serializers.SerializerMethodField()
    
    class Meta:
        model = GroupConversation
        fields = ['id', 'name', 'description', 'invite_code', 'created_by', 'created_by_data', 
                  'members_data', 'member_count', 'last_message', 'my_role', 'created_at', 'updated_at']
        read_only_fields = ['id', 'invite_code', 'created_by', 'created_at', 'updated_at']
    
    def get_members_data(self, obj):
        members = obj.members.select_related('user').all()
        return GroupMemberSerializer(members, many=True).data
    
    def get_member_count(self, obj):
        return obj.members.count()
    
    def get_last_message(self, obj):
        last_msg = obj.messages.order_by('-created_at').first()
        if last_msg:
            return {
                'content': last_msg.content,
                'sender_username': last_msg.sender.username,
                'created_at': last_msg.created_at,
            }
        return None
    
    def get_created_by_data(self, obj):
        if obj.created_by:
            return {
                'id': obj.created_by.id,
                'username': obj.created_by.username,
            }
        return None
    
    def get_my_role(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            membership = obj.members.filter(user=request.user).first()
            if membership:
                return membership.role
        return None


class CreateGroupSerializer(serializers.ModelSerializer):
    """Serializer for creating a new group"""
    
    class Meta:
        model = GroupConversation
        fields = ['name', 'description']
    
    def create(self, validated_data):
        user = self.context['request'].user
        group = GroupConversation.objects.create(
            **validated_data,
            created_by=user
        )
        # Generate invite code
        group.generate_invite_code()
        # Add creator as admin
        GroupMember.objects.create(group=group, user=user, role='admin')
        return group


class FavoriteVideoSerializer(serializers.ModelSerializer):
    """Serializer for favorite videos"""
    video_data = VideoSerializer(source='video', read_only=True)
    
    class Meta:
        model = FavoriteVideo
        fields = ['id', 'user', 'video', 'video_data', 'created_at']
        read_only_fields = ['id', 'user', 'created_at']


class CreateMessageSerializer(serializers.ModelSerializer):
    """Serializer for creating a new message"""
    
    class Meta:
        model = Message
        fields = ['content']
    
    def validate_content(self, value):
        """Validate message content"""
        if not value or not value.strip():
            raise serializers.ValidationError("Message content cannot be empty.")
        if len(value) > Message.MAX_CONTENT_LENGTH:
            raise serializers.ValidationError(f"Message cannot exceed {Message.MAX_CONTENT_LENGTH} characters.")
        return value.strip()


class PostReportSerializer(serializers.ModelSerializer):
    """Serializer for post reports"""
    reporter_username = serializers.CharField(source='reporter.username', read_only=True)
    video_title = serializers.CharField(source='video.title', read_only=True)
    video_owner_username = serializers.CharField(source='video.user.username', read_only=True)
    reason_display = serializers.CharField(source='get_reason_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    
    class Meta:
        model = PostReport
        fields = [
            'id', 'reporter', 'reporter_username', 'video', 'video_title', 'video_owner_username',
            'reason', 'reason_display', 'note', 'status', 'status_display', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'reporter', 'created_at', 'updated_at']


class CreatePostReportSerializer(serializers.ModelSerializer):
    """Serializer for creating a post report"""
    video_id = serializers.IntegerField(write_only=True)
    
    class Meta:
        model = PostReport
        fields = ['video_id', 'reason', 'note']
    
    def validate_video_id(self, value):
        """Validate that the video exists"""
        try:
            Video.objects.get(id=value)
        except Video.DoesNotExist:
            raise serializers.ValidationError("Video does not exist.")
        return value
    
    def validate_reason(self, value):
        """Validate reason is one of the allowed choices"""
        valid_reasons = [choice[0] for choice in PostReport.REASON_CHOICES]
        if value not in valid_reasons:
            raise serializers.ValidationError(f"Invalid reason. Must be one of: {valid_reasons}")
        return value
    
    def create(self, validated_data):
        video_id = validated_data.pop('video_id')
        video = Video.objects.get(id=video_id)
        validated_data['video'] = video
        validated_data['reporter'] = self.context['request'].user
        return super().create(validated_data)


class UpdatePostReportStatusSerializer(serializers.ModelSerializer):
    """Serializer for updating post report status (admin only)"""
    
    class Meta:
        model = PostReport
        fields = ['status']
    
    def validate_status(self, value):
        """Validate status is one of the allowed choices"""
        valid_statuses = [choice[0] for choice in PostReport.STATUS_CHOICES]
        if value not in valid_statuses:
            raise serializers.ValidationError(f"Invalid status. Must be one of: {valid_statuses}")
        return value

