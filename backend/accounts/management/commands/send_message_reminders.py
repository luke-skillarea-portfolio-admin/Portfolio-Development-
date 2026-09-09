"""
Cron-driven reminder: email users when they've had unread messages sitting
for over an hour without a reply. One reminder per "unread batch" — sending
another only after the recipient replies and a new unread batch forms.

Recommended cron: run every 5 minutes.
    */5 * * * * cd /var/www/Portfolio-Development-/backend && \
        venv/bin/python manage.py send_message_reminders \
        >> /var/log/message-reminders.log 2>&1
"""
from __future__ import annotations

from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import Max, OuterRef, Subquery, Q
from django.utils import timezone


class Command(BaseCommand):
    help = "Send 'you haven't replied yet' emails for unread messages older than 1 hour."

    # Tunable via --minutes so a test run can lower the threshold.
    DEFAULT_MINUTES = 60

    def add_arguments(self, parser):
        parser.add_argument(
            '--minutes',
            type=int,
            default=self.DEFAULT_MINUTES,
            help='Age threshold in minutes for unread messages (default: 60).',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Log what would be sent without actually sending emails.',
        )

    def handle(self, *args, **opts):
        # Imported lazily to avoid Django-not-configured errors at module load.
        from accounts.models import Conversation, GroupMessage, GroupMember, Message
        from accounts.views import _send_message_reminder_email

        cutoff = timezone.now() - timedelta(minutes=opts['minutes'])
        dry = opts['dry_run']

        dm_sent = self._process_dms(Conversation, Message, cutoff, dry, _send_message_reminder_email)
        group_sent = self._process_groups(GroupMember, GroupMessage, cutoff, dry, _send_message_reminder_email)

        prefix = '[dry-run] ' if dry else ''
        self.stdout.write(self.style.SUCCESS(
            f'{prefix}Reminders sent — DMs: {dm_sent}, Groups: {group_sent}'
        ))

    # ------------------------------------------------------------------
    # DM reminders
    # ------------------------------------------------------------------
    def _process_dms(self, Conversation, Message, cutoff, dry, sender):
        """Walk conversations and send at most one reminder per side per batch."""
        sent = 0
        # Only touch conversations that have SOMETHING older than cutoff — a
        # coarse filter that keeps this cheap on big datasets.
        convos = Conversation.objects.filter(messages__created_at__lte=cutoff).distinct()

        for convo in convos.select_related('participant1', 'participant2').iterator():
            for side, participant, other, reminder_at in (
                ('p1', convo.participant1, convo.participant2, convo.p1_reminder_sent_at),
                ('p2', convo.participant2, convo.participant1, convo.p2_reminder_sent_at),
            ):
                # Oldest unread incoming message from `other` to `participant`.
                oldest_unread = (
                    convo.messages
                    .filter(sender=other, read_at__isnull=True, created_at__lte=cutoff)
                    .order_by('created_at')
                    .first()
                )
                if not oldest_unread:
                    continue

                # Skip if a reminder for the current batch was already sent
                # (last reminder is newer than the oldest unread message).
                if reminder_at and reminder_at >= oldest_unread.created_at:
                    continue

                # Don't remind a user who has actually replied since the message
                # arrived — that means they're actively engaged.
                has_replied = convo.messages.filter(
                    sender=participant, created_at__gte=oldest_unread.created_at
                ).exists()
                if has_replied:
                    continue

                if dry:
                    self.stdout.write(f'  DM reminder -> {participant.username} (from {other.username})')
                else:
                    sender(participant, other.username)
                    setattr(convo, f'{side}_reminder_sent_at', timezone.now())
                    convo.save(update_fields=[f'{side}_reminder_sent_at'])
                sent += 1
        return sent

    # ------------------------------------------------------------------
    # Group reminders
    # ------------------------------------------------------------------
    def _process_groups(self, GroupMember, GroupMessage, cutoff, dry, sender):
        """One reminder per member per batch — batch resets after they post."""
        sent = 0
        # Members whose group has messages older than cutoff.
        members = (
            GroupMember.objects
            .exclude(role='pending')
            .filter(group__messages__created_at__lte=cutoff)
            .distinct()
            .select_related('user', 'group')
        )

        for m in members.iterator():
            group = m.group
            # Oldest message from *someone else* older than cutoff.
            oldest_incoming = (
                group.messages
                .filter(created_at__lte=cutoff)
                .exclude(sender=m.user)
                .order_by('created_at')
                .first()
            )
            if not oldest_incoming:
                continue

            if m.last_reminder_sent_at and m.last_reminder_sent_at >= oldest_incoming.created_at:
                continue

            # Skip if they posted anything after the oldest incoming.
            has_posted = group.messages.filter(
                sender=m.user, created_at__gte=oldest_incoming.created_at
            ).exists()
            if has_posted:
                continue

            sender_username = oldest_incoming.sender.username
            if dry:
                self.stdout.write(f'  Group reminder -> {m.user.username} (in {group.name})')
            else:
                sender(m.user, sender_username, is_group=True, group_name=group.name)
                m.last_reminder_sent_at = timezone.now()
                m.save(update_fields=['last_reminder_sent_at'])
            sent += 1
        return sent
