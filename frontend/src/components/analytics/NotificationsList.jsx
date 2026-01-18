import { useState } from "react";
import { FiUserPlus, FiBriefcase, FiDollarSign, FiBell } from "react-icons/fi";
import "../../styles/AdminAnalytics.css";

export default function NotificationsList({ notifications }) {
    const [filter, setFilter] = useState("all");

    const filteredNotifications = notifications.filter(notif => {
        if (filter === "all") return true;
        return notif.type === filter;
    });

    const getTimeAgo = (timestamp) => {
        const now = new Date();
        const notifTime = new Date(timestamp);
        const diffMs = now - notifTime;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return "Just now";
        if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
        if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
        return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    };

    const getNotificationIcon = (type) => {
        switch (type) {
            case "new_talent":
                return <FiUserPlus size={20} />;
            case "new_agency":
                return <FiBriefcase size={20} />;
            case "payout":
                return <FiDollarSign size={20} />;
            default:
                return <FiBell size={20} />;
        }
    };

    const getNotificationColor = (type) => {
        switch (type) {
            case "new_talent":
                return "purple";
            case "new_agency":
                return "orange";
            case "payout":
                return "green";
            default:
                return "blue";
        }
    };

    return (
        <div className="notifications-container">
            <div className="notifications-header">
                <h2>Recent Notifications</h2>
                <select 
                    value={filter} 
                    onChange={(e) => setFilter(e.target.value)}
                    className="notifications-filter"
                >
                    <option value="all">All Notifications</option>
                    <option value="new_talent">New Talents</option>
                    <option value="new_agency">New Agencies</option>
                    <option value="payout">Payouts</option>
                </select>
            </div>

            <div className="notifications-list">
                {filteredNotifications.length === 0 ? (
                    <div className="no-notifications">No notifications found</div>
                ) : (
                    filteredNotifications.map((notif) => (
                        <div 
                            key={notif.id} 
                            className={`notification-item ${!notif.read ? 'unread' : ''} notif-${getNotificationColor(notif.type)}`}
                        >
                            <div className="notification-icon">{getNotificationIcon(notif.type)}</div>
                            <div className="notification-content">
                                <div className="notification-message">{notif.message}</div>
                                <div className="notification-time">{getTimeAgo(notif.timestamp)}</div>
                            </div>
                            {!notif.read && <div className="unread-badge"></div>}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
