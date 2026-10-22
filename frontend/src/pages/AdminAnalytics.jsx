import { useState, useEffect } from "react";
import { FiUsers, FiUser, FiBriefcase, FiLink2, FiUsers as FiGroups, FiGift, FiUserX, FiFileText, FiShield, FiHeadphones } from "react-icons/fi";
import BottomNav from "../components/layout/BottomNav";
import StatCard from "../components/analytics/StatCard";
import NotificationsList from "../components/analytics/NotificationsList";
import CustomerSupportPanel from "../components/analytics/CustomerSupportPanel";
import UserList from "../components/analytics/UserList";
import ReferralsStats from "../components/analytics/ReferralsStats";
import SuspendedAccountsList from "../components/analytics/SuspendedAccountsList";
import SuspendedPostsList from "../components/analytics/SuspendedPostsList";
import SuperAdminPanel from "../components/analytics/SuperAdminPanel";
import { adminAnalyticsAPI, superAdminAPI } from "../services/api";
import { summarizeAdmins } from "../utils/admins";
import { useAuth } from "../hooks/useAuth";
import "../styles/AdminAnalytics.css";

// Remembered per tab so coming back from a reported post reopens the same view.
const VIEW_KEY = "adminAnalyticsView";

export default function AdminAnalytics({ onNavigateToSettings, onNavigate }) {
    const { user } = useAuth();
    const isSuperAdmin = user?.account_type === 'superadmin';
    const [stats, setStats] = useState({
        total_users: 0,
        total_talents: 0,
        total_agencies: 0,
        total_referrals: 0,
        total_collabs: 0,
        total_groups: 0,
        total_suspended: 0,
        total_suspended_posts: 0,
        pending_reports: 0,
    });
    const [referralBreakdown, setReferralBreakdown] = useState({
        user_referrals: 0,
        talent_referrals: 0,
        agency_referrals: 0,
    });
    const [notifications, setNotifications] = useState([]);
    const [users, setUsers] = useState([]);
    const [talents, setTalents] = useState([]);
    const [agencies, setAgencies] = useState([]);
    const [suspendedAccounts, setSuspendedAccounts] = useState([]);
    const [suspendedPosts, setSuspendedPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentView, setCurrentViewState] = useState(() => {
        try { return sessionStorage.getItem(VIEW_KEY) || "dashboard"; } catch { return "dashboard"; }
    });
    const setCurrentView = (view) => {
        setCurrentViewState(view);
        try { sessionStorage.setItem(VIEW_KEY, view); } catch { /* per-tab convenience only */ }
    };

    // Fetch all data on mount
    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                // Fetch stats
                const statsRes = await adminAnalyticsAPI.getStats();
                setStats(statsRes.stats);
                setReferralBreakdown(statsRes.referral_breakdown);

                // Fetch notifications
                const notifsRes = await adminAnalyticsAPI.getNotifications();
                setNotifications(notifsRes.notifications);

                // Fetch users list
                const usersRes = await adminAnalyticsAPI.getUsers();
                setUsers(usersRes.users);

                // Fetch talents list
                const talentsRes = await adminAnalyticsAPI.getTalents();
                setTalents(talentsRes.talents);

                // Fetch agencies list
                const agenciesRes = await adminAnalyticsAPI.getAgencies();
                setAgencies(agenciesRes.agencies);

                // Fetch suspended accounts
                const suspendedRes = await adminAnalyticsAPI.getSuspendedAccounts();
                setSuspendedAccounts(suspendedRes.suspended_accounts || []);

                // Fetch suspended posts
                const suspendedPostsRes = await adminAnalyticsAPI.getSuspendedPosts();
                setSuspendedPosts(suspendedPostsRes.suspended_posts || []);
            } catch (error) {
                console.error("Error fetching admin analytics:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, []);

    // Super admins see the active-admin count on the Admin Management entry,
    // refreshed whenever the dashboard is shown (e.g. after adding an admin).
    const [activeAdminCount, setActiveAdminCount] = useState(null);
    const onDashboard = currentView === "dashboard";
    useEffect(() => {
        if (!isSuperAdmin || !onDashboard) return;
        let cancelled = false;
        superAdminAPI.listAdmins()
            .then((res) => { if (!cancelled) setActiveAdminCount(summarizeAdmins(res.admins).active); })
            .catch(() => { /* count is informational — the entry still works without it */ });
        return () => { cancelled = true; };
    }, [isSuperAdmin, onDashboard]);

    // Handle navigation
    if (currentView === "users") {
        return <UserList users={users} userType="user" onBack={() => setCurrentView("dashboard")} onNavigate={onNavigate} />;
    }
    if (currentView === "talents") {
        return <UserList users={talents} userType="talent" onBack={() => setCurrentView("dashboard")} onNavigate={onNavigate} />;
    }
    if (currentView === "agencies") {
        return <UserList users={agencies} userType="agency" onBack={() => setCurrentView("dashboard")} onNavigate={onNavigate} />;
    }
    if (currentView === "referrals") {
        return <ReferralsStats referralStats={referralBreakdown} onBack={() => setCurrentView("dashboard")} onNavigate={onNavigate} />;
    }
    if (currentView === "suspended") {
        return <SuspendedAccountsList suspendedAccounts={suspendedAccounts} onBack={() => setCurrentView("dashboard")} onNavigate={onNavigate} />;
    }
    if (currentView === "suspendedPosts") {
        return <SuspendedPostsList suspendedPosts={suspendedPosts} onBack={() => setCurrentView("dashboard")} onNavigate={onNavigate} />;
    }
    if (currentView === "adminManagement") {
        return <SuperAdminPanel onBack={() => setCurrentView("dashboard")} />;
    }
    if (currentView === "support") {
        const backToDashboard = () => {
            setCurrentView("dashboard");
            // Reports may have been reviewed — refresh the pending count.
            adminAnalyticsAPI.getStats().then((res) => setStats(res.stats)).catch(() => {});
        };
        return (
            <div className="appShell">
                <div className="admin-analytics-page">
                    <div className="admin-top-bar">
                        <button className="back-to-feed-button" onClick={backToDashboard}>
                            ← Back to Analytics
                        </button>
                    </div>
                    <main className="admin-analytics-content">
                        <CustomerSupportPanel />
                    </main>
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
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

                {loading ? (
                    <div className="analytics-loading">Loading analytics data...</div>
                ) : (
                    <>
                        {/* Stats Grid */}
                        <div className="stats-grid">
                            <StatCard
                                icon={FiUsers}
                                label="No of Users"
                                value={stats.total_users}
                                color="blue"
                                onClick={() => setCurrentView("users")}
                            />
                            <StatCard
                                icon={FiUser}
                                label="No of Talents"
                                value={stats.total_talents}
                                color="purple"
                                onClick={() => setCurrentView("talents")}
                            />
                            <StatCard
                                icon={FiBriefcase}
                                label="No of Agencies"
                                value={stats.total_agencies}
                                color="orange"
                                onClick={() => setCurrentView("agencies")}
                            />
                            <StatCard
                                icon={FiGift}
                                label="No of Referrals"
                                value={stats.total_referrals}
                                color="green"
                                onClick={() => setCurrentView("referrals")}
                            />
                            <StatCard
                                icon={FiUserX}
                                label="Suspended Accounts"
                                value={stats.total_suspended}
                                color="red"
                                onClick={() => setCurrentView("suspended")}
                            />
                            <StatCard
                                icon={FiFileText}
                                label="Suspended Posts"
                                value={stats.total_suspended_posts}
                                color="pink"
                                onClick={() => setCurrentView("suspendedPosts")}
                            />
                            <StatCard
                                icon={FiHeadphones}
                                label="Customer Support · pending reports"
                                value={stats.pending_reports ?? 0}
                                color="red"
                                onClick={() => setCurrentView("support")}
                            />
                            <StatCard
                                icon={FiLink2}
                                label="No of Collabs"
                                value={stats.total_collabs}
                                color="teal"
                            />
                            <StatCard
                                icon={FiGroups}
                                label="No of Groups"
                                value={stats.total_groups}
                                color="gray"
                            />
                        </div>

                        {/* Super Admin Panel entry — only visible to superadmin */}
                        {isSuperAdmin && (
                            <div className="super-admin-entry">
                                <button
                                    className="super-admin-entry__btn"
                                    onClick={() => setCurrentView("adminManagement")}
                                >
                                    <FiShield size={20} />
                                    <span>Admin Management</span>
                                    {activeAdminCount !== null && (
                                        <span className="super-admin-entry__count">
                                            {activeAdminCount} active admin{activeAdminCount === 1 ? '' : 's'}
                                        </span>
                                    )}
                                    <span className="super-admin-entry__badge">Super Admin</span>
                                </button>
                            </div>
                        )}

                        {/* Notifications List */}
                        <NotificationsList notifications={notifications} />
                    </>
                )}
            </main>

            <BottomNav onNavigate={onNavigate} />
        </div>
        </div>
    );
}
