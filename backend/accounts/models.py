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
    
    email = models.EmailField(unique=True)
    account_type = models.CharField(
        max_length=20,
        choices=ACCOUNT_TYPE_CHOICES,
        default='talent'
    )
    agency = models.ForeignKey(
        'self',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='agency_talents',
        limit_choices_to={'account_type': 'agency'}
    )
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
    content = models.TextField(max_length=MAX_CONTENT_LENGTH)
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
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='videos')
    video_url = models.URLField()
    title = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    duration = models.FloatField(null=True, blank=True)  # seconds
    width = models.IntegerField(null=True, blank=True)
    height = models.IntegerField(null=True, blank=True)

    class Meta:
        db_table = 'videos'
        ordering = ['-created_at']

    def __str__(self):
        return f"Video by {self.user.username} at {self.created_at}"


class ProfileReport(models.Model):
    """Report submitted by a user against another user's profile"""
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
        ('impersonation', 'Impersonation'),
        ('copyright', 'Copyright violation'),
        ('other', 'Other'),
    ]
    
    reporter = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='reports_submitted'
    )
    reported_user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='reports_received'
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
        db_table = 'profile_reports'
        ordering = ['-created_at']
    
    def __str__(self):
        return f"Report by {self.reporter.username} against {self.reported_user.username}"
