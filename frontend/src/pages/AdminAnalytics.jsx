import { useState } from "react";
import { FiUsers, FiUser, FiBriefcase, FiLink2, FiUsers as FiGroups, FiGift } from "react-icons/fi";
import TopBar from "../components/layout/TopBar";
import BottomNav from "../components/layout/BottomNav";
import StatCard from "../components/analytics/StatCard";
import NotificationsList from "../components/analytics/NotificationsList";
import CustomerSupportPanel from "../components/analytics/CustomerSupportPanel";
import UserList from "../components/analytics/UserList";
import ReferralsStats from "../components/analytics/ReferralsStats";
import {
    analyticsStats,
    notificationsData,
    reportsData,
    profileReportCount,
    usersList,
    talentsList,
    agenciesList,
    referralStats
} from "../features/analytics/MockAnalyticsData";
import "../styles/AdminAnalytics.css";

export default function AdminAnalytics({ onNavigateToSettings }) {
    const [stats] = useState(analyticsStats);
    const [notifications] = useState(notificationsData);
    const [reports] = useState(reportsData);
    const [currentView, setCurrentView] = useState("dashboard"); // dashboard, users, talents, agencies, referrals

    // Handle navigation
    if (currentView === "users") {
        return <UserList users={usersList} userType="user" onBack={() => setCurrentView("dashboard")} />;
    }
    if (currentView === "talents") {
        return <UserList users={talentsList} userType="talent" onBack={() => setCurrentView("dashboard")} />;
    }
    if (currentView === "agencies") {
        return <UserList users={agenciesList} userType="agency" onBack={() => setCurrentView("dashboard")} />;
    }
    if (currentView === "referrals") {
        return <ReferralsStats referralStats={referralStats} onBack={() => setCurrentView("dashboard")} />;
    }

    return (
        <div className="appShell">
            <div className="admin-analytics-page">
                <div className="admin-top-bar">
                    <button className="back-to-feed-button" onClick={onNavigateToSettings}>
                        ← Back to Settings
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
                        label="No of Users"
                        value={stats.totalUsers}
                        color="blue"
                        onClick={() => setCurrentView("users")}
                    />
                    <StatCard
                        icon={FiUser}
                        label="No of Talents"
                        value={stats.totalTalents}
                        color="purple"
                        onClick={() => setCurrentView("talents")}
                    />
                    <StatCard
                        icon={FiBriefcase}
                        label="No of Agencies"
                        value={stats.totalAgencies}
                        color="orange"
                        onClick={() => setCurrentView("agencies")}
                    />
                    <StatCard
                        icon={FiGift}
                        label="No of Referrals"
                        value={stats.totalReferrals}
                        color="green"
                        onClick={() => setCurrentView("referrals")}
                    />
                    <StatCard
                        icon={FiLink2}
                        label="No of Collabs"
                        value={stats.totalCollabs}
                        color="teal"
                    />
                    <StatCard
                        icon={FiGroups}
                        label="No of Groups"
                        value={stats.totalGroups}
                        color="red"
                    />
                </div>

                {/* Notifications List */}
                <NotificationsList notifications={notifications} />

                {/* Customer Support Panel */}
                <CustomerSupportPanel reports={reports} profileReportCount={profileReportCount} />
            </main>

            <BottomNav />
        </div>
        </div>
    );
}
