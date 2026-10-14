import { useState, useEffect, useMemo, useRef } from "react";
import "../../styles/BottomNav.css";
import { BOTTOM_NAV_ITEMS } from "../../constants/navigation";
import { messagesAPI, notificationsAPI } from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import { canPost } from "../../utils/permissions";
import {
    maybeShowBrowserNotification,
    playNotificationBeep,
    getBrowserNotificationsEnabled,
} from "../../utils/browserNotifications";

/**
 * Bottom navigation with two independent unread badges:
 *   • notifications — count from notificationsAPI (excludes message types by design)
 *   • messages      — number of conversations with at least one unread message
 *
 * Message alerts intentionally live ONLY on the Messages tab; the Notifications
 * tab no longer surfaces DM activity.
 */
const BADGE_KEYS = { notifications: 'notifications', messages: 'messages' };

export default function BottomNav({ onNavigate }) {
    const { user } = useAuth();
    // Hide the Post tab entirely for accounts that aren't allowed to post
    // (user / admin / superadmin). Backed by the same allowlist the backend
    // upload views enforce, so what the UI shows always matches server rules.
    const visibleNavItems = useMemo(
        () => BOTTOM_NAV_ITEMS.filter((item) => (item.key === 'post' ? canPost(user) : true)),
        [user],
    );

    const [counts, setCounts] = useState({ notifications: 0, messages: 0 });
    // Tracks the previous message count so we can detect a jump and fire a
    // browser notification. `null` on the first refresh so we don't notify
    // for messages that already existed when the app loaded.
    const prevMsgCount = useRef(null);

    // Badges are per-user: don't poll (and collect 403s) for logged-out
    // visitors, e.g. someone who opened a shared profile or post link.
    const userId = user?.id;
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;

        const refresh = async () => {
            // Parallel fetch keeps the badge latency low. Silent fail on either
            // side — an offline/error state shouldn't break navigation.
            const [notif, msgs] = await Promise.allSettled([
                notificationsAPI.getNotifications({ unread_only: true }),
                messagesAPI.getUnreadSummary(),
            ]);
            if (cancelled) return;
            const nextMessages = msgs.status === 'fulfilled' ? (msgs.value?.unread_conversations || 0) : 0;

            // Fire notifications only when the count strictly increases.
            // Skip the very first refresh (prevMsgCount === null) so pre-existing
            // unread messages don't spawn a notification on page load.
            if (prevMsgCount.current !== null && nextMessages > prevMsgCount.current) {
                const payload = {
                    title: 'New message',
                    body: 'You have a new message. Tap to open the app.',
                    onClick: () => { onNavigate && onNavigate('messages'); },
                };
                // In-app toast — shows regardless of tab focus
                window.dispatchEvent(new CustomEvent('new-message-toast', { detail: payload }));
                // OS/browser notification popup — only when tab is hidden
                maybeShowBrowserNotification(payload);
                // Beep — always play when the pref is enabled (Web Audio ignores tab focus)
                if (getBrowserNotificationsEnabled()) playNotificationBeep();
            }
            prevMsgCount.current = nextMessages;

            setCounts({
                notifications: notif.status === 'fulfilled' ? (notif.value?.unread_count || 0) : 0,
                messages: nextMessages,
            });
        };

        refresh();
        // Poll every 4s so a new DM shows on the badge within ~4s worst case
        // (was 15s, which made the badge feel broken until the user navigated).
        const id = setInterval(refresh, 4000);

        // Refresh immediately when the user returns to the tab so the badge is
        // accurate the moment they look at it — no waiting for the next tick.
        const onVisibility = () => {
            if (document.visibilityState === 'visible') refresh();
        };
        document.addEventListener('visibilitychange', onVisibility);

        // Other components (ConversationView after batch-mark-read, Messages
        // page after sending) can dispatch `messages-changed` on window to
        // force an instant badge refresh with no polling delay.
        const onMessagesChanged = () => refresh();
        window.addEventListener('messages-changed', onMessagesChanged);

        return () => {
            cancelled = true;
            clearInterval(id);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('messages-changed', onMessagesChanged);
        };
    }, [userId]);

    const badgeFor = (key) => {
        if (key === BADGE_KEYS.notifications) return counts.notifications;
        if (key === BADGE_KEYS.messages) return counts.messages;
        return 0;
    };

    return (
        <nav className="bottomNav">
            {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const badge = badgeFor(item.key);

                return (
                    <button
                        key={item.key}
                        className="bottomNavItem"
                        aria-label={item.label}
                        onClick={() => onNavigate && onNavigate(item.key)}
                    >
                        <div className="bottomNavIconWrapper">
                            <Icon size={22} strokeWidth={1.75} />
                            {badge > 0 && (
                                <span className="notificationBadge">
                                    {badge > 99 ? '99+' : badge}
                                </span>
                            )}
                        </div>
                        <span>{item.label}</span>
                    </button>
                );
            })}
        </nav>
    );
}
