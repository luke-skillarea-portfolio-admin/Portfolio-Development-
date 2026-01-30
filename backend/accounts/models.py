from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q
from django.core.exceptions import ValidationError


class User(AbstractUser):
    """User model with account types: user, talent, agency, agency_talent, admin"""
    ACCOUNT_TYPE_CHOICES = [
        ('user', 'User'),
        ('talent', 'Talent'),
        ('agency', 'Agency'),
        ('agency_talent', 'Agency Talent'),
        ('admin', 'Admin'),
    ]

    PRIVACY_CHOICES = [
        ('public', 'Public'),      # Visible to everyone
        ('private', 'Private'),    # Only visible to approved followers
        ('hidden', 'Hidden'),      # Not discoverable, direct link only
    ]

    email = models.EmailField(unique=True)
    account_type = models.CharField(
        max_length=20,
        choices=ACCOUNT_TYPE_CHOICES,
        default='talent'
    )
    privacy_setting = models.CharField(
        max_length=10,
        choices=PRIVACY_CHOICES,
        default='public'
    )
    agency = models.ForeignKey(
        'self',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='agency_talents',
        limit_choices_to={'account_type': 'agency'}
    )
    bio = models.TextField(blank=True, default='')
    genre = models.CharField(max_length=100, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'users'
        constraints = [
            models.UniqueConstraint(
                fields=['account_type'],
                condition=Q(account_type='admin'),
                name='unique_admin_account_type',
            )
        ]
    
    def __str__(self):
        return self.username


class Conversation(models.Model):
    """Represents a conversation between two users"""
    participant1 = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='conversations_as_p1'
    )
    participant2 = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='conversations_as_p2'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'conversations'
        unique_together = ['participant1', 'participant2']
        ordering = ['-updated_at']
    
    def get_other_participant(self, user):
        """Helper to get the other participant"""
        return self.participant2 if self.participant1 == user else self.participant1
    
    def __str__(self):
        return f"Conversation between {self.participant1.username} and {self.participant2.username}"


class Message(models.Model):
    """Individual message within a conversation"""
    MAX_CONTENT_LENGTH = 2000  # Character limit

    ATTACHMENT_TYPE_CHOICES = [
        ('none', 'None'),
        ('photo', 'Photo'),
        ('video', 'Video'),
    ]

    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='messages'
    )
    sender = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='sent_messages'
    )
    content = models.TextField(max_length=MAX_CONTENT_LENGTH, blank=True, default='')
    attachment_type = models.CharField(
        max_length=10,
        choices=ATTACHMENT_TYPE_CHOICES,
        default='none'
    )
    attachment_url = models.URLField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'messages'
        ordering = ['created_at']
        indexes = [
            models.Index(fields=['conversation', 'created_at']),
        ]

    def __str__(self):
        return f"Message from {self.sender.username} at {self.created_at}"


class Video(models.Model):
    """Video uploaded by a user"""
    PRIVACY_CHOICES = [
        ('public', 'Public'),      # Visible to everyone
        ('private', 'Private'),    # Only visible to owner and granted users
        ('hidden', 'Hidden'),      # Only visible to owner
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='videos')
    video_url = models.URLField()
    title = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    privacy = models.CharField(max_length=10, choices=PRIVACY_CHOICES, default='public')
    created_at = models.DateTimeField(auto_now_add=True)
    duration = models.FloatField(null=True, blank=True)  # seconds
    width = models.IntegerField(null=True, blank=True)
    height = models.IntegerField(null=True, blank=True)

    class Meta:
        db_table = 'videos'
        ordering = ['-created_at']

    def __str__(self):
        return f"Video by {self.user.username} at {self.created_at}"

    def can_view(self, user):
        """Check if a user can view this video"""
        if self.privacy == 'public':
            return True
        if self.privacy == 'hidden':
            return user and user == self.user
        if self.privacy == 'private':
            if not user:
                return False
            if user == self.user:
                return True
            # Check if user has been granted access
            return VideoAccessPermission.objects.filter(video=self, granted_to=user).exists()
        return False


class PhotoPost(models.Model):
    """A photo-based post that can contain up to 5 images."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='photo_posts')
    title = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'photo_posts'
        ordering = ['-created_at']

    def __str__(self):
        return f"PhotoPost by {self.user.username} at {self.created_at}"


class Photo(models.Model):
    """Individual photo belonging to a `PhotoPost`."""
    post = models.ForeignKey(PhotoPost, on_delete=models.CASCADE, related_name='photos')
    image_url = models.URLField()
    order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = 'photos'
        ordering = ['order', 'id']

    def clean(self):
        # Enforce max 5 photos per post at validation time if used manually
        if self.post and self.post.photos.count() >= 5 and not self.pk:
            raise ValidationError('A post can contain at most 5 photos.')

    def __str__(self):
        return f"Photo {self.id} for post {self.post_id}"


class PostReport(models.Model):
    """Report submitted by a user against a video post"""
    STATUS_CHOICES = [
        ('pending', 'Pending Review'),
        ('reviewed', 'Reviewed'),
        ('resolved', 'Resolved'),
        ('dismissed', 'Dismissed'),
    ]
    
    REASON_CHOICES = [
        ('spam', 'Spam or misleading'),
        ('harassment', 'Harassment or bullying'),
        ('inappropriate', 'Inappropriate content'),
        ('violence', 'Violence or dangerous acts'),
        ('copyright', 'Copyright violation'),
        ('other', 'Other'),
    ]
    
    reporter = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='post_reports_submitted'
    )
    video = models.ForeignKey(
        Video,
        on_delete=models.CASCADE,
        related_name='reports'
    )
    reason = models.CharField(max_length=50, choices=REASON_CHOICES)
    note = models.TextField(blank=True, null=True)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'post_reports'
        ordering = ['-created_at']
    
    def __str__(self):
        return f"Report by {self.reporter.username} on video {self.video.id}"


class VideoAccessPermission(models.Model):
    """Tracks which users have been granted access to private videos"""
    video = models.ForeignKey(
        Video,
        on_delete=models.CASCADE,
        related_name='access_permissions'
    )
    granted_to = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='video_access_granted'
    )
    granted_by = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='video_access_given'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'video_access_permissions'
        unique_together = ['video', 'granted_to']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.granted_to.username} has access to video {self.video.id}"


class VideoAccessRequest(models.Model):
    """Tracks access requests from users wanting to view private videos"""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('denied', 'Denied'),
    ]

    video = models.ForeignKey(
        Video,
        on_delete=models.CASCADE,
        related_name='access_requests'
    )
    requester = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='video_access_requests'
    )
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='pending')
    message = models.TextField(blank=True, null=True)  # Optional message from requester
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'video_access_requests'
        unique_together = ['video', 'requester']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.requester.username} requested access to video {self.video.id} ({self.status})"


class FavoriteVideo(models.Model):
    """User's favorited/saved videos"""
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='favorite_videos'
    )
    video = models.ForeignKey(
        Video,
        on_delete=models.CASCADE,
        related_name='favorited_by'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        db_table = 'favorite_videos'
        ordering = ['-created_at']
        unique_together = ['user', 'video']
    
    def __str__(self):
        return f"{self.user.username} favorited video {self.video.id}"


class FavoriteTalent(models.Model):
    """User's favorited/saved talents/profiles"""
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='favorite_talents'
    )
    talent = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='favorited_by_users'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'favorite_talents'
        ordering = ['-created_at']
        unique_together = ['user', 'talent']

    def __str__(self):
        return f"{self.user.username} favorited {self.talent.username}"


class GroupConversation(models.Model):
    """Group chat conversation"""
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True, null=True)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name='created_groups'
    )
    invite_code = models.CharField(max_length=32, unique=True, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'group_conversations'
        ordering = ['-updated_at']
    
    def generate_invite_code(self):
        import secrets
        self.invite_code = secrets.token_urlsafe(16)
        self.save()
        return self.invite_code
    
    def __str__(self):
        return f"Group: {self.name}"


class GroupMember(models.Model):
    """Membership in a group conversation"""
    ROLE_CHOICES = [
        ('admin', 'Admin'),
        ('member', 'Member'),
        ('pending', 'Pending Approval'),
    ]
    
    group = models.ForeignKey(
        GroupConversation,
        on_delete=models.CASCADE,
        related_name='members'
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='group_memberships'
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='member')
    joined_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        db_table = 'group_members'
        unique_together = ['group', 'user']
        ordering = ['joined_at']
    
    def __str__(self):
        return f"{self.user.username} in {self.group.name} ({self.role})"


class GroupMessage(models.Model):
    """Message within a group conversation"""
    MAX_CONTENT_LENGTH = 2000

    ATTACHMENT_TYPE_CHOICES = [
        ('none', 'None'),
        ('photo', 'Photo'),
        ('video', 'Video'),
    ]

    group = models.ForeignKey(
        GroupConversation,
        on_delete=models.CASCADE,
        related_name='messages'
    )
    sender = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='group_messages_sent'
    )
    content = models.TextField(max_length=MAX_CONTENT_LENGTH, blank=True, default='')
    attachment_type = models.CharField(
        max_length=10,
        choices=ATTACHMENT_TYPE_CHOICES,
        default='none'
    )
    attachment_url = models.URLField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'group_messages'
        ordering = ['created_at']
        indexes = [
            models.Index(fields=['group', 'created_at']),
        ]

    def __str__(self):
        return f"Group message from {self.sender.username} in {self.group.name}"


class MessageReport(models.Model):
    """Report submitted by a user against a message"""
    STATUS_CHOICES = [
        ('pending', 'Pending Review'),
        ('reviewed', 'Reviewed'),
        ('resolved', 'Resolved'),
        ('dismissed', 'Dismissed'),
    ]

    REASON_CHOICES = [
        ('spam', 'Spam or misleading'),
        ('harassment', 'Harassment or bullying'),
        ('inappropriate', 'Inappropriate content'),
        ('violence', 'Violence or dangerous acts'),
        ('hate_speech', 'Hate speech'),
        ('other', 'Other'),
    ]

    reporter = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='message_reports_submitted'
    )
    message = models.ForeignKey(
        Message,
        on_delete=models.CASCADE,
        related_name='reports',
        null=True,
        blank=True
    )
    group_message = models.ForeignKey(
        GroupMessage,
        on_delete=models.CASCADE,
        related_name='reports',
        null=True,
        blank=True
    )
    reported_user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='message_reports_against'
    )
    reason = models.CharField(max_length=50, choices=REASON_CHOICES)
    note = models.TextField(blank=True, null=True)
    message_content = models.TextField(blank=True)  # Store message content for reference
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'message_reports'
        ordering = ['-created_at']

    def clean(self):
        if not self.message and not self.group_message:
            raise ValidationError('Either message or group_message must be set.')
        if self.message and self.group_message:
            raise ValidationError('Only one of message or group_message should be set.')

    def __str__(self):
        return f"Message report by {self.reporter.username} against {self.reported_user.username}"

