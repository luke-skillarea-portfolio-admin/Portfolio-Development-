import { useState } from "react";
import { FiUsers, FiUser, FiBriefcase, FiLink2, FiUsers as FiGroups, FiFlag } from "react-icons/fi";
import TopBar from "../components/layout/TopBar";
import BottomNav from "../components/layout/BottomNav";
import StatCard from "../components/analytics/StatCard";
import PayoutsTable from "../components/analytics/PayoutsTable";
import NotificationsList from "../components/analytics/NotificationsList";
import ReferralPanel from "../components/analytics/ReferralPanel";
import {
    analyticsStats,
    payoutsData,
    notificationsData,
    referralEarnings
} from "../features/analytics/MockAnalyticsData";
import "../styles/AdminAnalytics.css";

export default function AdminAnalytics({ onNavigateToFeed }) {
    const [stats] = useState(analyticsStats);
    const [payouts] = useState(payoutsData);
    const [notifications] = useState(notificationsData);
    const [referrals] = useState(referralEarnings);

    return (
        <div className="appShell">
            <div className="admin-analytics-page">
                <div className="admin-top-bar">
                    <button className="back-to-feed-button" onClick={onNavigateToFeed}>
                        ← Back to Feed
                    </button>
                </div>

                <main className="admin-analytics-content">
                <div className="analytics-header">
                    <h1>Admin Analytics Dashboard</h1>
                    <p className="analytics-subtitle">Overview of platform metrics and activity</p>
                </div>

                {/* Stats Grid */}
                <div className="stats-grid">
                    <StatCard
                        icon={FiUsers}
                        label="Total Users"
                        value={stats.totalUsers}
                        color="blue"
                        trend={12}
                    />
                    <StatCard
                        icon={FiUser}
                        label="Talents"
                        value={stats.totalTalents}
                        color="purple"
                        trend={8}
                    />
                    <StatCard
                        icon={FiBriefcase}
                        label="Agencies"
                        value={stats.totalAgencies}
                        color="orange"
                        trend={5}
                    />
                    <StatCard
                        icon={FiLink2}
                        label="Collaborations"
                        value={stats.totalCollabs}
                        color="green"
                        trend={15}
                    />
                    <StatCard
                        icon={FiGroups}
                        label="Groups"
                        value={stats.totalGroups}
                        color="teal"
                        trend={10}
                    />
                    <StatCard
                        icon={FiFlag}
                        label="Reports"
                        value={stats.totalReports}
                        color="red"
                        trend={-3}
                    />
                </div>

                {/* Payouts Table */}
                <PayoutsTable payouts={payouts} />

                {/* Notifications List */}
                <NotificationsList notifications={notifications} />

                {/* Referral Panel */}
                <ReferralPanel referralData={referrals} />
            </main>

            <BottomNav />
        </div>
        </div>
    );
}
