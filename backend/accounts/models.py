from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """User model with account types: talent, agency, agency_talent"""
    ACCOUNT_TYPE_CHOICES = [
        ('talent', 'Talent'),
        ('agency', 'Agency'),
        ('agency_talent', 'Agency Talent'),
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
    
    def __str__(self):
        return self.username
