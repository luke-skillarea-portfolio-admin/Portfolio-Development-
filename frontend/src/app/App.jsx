import { useState, useEffect } from "react";
import { AuthProvider, useAuth } from "../hooks/useAuth";
import Feed from "../pages/Feed";
import Post from "../pages/Post";
import AdminAnalytics from "../pages/AdminAnalytics";
import Settings from "../pages/Settings";
import Messages from "../pages/Messages";
import Auth from "../pages/Auth";
import AdminAuth from "../pages/AdminAuth";
import ProfileVisibility from "../pages/ProfileVisibility";
import FeedPreferences from "../pages/FeedPreferences";
import Subscription from "../pages/Subscription";
import SwitchAccount from "../pages/SwitchAccount";
import ReferralEarnings from "../pages/ReferralEarnings";
import Support from "../pages/Support";
import Favorites from "../pages/Favorites";
import UserProfile from "../pages/UserProfile";
import MainProfile from "../pages/MainProfile";
import Notifications from "../pages/Notifications";

function AppContent() {
    const [currentPage, setCurrentPage] = useState("feed");
    const [selectedProfile, setSelectedProfile] = useState(null);
    const [userReports, setUserReports] = useState([]); 
    const [scrollToVideoId, setScrollToVideoId] = useState(null);
    const [groupInviteCode, setGroupInviteCode] = useState(null);
    const { user, loading } = useAuth();

    // Check URL for group invite links on mount
    useEffect(() => {
        const checkInviteLink = () => {
            const path = window.location.pathname;
            // Match /group/join/INVITE_CODE
            const match = path.match(/^\/group\/join\/([^/]+)$/);
            if (match) {
                const inviteCode = match[1];
                setGroupInviteCode(inviteCode);
                // Store in localStorage so it persists through login
                localStorage.setItem('pendingGroupInvite', inviteCode);
                setCurrentPage("messages");
                // Clean URL without reloading
                window.history.replaceState({}, '', '/');
            } else if (path === '/admin') {
                // Show admin login page or admin analytics depending on auth
                if (user && user.account_type === 'admin') {
                    setCurrentPage('admin');
                } else {
                    setCurrentPage('adminLogin');
                }
            } else {
                // Check if there's a pending invite from before login
                const pendingInvite = localStorage.getItem('pendingGroupInvite');
                if (pendingInvite && user) {
                    setGroupInviteCode(pendingInvite);
                    localStorage.removeItem('pendingGroupInvite');
                    setCurrentPage("messages");
                }
            }
        };
        checkInviteLink();
    }, [user]);

    // Reset to feed page when user logs in
    useEffect(() => {
        if (user && !loading && !groupInviteCode) {
            setCurrentPage("feed");
        }
    }, [user, loading, groupInviteCode]);

    // Guard admin-only page
    useEffect(() => {
        if (loading) return;
        if (currentPage !== 'admin') return;

        if (!user) {
            setCurrentPage('auth');
            return;
        }

        if (user.account_type !== 'admin') {
            setCurrentPage('feed');
        }
    }, [currentPage, user, loading]);

    // Show loading state while checking authentication
    if (loading) {
        return (
            <div style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '18px',
                color: '#666'
            }}>
                Loading...
            </div>
        );
    }

    // Navigation handler for bottom nav
    const handleNavigation = (key) => {
        if (key === "messages") {
            if (!user) {
                setCurrentPage("auth");
            } else {
                setCurrentPage("messages");
            }
        } else if (key === "profile") {
            if (!user) {
                setCurrentPage("auth");
            } else {
                setCurrentPage("mainProfile");
            }
        } else if (key === "post") {
            if (!user) {
                setCurrentPage("auth");
            } else {
                setCurrentPage("post");
            }
        } else if (key === "notifications") {
            if (!user) {
                setCurrentPage("auth");
            } else {
                setCurrentPage("notifications");
            }
        } else if (key === "feed") {
            setCurrentPage("feed");
        }
    };

    // Handle profile click from feed
    const handleProfileClick = (username) => {
        if (!user) {
            setCurrentPage('auth');
            return;
        }

        setSelectedProfile(username);
        setCurrentPage("userProfile");
    };

    // Handle report submission
    const handleReportSubmit = (report) => {
        setUserReports(prev => [report, ...prev]);
    };

    // Handle message from profile
    const handleMessageFromProfile = (username, displayName) => {
        setCurrentPage("messages");
    };

    // Show auth page if not logged in
    if (currentPage === "auth") {
        return <Auth onNavigate={() => setCurrentPage("feed")} />;
    }

    if (currentPage === 'adminLogin') {
        return (
            <AdminAuth 
                onBack={() => { setCurrentPage('feed'); window.history.replaceState({}, '', '/'); }}
                onLoggedIn={() => { setCurrentPage('admin'); }}
            />
        );
    }

    // Menu navigation handler
    const handleMenuNavigation = (page) => {
        setCurrentPage(page);
    };

    // Show notifications page
    if (currentPage === "notifications") {
        return (
            <Notifications
                onNavigate={handleNavigation}
                onBack={() => setCurrentPage("feed")}
            />
        );
    }

    // Show user profile
    if (currentPage === "userProfile") {
        return (
            <UserProfile
                username={selectedProfile}
                onBack={() => setCurrentPage("feed")}
                onNavigate={handleNavigation}
                onReportSubmit={handleReportSubmit}
                onMessage={handleMessageFromProfile}
                currentUser={user}
            />
        );
    }

    // Show main profile
    if (currentPage === "mainProfile") {
        return (
            <MainProfile
                onBack={() => setCurrentPage("feed")}
                onNavigate={handleNavigation}
                onNavigateToSettings={() => setCurrentPage("settings")} 
                onMenuNavigate={handleMenuNavigation}
            />
        );
    }

    // Show main app if logged in
    if (currentPage === "admin") {
        if (!user || user.account_type !== 'admin') {
            return <Feed 
                onNavigateToSettings={() => setCurrentPage("settings")} 
                onNavigate={handleNavigation}
                onMenuNavigate={handleMenuNavigation}
                onProfileClick={handleProfileClick}
            />;
        }
        return <AdminAnalytics onNavigateToSettings={() => setCurrentPage("settings")} />;
    }

    if (currentPage === "settings") {
        if (!user) {
                setCurrentPage("auth");
            }
        return (
            <Settings 
                onNavigate={handleNavigation}
                onNavigateToMainProfile={() => setCurrentPage("mainProfile")} 
                onNavigateToAdmin={() => setCurrentPage("admin")}
            />
        );
    }

    if (currentPage === "messages") {
        return (
            <Messages 
                onNavigateToFeed={() => setCurrentPage("feed")} 
                onNavigate={handleNavigation}
                inviteCode={groupInviteCode}
                onClearInviteCode={() => {
                    setGroupInviteCode(null);
                    localStorage.removeItem('pendingGroupInvite');
                }}
            />
        );
    }

    if (currentPage === "profileVisibility") {
        return <ProfileVisibility onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "feedPreferences") {
        return <FeedPreferences onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "subscription") {
        return <Subscription onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "switchAccount") {
        return <SwitchAccount onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "referralEarnings") {
        return <ReferralEarnings onNavigateToMainProfile={() => setCurrentPage("mainProfile")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "support") {
        return (
            <Support 
                onNavigateToMainProfile={() => setCurrentPage("mainProfile")} 
                onNavigate={handleNavigation}
            />
        );
    }

    if (currentPage === "favorites") {
        return (
            <Favorites
                onNavigateBack={() => setCurrentPage("mainProfile")}
                onNavigate={handleNavigation}
                onVideoSelect={(videoId) => {
                    setScrollToVideoId(videoId);
                    setCurrentPage("feed");
                }}
                onProfileClick={handleProfileClick}
            />
        );
    }

    if (currentPage === "post") {
        return <Post onNavigate={handleNavigation} />;
    }

    return (
        <Feed 
            onNavigateToSettings={() => setCurrentPage("settings")} 
            onNavigate={handleNavigation}
            onMenuNavigate={handleMenuNavigation}
            onProfileClick={handleProfileClick}
            scrollToVideoId={scrollToVideoId}
            onScrollToVideoComplete={() => setScrollToVideoId(null)}
        />
    );
}

export default function App() {
    return (
        <AuthProvider>
            <AppContent />
        </AuthProvider>
    );
}
