from rest_framework import serializers
from django.contrib.auth import authenticate
from .models import User, Conversation, Message


class UserSerializer(serializers.ModelSerializer):
    """Serializer for user data"""
    account_type_display = serializers.CharField(source='get_account_type_display', read_only=True)
    
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'account_type', 'account_type_display', 'date_joined', 'created_at']
        read_only_fields = ['id', 'date_joined', 'created_at']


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
