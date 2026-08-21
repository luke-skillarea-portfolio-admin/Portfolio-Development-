import { useState, useEffect } from "react";
import "../../styles/BottomNav.css";
import { BOTTOM_NAV_ITEMS } from "../../constants/navigation";
import { messagesAPI, notificationsAPI } from "../../services/api";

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
    const [counts, setCounts] = useState({ notifications: 0, messages: 0 });

    useEffect(() => {
        let cancelled = false;

        const refresh = async () => {
            // Parallel fetch keeps the badge latency low. Silent fail on either
            // side — an offline/error state shouldn't break navigation.
            const [notif, msgs] = await Promise.allSettled([
                notificationsAPI.getNotifications({ unread_only: true }),
                messagesAPI.getUnreadSummary(),
            ]);
            if (cancelled) return;
            setCounts({
                notifications: notif.status === 'fulfilled' ? (notif.value?.unread_count || 0) : 0,
                messages: msgs.status === 'fulfilled' ? (msgs.value?.unread_conversations || 0) : 0,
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
    }, []);

    const badgeFor = (key) => {
        if (key === BADGE_KEYS.notifications) return counts.notifications;
        if (key === BADGE_KEYS.messages) return counts.messages;
        return 0;
    };

    return (
        <nav className="bottomNav">
            {BOTTOM_NAV_ITEMS.map((item) => {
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
