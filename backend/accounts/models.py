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
        ('superadmin', 'Super Admin'),
    ]

    PRIVACY_CHOICES = [
        ('public', 'Public'),      # Visible to everyone
        ('private', 'Private'),    # Profile private, content requires access
        ('hidden', 'Hidden'),      # Profile not discoverable, but accessible via direct link
    ]

    AGENCY_TIER_CHOICES = [
        ('tier1', 'Tier 1'),  # $39.99/month
        ('tier2', 'Tier 2'),  # $69.99/month
    ]

    email = models.EmailField()  # Remove unique constraint to allow talent + agency_talent per email
    account_type = models.CharField(
        max_length=20,
        choices=ACCOUNT_TYPE_CHOICES,
        default='user'
    )
    privacy_setting = models.CharField(
        max_length=10,
        choices=PRIVACY_CHOICES,
        default='public'
    )
    # Invite code for private folder access
    private_folder_invite_code = models.CharField(max_length=32, unique=True, blank=True, null=True)
    # Invite code for agency talent registration (only for agency accounts)
    agency_invite_code = models.CharField(max_length=32, unique=True, blank=True, null=True)
    agency = models.ForeignKey(
        'self',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='agency_talents',
        limit_choices_to={'account_type': 'agency'}
    )
    # Account linking for switching between talent and agency_talent accounts
    linked_account = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='linked_accounts'
    )
    bio = models.TextField(blank=True, default='')
    genre = models.CharField(max_length=100, blank=True, default='')
    profile_picture = models.URLField(max_length=500, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Agency tier (only for agency accounts)
    agency_tier = models.CharField(
        max_length=10,
        choices=AGENCY_TIER_CHOICES,
        null=True,
        blank=True
    )

    # Account type date tracking (when user became talent/agency)
    talent_date = models.DateTimeField(null=True, blank=True)  
    agency_date = models.DateTimeField(null=True, blank=True)  

    # Suspension fields
    is_suspended = models.BooleanField(default=False)
    suspended_date = models.DateTimeField(null=True, blank=True)
    suspension_note = models.TextField(blank=True, null=True)

    # Referral tracking
    referred_by = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='referrals_made'
    )
    
    # Collaboration count
    collaboration_count = models.PositiveIntegerField(default=0)

    # Stripe fields
    stripe_customer_id = models.CharField(max_length=255, blank=True, null=True)
    stripe_subscription_id = models.CharField(max_length=255, blank=True, null=True)
    subscription_status = models.CharField(max_length=50, blank=True, null=True)  # active, past_due, canceled, etc.
    subscription_current_period_end = models.DateTimeField(null=True, blank=True)
    upgraded_at = models.DateTimeField(null=True, blank=True)  # When user upgraded to Talent/Agency via subscription

    # Email verification (OTP + link token; link is preferred, OTP kept for compat)
    is_email_verified = models.BooleanField(default=False)
    email_verification_code = models.CharField(max_length=6, blank=True, null=True)
    email_verification_token = models.CharField(max_length=64, blank=True, null=True, unique=True, db_index=True)
    email_verification_expires_at = models.DateTimeField(null=True, blank=True)
    email_verification_attempts = models.PositiveIntegerField(default=0)
    email_verification_sent_at = models.DateTimeField(null=True, blank=True)

    # Password reset (OTP)
    password_reset_code = models.CharField(max_length=6, blank=True, null=True)
    password_reset_expires_at = models.DateTimeField(null=True, blank=True)
    password_reset_attempts = models.PositiveIntegerField(default=0)
    password_reset_sent_at = models.DateTimeField(null=True, blank=True)

    # Notification preferences
    email_notifications_enabled = models.BooleanField(default=True)
    
    class Meta:
        db_table = 'users'
        constraints = [
            # Each email can only have one admin account
            models.UniqueConstraint(
                fields=['email'],
                condition=Q(account_type='admin'),
                name='unique_email_admin',
            ),
            # Each email can only have one user account
            models.UniqueConstraint(
                fields=['email'],
                condition=Q(account_type='user'),
                name='unique_email_user',
            ),
            # No per-email limit on agency accounts: any account may buy an
            # Agency plan, even if another account with this email already has one.
            # Each email can only have one talent account
            models.UniqueConstraint(
                fields=['email'],
                condition=Q(account_type='talent'),
                name='unique_email_talent',
            ),
            # Each email can only have one agency_talent account
            models.UniqueConstraint(
                fields=['email'],
                condition=Q(account_type='agency_talent'),
                name='unique_email_agency_talent',
            ),
            # Username must be unique across all account types
            models.UniqueConstraint(
                fields=['username'],
                name='unique_username',
            ),
        ]
    
    def __str__(self):
        return self.username

    def get_collaboration_count(self):
        """Number of DM conversations where BOTH parties have sent at least one
        message. Symmetric — Alice DMing Bob counts once for each of them once
        Bob replies. Computed live so it always matches reality (the legacy
        `collaboration_count` denormalized field drifts and is ignored)."""
        return _qualifying_collab_conversations(self).count()

    def generate_private_folder_invite_code(self):
        """Generate a unique invite code for private folder access"""
        import secrets
        self.private_folder_invite_code = secrets.token_urlsafe(16)
        self.save(update_fields=['private_folder_invite_code'])
        return self.private_folder_invite_code

    def generate_email_verification_code(self):
        """Generate a 6-digit OTP for email verification. 10 min expiry."""
        import secrets
        from datetime import timedelta
        from django.utils import timezone
        code = f"{secrets.randbelow(1_000_000):06d}"
        self.email_verification_code = code
        self.email_verification_expires_at = timezone.now() + timedelta(minutes=10)
        self.email_verification_attempts = 0
        self.email_verification_sent_at = timezone.now()
        self.save(update_fields=[
            'email_verification_code',
            'email_verification_expires_at',
            'email_verification_attempts',
            'email_verification_sent_at',
        ])
        return code

    def verify_email_code(self, submitted_code):
        """Verify submitted OTP. Returns (ok: bool, reason: str)."""
        from django.utils import timezone
        if self.is_email_verified:
            return True, 'already_verified'
        if not self.email_verification_code or not self.email_verification_expires_at:
            return False, 'no_code_pending'
        if timezone.now() > self.email_verification_expires_at:
            return False, 'expired'
        if self.email_verification_attempts >= 5:
            return False, 'too_many_attempts'
        # Constant-time-ish comparison
        if str(submitted_code).strip() != self.email_verification_code:
            self.email_verification_attempts += 1
            self.save(update_fields=['email_verification_attempts'])
            return False, 'invalid_code'
        self.is_email_verified = True
        self.email_verification_code = None
        self.email_verification_expires_at = None
        self.email_verification_attempts = 0
        self.save(update_fields=[
            'is_email_verified',
            'email_verification_code',
            'email_verification_expires_at',
            'email_verification_attempts',
        ])
        return True, 'verified'

    def can_resend_verification(self):
        """Rate-limit resends to 1 per 60 seconds. Returns (ok, seconds_remaining)."""
        from django.utils import timezone
        if not self.email_verification_sent_at:
            return True, 0
        delta = (timezone.now() - self.email_verification_sent_at).total_seconds()
        if delta >= 60:
            return True, 0
        return False, int(60 - delta)

    def generate_email_verification_token(self):
        """Generate an opaque URL-safe token for email verification. 24h expiry.

        Also clears any pending OTP so only one verification path is active.
        """
        import secrets
        from datetime import timedelta
        from django.utils import timezone
        token = secrets.token_urlsafe(32)
        self.email_verification_token = token
        self.email_verification_code = None
        self.email_verification_expires_at = timezone.now() + timedelta(hours=24)
        self.email_verification_attempts = 0
        self.email_verification_sent_at = timezone.now()
        self.save(update_fields=[
            'email_verification_token',
            'email_verification_code',
            'email_verification_expires_at',
            'email_verification_attempts',
            'email_verification_sent_at',
        ])
        return token

    def verify_email_token(self, submitted_token):
        """Verify a submitted email-link token. Returns (ok: bool, reason: str)."""
        import hmac
        from django.utils import timezone
        if self.is_email_verified:
            return True, 'already_verified'
        if not self.email_verification_token or not self.email_verification_expires_at:
            return False, 'no_token_pending'
        if timezone.now() > self.email_verification_expires_at:
            return False, 'expired'
        if not hmac.compare_digest(str(submitted_token or ''), str(self.email_verification_token)):
            return False, 'invalid_token'
        self.is_email_verified = True
        self.email_verification_token = None
        self.email_verification_code = None
        self.email_verification_expires_at = None
        self.email_verification_attempts = 0
        self.save(update_fields=[
            'is_email_verified',
            'email_verification_token',
            'email_verification_code',
            'email_verification_expires_at',
            'email_verification_attempts',
        ])
        return True, 'verified'

    def generate_password_reset_code(self):
        """Generate a 6-digit OTP for password reset. 10 min expiry."""
        import secrets
        from datetime import timedelta
        from django.utils import timezone
        code = f"{secrets.randbelow(1_000_000):06d}"
        self.password_reset_code = code
        self.password_reset_expires_at = timezone.now() + timedelta(minutes=10)
        self.password_reset_attempts = 0
        self.password_reset_sent_at = timezone.now()
        self.save(update_fields=[
            'password_reset_code',
            'password_reset_expires_at',
            'password_reset_attempts',
            'password_reset_sent_at',
        ])
        return code

    def verify_password_reset_code(self, submitted_code):
        """Check a submitted reset OTP without consuming it. Returns (ok, reason)."""
        from django.utils import timezone
        if not self.password_reset_code or not self.password_reset_expires_at:
            return False, 'no_code_pending'
        if timezone.now() > self.password_reset_expires_at:
            return False, 'expired'
        if self.password_reset_attempts >= 5:
            return False, 'too_many_attempts'
        if str(submitted_code).strip() != self.password_reset_code:
            self.password_reset_attempts += 1
            self.save(update_fields=['password_reset_attempts'])
            return False, 'invalid_code'
        return True, 'ok'

    def consume_password_reset(self):
        """Clear reset state after a successful password change."""
        self.password_reset_code = None
        self.password_reset_expires_at = None
        self.password_reset_attempts = 0
        self.save(update_fields=[
            'password_reset_code',
            'password_reset_expires_at',
            'password_reset_attempts',
        ])

    def can_resend_password_reset(self):
        """Rate-limit reset sends to 1 per 60 seconds."""
        from django.utils import timezone
        if not self.password_reset_sent_at:
            return True, 0
        delta = (timezone.now() - self.password_reset_sent_at).total_seconds()
        if delta >= 60:
            return True, 0
        return False, int(60 - delta)

    def generate_agency_invite_code(self):
        """Generate a unique invite code for agency talent registration (agencies only)"""
        if self.account_type != 'agency':
            raise ValueError("Only agency accounts can generate agency invite codes")
        import secrets
        self.agency_invite_code = secrets.token_urlsafe(16)
        self.save(update_fields=['agency_invite_code'])
        return self.agency_invite_code

    @classmethod
    def get_agency_from_invite_code(cls, invite_code):
        """Get agency from invite code"""
        try:
            return cls.objects.get(agency_invite_code=invite_code, account_type='agency')
        except cls.DoesNotExist:
            return None

    def get_linked_talent_accounts(self):
        """Get linked talent accounts for the same email (talent + agency_talent)"""
        if self.account_type not in ['talent', 'agency_talent']:
            return User.objects.none()
        
        return User.objects.filter(
            email=self.email,
            account_type__in=['talent', 'agency_talent']
        ).exclude(id=self.id)

    def can_switch_account_type(self):
        """Check if user can switch between talent and agency_talent"""
        if self.account_type not in ['talent', 'agency_talent']:
            return False
        
        # Check if there's a linked account
        return self.linked_account is not None

    def get_switchable_account(self):
        """Get the linked account for switching"""
        if not self.can_switch_account_type():
            return None
            
        return self.linked_account


class PrivateFolderAccess(models.Model):
    """Tracks which users have been granted access to a user's private folder"""
    owner = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='private_folder_access_granted'
    )
    granted_to = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='private_folder_access_received'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'private_folder_access'
        unique_together = ['owner', 'granted_to']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.granted_to.username} has access to {self.owner.username}'s private folder"


class PrivateFolderAccessRequest(models.Model):
    """Tracks access requests from users wanting to view someone's private folder"""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('denied', 'Denied'),
    ]

    owner = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='private_folder_access_requests_received'
    )
    requester = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='private_folder_access_requests_sent'
    )
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='pending')
    message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'private_folder_access_requests'
        unique_together = ['owner', 'requester']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.requester.username} requested access to {self.owner.username}'s private folder ({self.status})"


class ProfileAccess(models.Model):
    """Tracks which users have been granted access to view a private profile"""
    profile_owner = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='profile_access_granted'
    )
    granted_to = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='profile_access_received'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'profile_access'
        unique_together = ['profile_owner', 'granted_to']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.granted_to.username} can view {self.profile_owner.username}'s profile"


class ProfileAccessRequest(models.Model):
    """Tracks access requests from users wanting to view a private profile"""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('denied', 'Denied'),
    ]

    profile_owner = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='profile_access_requests_received'
    )
    requester = models.ForeignKey(
        'User',
        on_delete=models.CASCADE,
        related_name='profile_access_requests_sent'
    )
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='pending')
    message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'profile_access_requests'
        unique_together = ['profile_owner', 'requester']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.requester.username} requested access to {self.profile_owner.username}'s profile ({self.status})"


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
    # Timestamp of the last "you haven't replied yet" reminder email sent
    # to each side. Null means no reminder has been sent in the current batch.
    p1_reminder_sent_at = models.DateTimeField(null=True, blank=True)
    p2_reminder_sent_at = models.DateTimeField(null=True, blank=True)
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
        ('audio', 'Audio'),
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
    reply_to = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='replies'
    )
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


class Subfolder(models.Model):
    """Subfolder within a user's public or private section"""
    PRIVACY_CHOICES = [
        ('public', 'Public'),      # Visible to everyone
        ('private', 'Private'),    # Visible only with permission
        ('hidden', 'Hidden'),      # Unlisted, accessible only via direct link
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='subfolders')
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    privacy = models.CharField(max_length=10, choices=PRIVACY_CHOICES, default='public')
    privacy_type = models.CharField(max_length=10, choices=PRIVACY_CHOICES, default='public')  # Deprecated, keeping for migration
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'subfolders'
        ordering = ['-created_at']
        unique_together = ['user', 'name', 'privacy_type']

    def __str__(self):
        return f"Subfolder '{self.name}' ({self.privacy_type}) by {self.user.username}"

    def can_view(self, viewing_user):
        """Check if a user can view this subfolder and its contents"""
        privacy = self.privacy or self.privacy_type  # Use new privacy field, fallback to old
        if privacy == 'public':
            return True
        if privacy == 'hidden':
            # Hidden folders are accessible if you have the link
            # For now, treat as accessible if you're the owner or have been granted access
            if not viewing_user:
                return False
            if viewing_user == self.user:
                return True
            return SubfolderAccessPermission.objects.filter(subfolder=self, granted_to=viewing_user).exists()
        # Private subfolder
        if not viewing_user:
            return False
        if viewing_user == self.user:
            return True
        # Check if user has been granted access
        return SubfolderAccessPermission.objects.filter(subfolder=self, granted_to=viewing_user).exists()


# Agency approval of agency-talent posts. Only `approved` posts are shown to
# anyone besides the poster and their agency; everything else is approved
# on creation.
POST_APPROVAL_CHOICES = [
    ('approved', 'Approved'),
    ('pending', 'Pending approval'),
    ('declined', 'Declined'),
]


class Video(models.Model):
    """Video uploaded by a user"""
    PRIVACY_CHOICES = [
        ('public', 'Public'),      # In public folder
        ('private', 'Private'),    # In private folder
        ('hidden', 'Hidden'),      # In hidden folder (not discoverable)
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='videos')
    privacy = models.CharField(max_length=10, choices=PRIVACY_CHOICES, default='public')
    subfolder = models.ForeignKey(Subfolder, on_delete=models.SET_NULL, null=True, blank=True, related_name='videos')
    folder = models.ForeignKey('PostFolder', on_delete=models.SET_NULL, null=True, blank=True, related_name='videos')
    video_url = models.URLField()
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    duration = models.FloatField(null=True, blank=True)
    width = models.IntegerField(null=True, blank=True)
    height = models.IntegerField(null=True, blank=True)

    is_suspended = models.BooleanField(default=False)
    suspended_at = models.DateTimeField(null=True, blank=True)
    suspension_reason = models.TextField(blank=True, null=True)

    approval_status = models.CharField(max_length=10, choices=POST_APPROVAL_CHOICES, default='approved', db_index=True)

    class Meta:
        db_table = 'videos'
        ordering = ['-created_at']

    def __str__(self):
        return f"Video by {self.user.username} at {self.created_at}"

    def can_view(self, viewing_user):
        """Check if a user can view this video"""
        if self.subfolder:
            return self.subfolder.can_view(viewing_user)
        if self.privacy == 'public':
            return True
        if not viewing_user:
            return False
        return viewing_user == self.user


class PhotoPost(models.Model):
    """A photo-based post that can contain up to 5 images"""
    PRIVACY_CHOICES = [
        ('public', 'Public'),
        ('private', 'Private'),
        ('hidden', 'Hidden'),      # In hidden folder (not discoverable)
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='photo_posts')
    privacy = models.CharField(max_length=10, choices=PRIVACY_CHOICES, default='public')
    subfolder = models.ForeignKey(Subfolder, on_delete=models.SET_NULL, null=True, blank=True, related_name='photo_posts')
    folder = models.ForeignKey('PostFolder', on_delete=models.SET_NULL, null=True, blank=True, related_name='photo_posts')
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    # Post suspension fields
    is_suspended = models.BooleanField(default=False)
    suspended_at = models.DateTimeField(null=True, blank=True)
    suspension_reason = models.TextField(blank=True, null=True)

    approval_status = models.CharField(max_length=10, choices=POST_APPROVAL_CHOICES, default='approved', db_index=True)

    class Meta:
        db_table = 'photo_posts'
        ordering = ['-created_at']

    def __str__(self):
        return f"PhotoPost by {self.user.username} at {self.created_at}"

    def can_view(self, viewing_user):
        """Check if a user can view this post"""
        if self.subfolder:
            return self.subfolder.can_view(viewing_user)
        if self.privacy == 'public':
            return True
        if not viewing_user:
            return False
        return viewing_user == self.user


class Photo(models.Model):
    """A single media item belonging to a `PhotoPost`.

    Historically photo-only (hence the model name). Now stores mixed media —
    photo, video, or GIF — via `media_type`, with the same URL column.
    The name is kept for schema stability.
    """
    MEDIA_TYPE_CHOICES = [
        ('photo', 'Photo'),
        ('video', 'Video'),
        ('gif', 'GIF'),
    ]
    # Per-post limits — posting roles get the higher limit; everyone else stays at 5.
    MAX_ITEMS_TALENT = 30
    MAX_ITEMS_DEFAULT = 5

    post = models.ForeignKey(PhotoPost, on_delete=models.CASCADE, related_name='photos')
    image_url = models.URLField()
    media_type = models.CharField(max_length=10, choices=MEDIA_TYPE_CHOICES, default='photo')
    order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = 'photos'
        ordering = ['order', 'id']

    @classmethod
    def max_items_for(cls, user):
        """Return the per-post media cap for a given user.

        Talent, agency_talent and agency qualify for the 30-item ceiling.
        """
        acct = getattr(user, 'account_type', None)
        return cls.MAX_ITEMS_TALENT if acct in ('talent', 'agency_talent', 'agency') else cls.MAX_ITEMS_DEFAULT

    def clean(self):
        if self.post and not self.pk:
            cap = self.max_items_for(self.post.user)
            if self.post.photos.count() >= cap:
                raise ValidationError(f'A post can contain at most {cap} media items.')

    def __str__(self):
        return f"{self.media_type.title()} {self.id} for post {self.post_id}"


class PostReport(models.Model):
    """Report submitted by a user against a video or photo post"""
    STATUS_CHOICES = [
        ('pending', 'Pending Review'),
        ('reviewed', 'Reviewed'),
        ('resolved', 'Resolved'),
        ('suspended', 'Suspended'),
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
        related_name='reports',
        null=True,
        blank=True
    )
    photo_post = models.ForeignKey(
        PhotoPost,
        on_delete=models.CASCADE,
        related_name='reports',
        null=True,
        blank=True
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
        if self.video:
            return f"Report by {self.reporter.username} on video {self.video.id}"
        elif self.photo_post:
            return f"Report by {self.reporter.username} on photo post {self.photo_post.id}"
        return f"Report by {self.reporter.username}"


class SubfolderAccessPermission(models.Model):
    """Tracks which users have been granted access to private subfolders"""
    subfolder = models.ForeignKey(
        Subfolder,
        on_delete=models.CASCADE,
        related_name='access_permissions'
    )
    granted_to = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='subfolder_access_granted'
    )
    granted_by = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='subfolder_access_given'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'subfolder_access_permissions'
        unique_together = ['subfolder', 'granted_to']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.granted_to.username} has access to subfolder {self.subfolder.name}"


class SubfolderAccessRequest(models.Model):
    """Tracks access requests from users wanting to view private subfolders"""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('denied', 'Denied'),
    ]

    subfolder = models.ForeignKey(
        Subfolder,
        on_delete=models.CASCADE,
        related_name='access_requests'
    )
    requester = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='subfolder_access_requests'
    )
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='pending')
    message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'subfolder_access_requests'
        unique_together = ['subfolder', 'requester']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.requester.username} requested access to subfolder {self.subfolder.name} ({self.status})"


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


class FavoritePhotoPost(models.Model):
    """User's favorited photo posts. Mirrors FavoriteVideo so the two behave
    identically end-to-end (single toggle endpoint, single check endpoint)."""
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='favorite_photo_posts',
    )
    photo_post = models.ForeignKey(
        'PhotoPost',
        on_delete=models.CASCADE,
        related_name='favorited_by',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'favorite_photo_posts'
        ordering = ['-created_at']
        unique_together = ['user', 'photo_post']

    def __str__(self):
        return f"{self.user.username} favorited photo post {self.photo_post_id}"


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


class ProfileView(models.Model):
    """One row per (viewer, profile owner, calendar day).

    Deduped at day granularity so refreshing a profile a hundred times only
    counts once. Only recorded when the owner is on a paid role (talent /
    agency / agency_talent) and the viewer is not the owner themselves —
    the recording call in `user_profile_view` enforces both.
    """
    viewer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='profile_views_made',
    )
    profile_owner = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='profile_views_received',
    )
    viewed_on = models.DateField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'profile_views'
        constraints = [
            models.UniqueConstraint(
                fields=['viewer', 'profile_owner', 'viewed_on'],
                name='unique_profile_view_per_day',
            ),
        ]
        indexes = [
            # Owner-side monthly aggregations hit this index directly.
            models.Index(fields=['profile_owner', 'viewed_on']),
        ]

    def __str__(self):
        return f'{self.viewer.username} viewed {self.profile_owner.username} on {self.viewed_on}'


class PostView(models.Model):
    """One row per (viewer, post, calendar day) — same dedupe as ProfileView.

    A post is either a Video or a PhotoPost; exactly one FK is set.
    `post_owner` is denormalized so owner-side monthly totals need no join.
    """
    viewer = models.ForeignKey(User, on_delete=models.CASCADE, related_name='post_views_made')
    post_owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='post_views_received')
    video = models.ForeignKey(Video, on_delete=models.CASCADE, null=True, blank=True, related_name='views')
    photo_post = models.ForeignKey(PhotoPost, on_delete=models.CASCADE, null=True, blank=True, related_name='views')
    viewed_on = models.DateField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'post_views'
        constraints = [
            models.CheckConstraint(
                check=(
                    Q(video__isnull=False, photo_post__isnull=True)
                    | Q(video__isnull=True, photo_post__isnull=False)
                ),
                name='post_view_targets_one_post',
            ),
            models.UniqueConstraint(
                fields=['viewer', 'video', 'viewed_on'],
                condition=Q(video__isnull=False),
                name='unique_video_view_per_day',
            ),
            models.UniqueConstraint(
                fields=['viewer', 'photo_post', 'viewed_on'],
                condition=Q(photo_post__isnull=False),
                name='unique_photo_post_view_per_day',
            ),
        ]
        indexes = [models.Index(fields=['post_owner', 'viewed_on'])]

    def __str__(self):
        post = f'video {self.video_id}' if self.video_id else f'photo post {self.photo_post_id}'
        return f'{self.viewer.username} viewed {post} on {self.viewed_on}'


class FolderView(models.Model):
    """One row per (viewer, folder, calendar day) — same dedupe as ProfileView."""
    viewer = models.ForeignKey(User, on_delete=models.CASCADE, related_name='folder_views_made')
    folder_owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='folder_views_received')
    folder = models.ForeignKey(Subfolder, on_delete=models.CASCADE, related_name='views')
    viewed_on = models.DateField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'folder_views'
        constraints = [
            models.UniqueConstraint(
                fields=['viewer', 'folder', 'viewed_on'],
                name='unique_folder_view_per_day',
            ),
        ]
        indexes = [models.Index(fields=['folder_owner', 'viewed_on'])]

    def __str__(self):
        return f'{self.viewer.username} viewed folder {self.folder_id} on {self.viewed_on}'


# ---------------------------------------------------------------------------
# Email-based agency-talent invites
# ---------------------------------------------------------------------------
# Distinct from the shareable `agency_invite_code` on the User model: an
# invite here is tied to a specific email address, single-use, and expires.
# An agency creates one row per person they want to onboard as an
# agency_talent. Accepting the invite either promotes the invited user's
# existing account (auto-linked) or gates a fresh signup with that email.


class AgencyTalentInvite(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('accepted', 'Accepted'),
        ('canceled', 'Canceled'),
    ]

    agency = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='agency_talent_invites_sent',
    )
    email = models.EmailField(db_index=True)
    # Opaque URL-safe token used in the invitation link and matched in the
    # accept flow — never expose the primary key to the recipient.
    token = models.CharField(max_length=64, unique=True, db_index=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    message = models.TextField(blank=True, default='')
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='+',
    )

    class Meta:
        db_table = 'agency_talent_invites'
        ordering = ['-created_at']
        constraints = [
            # Only one pending invite per (agency, email) at a time — resending
            # cancels the old one instead of stacking up.
            models.UniqueConstraint(
                fields=['agency', 'email'],
                condition=Q(status='pending'),
                name='unique_pending_agency_talent_invite_per_email',
            ),
        ]

    def is_expired(self):
        from django.utils import timezone
        return self.expires_at is not None and timezone.now() >= self.expires_at

    def __str__(self):
        return f"Invite {self.email} -> {self.agency.username} ({self.status})"


# ---------------------------------------------------------------------------
# Instagram-style Saved posts + Collections
# ---------------------------------------------------------------------------
# A SavedPost is created once per (user, post) pair — it represents "this user
# has saved this post". SavedPostCollection joins that saved-post row to one or
# more user-owned SavedCollection buckets. Every user has an auto-created
# `is_default=True` "All Saved" collection that catches quick taps.


class SavedCollection(models.Model):
    """A named bucket a user files their saved posts into (like an Instagram
    collection). Each user has exactly one `is_default=True` row auto-created
    on first save; other collections are created by the user."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='saved_collections')
    name = models.CharField(max_length=100)
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'saved_collections'
        ordering = ['-is_default', '-updated_at']
        unique_together = [('user', 'name')]
        constraints = [
            # Enforce at most one default collection per user at the DB level.
            models.UniqueConstraint(
                fields=['user'],
                condition=Q(is_default=True),
                name='unique_default_saved_collection_per_user',
            ),
        ]

    def __str__(self):
        return f"{self.user.username} · {self.name}{' (default)' if self.is_default else ''}"

    @classmethod
    def get_or_create_default(cls, user):
        """Return the user's default 'All Saved' collection, creating it if
        this is their first save."""
        existing = cls.objects.filter(user=user, is_default=True).first()
        if existing:
            return existing
        # Avoid a UNIQUE (user, name) collision if the user happens to already
        # own a non-default collection literally named 'All Saved'.
        base_name = 'All Saved'
        name = base_name
        suffix = 1
        while cls.objects.filter(user=user, name=name).exists():
            suffix += 1
            name = f'{base_name} {suffix}'
        return cls.objects.create(user=user, name=name, is_default=True)


class SavedPost(models.Model):
    """A user saved a post. Exactly one of `video` or `photo_post` is set."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='saved_posts')
    video = models.ForeignKey(Video, on_delete=models.CASCADE, null=True, blank=True, related_name='saved_entries')
    photo_post = models.ForeignKey('PhotoPost', on_delete=models.CASCADE, null=True, blank=True, related_name='saved_entries')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'saved_posts'
        ordering = ['-created_at']
        constraints = [
            # At most one SavedPost row per (user, target).
            models.UniqueConstraint(
                fields=['user', 'video'],
                condition=Q(video__isnull=False),
                name='unique_saved_video_per_user',
            ),
            models.UniqueConstraint(
                fields=['user', 'photo_post'],
                condition=Q(photo_post__isnull=False),
                name='unique_saved_photo_post_per_user',
            ),
            # Exactly one of video / photo_post must be set (XOR).
            models.CheckConstraint(
                check=(
                    (Q(video__isnull=False) & Q(photo_post__isnull=True))
                    | (Q(video__isnull=True) & Q(photo_post__isnull=False))
                ),
                name='saved_post_exactly_one_target',
            ),
        ]

    def __str__(self):
        target = f'video={self.video_id}' if self.video_id else f'photo_post={self.photo_post_id}'
        return f'{self.user.username} saved {target}'


class SavedPostCollection(models.Model):
    """Many-to-many join between SavedPost and SavedCollection. A saved post
    is always in at least its user's default collection."""
    saved_post = models.ForeignKey(SavedPost, on_delete=models.CASCADE, related_name='collection_links')
    collection = models.ForeignKey(SavedCollection, on_delete=models.CASCADE, related_name='post_links')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'saved_post_collections'
        unique_together = [('saved_post', 'collection')]
        ordering = ['-created_at']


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
    # Rate-limits email notifications so we don't spam on chatty groups.
    last_email_notified_at = models.DateTimeField(null=True, blank=True)
    # Timestamp of the last "you haven't replied yet" reminder email sent
    # to this member for this group. Null means no reminder yet this batch.
    last_reminder_sent_at = models.DateTimeField(null=True, blank=True)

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
        ('audio', 'Audio'),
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
    reply_to = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='replies'
    )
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
        ('inappropriate', 'Inappropriate Message'),
        ('bullying', 'Bullying and Harassment'),
        ('fraudulent', 'Fraudulent Activity'),
        ('impersonation', 'Impersonation'),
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


class Collab(models.Model):
    """Collaboration between users"""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('active', 'Active'),
        ('completed', 'Completed'),
        ('cancelled', 'Cancelled'),
    ]

    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    creator = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='collabs_created'
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'collabs'
        ordering = ['-created_at']

    def __str__(self):
        return f"Collab: {self.title} by {self.creator.username}"


class CollabParticipant(models.Model):
    """Participant in a collaboration"""
    ROLE_CHOICES = [
        ('creator', 'Creator'),
        ('participant', 'Participant'),
    ]

    collab = models.ForeignKey(
        Collab,
        on_delete=models.CASCADE,
        related_name='participants'
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='collab_participations'
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='participant')
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'collab_participants'
        unique_together = ['collab', 'user']
        ordering = ['joined_at']

    def __str__(self):
        return f"{self.user.username} in collab {self.collab.title}"


class Notification(models.Model):
    """In-app notifications for users"""
    NOTIFICATION_TYPES = [
        ('profile_access_request', 'Profile Access Request'),
        ('profile_access_granted', 'Profile Access Granted'),
        ('profile_access_denied', 'Profile Access Denied'),
        ('folder_access_request', 'Folder Access Request'),
        ('private_folder_access_granted', 'Private Folder Access Granted'),
        ('private_folder_access_denied', 'Private Folder Access Denied'),
        ('group_invite', 'Group Invite'),
        ('group_join_request', 'Group Join Request'),
        ('agency_talent_linked', 'Agency Talent Linked'),
        ('agency_talent_post_deleted', 'Agency Deleted Your Post'),
        ('agency_post_pending', 'Agency Talent Post Awaiting Approval'),
        ('agency_post_approved', 'Agency Approved Your Post'),
        ('agency_post_declined', 'Agency Declined Your Post'),
        ('referral_added', 'Referral Added'),
        ('post_suspended', 'Post Suspended'),
        ('new_message', 'New Message'),
        ('new_group_message', 'New Group Message'),
        ('admin_new_talent', 'New Talent Signup'),
        ('admin_new_agency', 'New Agency Signup'),
        ('admin_post_report', 'New Post Report'),
        ('admin_message_report', 'New Message Report'),
    ]

    recipient = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='notifications'
    )
    notification_type = models.CharField(max_length=50, choices=NOTIFICATION_TYPES)
    actor = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='notifications_sent'
    )
    message = models.TextField()
    # Store related object info for navigation
    related_object_type = models.CharField(max_length=50, null=True, blank=True)
    related_object_id = models.IntegerField(null=True, blank=True)
    extra_data = models.JSONField(null=True, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'notifications'
        ordering = ['-created_at']

    def __str__(self):
        return f"Notification for {self.recipient.username}: {self.notification_type}"

    @classmethod
    def create_notification(cls, recipient, notification_type, message, actor=None,
                           related_object_type=None, related_object_id=None, extra_data=None):
        """Helper method to create notifications"""
        return cls.objects.create(
            recipient=recipient,
            notification_type=notification_type,
            message=message,
            actor=actor,
            related_object_type=related_object_type,
            related_object_id=related_object_id,
            extra_data=extra_data
        )

    @classmethod
    def notify_admins(cls, notification_type, message, actor=None,
                     related_object_type=None, related_object_id=None, extra_data=None):
        """Helper method to create notifications for all admin users"""
        admins = User.objects.filter(account_type='admin')
        notifications = []
        for admin in admins:
            notifications.append(cls.objects.create(
                recipient=admin,
                notification_type=notification_type,
                message=message,
                actor=actor,
                related_object_type=related_object_type,
                related_object_id=related_object_id,
                extra_data=extra_data
            ))
        return notifications


class PostFolder(models.Model):
    """User's custom folder for organizing posts"""
    PRIVACY_CHOICES = [
        ('public', 'Public'),      # Visible to everyone
        ('private', 'Private'),    # Visible only with permission
        ('hidden', 'Hidden'),      # Unlisted, accessible only via direct link
    ]
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='post_folders')
    name = models.CharField(max_length=100)
    parent = models.ForeignKey('self', on_delete=models.CASCADE, null=True, blank=True, related_name='subfolders')
    privacy = models.CharField(max_length=10, choices=PRIVACY_CHOICES, default='public')
    is_default = models.BooleanField(default=False)  # For "Posts", "Videos", "Images" defaults
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        db_table = 'post_folders'
        unique_together = ['user', 'name', 'parent']  # No duplicate names in same parent
        ordering = ['name']
    
    def __str__(self):
        if self.parent:
            return f"{self.parent.name} > {self.name}"
        return self.name
    
    def get_full_path(self):
        """Get the full folder path like 'Posts > Videos'"""
        if self.parent:
            return f"{self.parent.get_full_path()} > {self.name}"
        return self.name
    
    def is_subfolder(self):
        """Check if this is a subfolder (has a parent)"""
        return self.parent is not None
    
    @classmethod
    def create_default_structure(cls, user):
        """Create default folder structure for a new user"""
        # Create root "Posts" folder
        posts_folder = cls.objects.create(
            user=user,
            name="Posts",
            is_default=True
        )
        
        # Create "Videos" subfolder
        cls.objects.create(
            user=user,
            name="Videos",
            parent=posts_folder,
            is_default=True
        )
        
        # Create "Images" subfolder
        cls.objects.create(
            user=user,
            name="Images", 
            parent=posts_folder,
            is_default=True
        )
        
        return posts_folder


# The old PostFolder "Default" bucket ('Posts / Videos / Images') is no
# longer surfaced anywhere in the app - the live folder system uses
# Subfolder, and orphan posts were migrated to an 'Uncategorized' subfolder
# by migration 0049. Disabling the auto-create signal so new users no
# longer get dead PostFolder rows on signup.
#
# from django.db.models.signals import post_save
# from django.dispatch import receiver
#
# @receiver(post_save, sender=User)
# def create_default_folders_for_new_user(sender, instance, created, **kwargs):
#     if created:
#         PostFolder.create_default_structure(instance)
        
# -----------------------------------------------------------------------------
# Collaboration count — live-computed. The denormalized `User.collaboration_count`
# column is left on the model for schema stability but is no longer read.
# -----------------------------------------------------------------------------

def _qualifying_collab_conversations(user):
    """Conversations where `user` is a participant AND BOTH participants have
    sent at least one message. Returned as a queryset for further use (e.g. sum).
    """
    from django.db.models import Exists, OuterRef
    # Only need to check that the "other" participant sent something too —
    # asking about `user` themselves is implicit (they're in the convo).
    other_sent = Message.objects.filter(
        conversation=OuterRef('pk'),
    ).exclude(sender=user)
    self_sent = Message.objects.filter(
        conversation=OuterRef('pk'),
        sender=user,
    )
    return Conversation.objects.filter(
        Q(participant1=user) | Q(participant2=user)
    ).annotate(
        _other=Exists(other_sent),
        _self=Exists(self_sent),
    ).filter(_other=True, _self=True)


def qualifying_collab_conversation_ids():
    """All conversations where BOTH participants have sent >= 1 message.
    Used by admin analytics for the platform-wide total (counted once per
    conversation, not doubled)."""
    from django.db.models import Exists, OuterRef
    p1_sent = Message.objects.filter(
        conversation=OuterRef('pk'),
        sender=OuterRef('participant1'),
    )
    p2_sent = Message.objects.filter(
        conversation=OuterRef('pk'),
        sender=OuterRef('participant2'),
    )
    return Conversation.objects.annotate(
        _p1=Exists(p1_sent),
        _p2=Exists(p2_sent),
    ).filter(_p1=True, _p2=True)