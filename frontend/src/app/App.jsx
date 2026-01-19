import { useState, useEffect } from "react";
import { AuthProvider, useAuth } from "../hooks/useAuth";
import Feed from "../pages/Feed";
import AdminAnalytics from "../pages/AdminAnalytics";
import Settings from "../pages/Settings";
import Messages from "../pages/Messages";
import Auth from "../pages/Auth";
import ProfileVisibility from "../pages/ProfileVisibility";
import FeedPreferences from "../pages/FeedPreferences";
import Subscription from "../pages/Subscription";
import SwitchAccount from "../pages/SwitchAccount";
import ReferralEarnings from "../pages/ReferralEarnings";
import Support from "../pages/Support";

function AppContent() {
    const [currentPage, setCurrentPage] = useState("feed");
    const { user, loading } = useAuth();

    // Reset to feed page when user logs in
    useEffect(() => {
        if (user && !loading) {
            setCurrentPage("feed");
        }
    }, [user, loading]);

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

    // Show auth page if not logged in
    if (!user) {
        return <Auth />;
    }

    // Navigation handler for bottom nav
    const handleNavigation = (key) => {
        if (key === "messages") {
            setCurrentPage("messages");
        } else if (key === "profile") {
            setCurrentPage("feed");
        } else if (key === "post") {
            setCurrentPage("feed");
        }
    };

    // Menu navigation handler
    const handleMenuNavigation = (page) => {
        setCurrentPage(page);
    };

    // Show main app if logged in
    if (currentPage === "admin") {
        return <AdminAnalytics onNavigateToSettings={() => setCurrentPage("settings")} />;
    }

    if (currentPage === "settings") {
        return (
            <Settings 
                onNavigateToFeed={() => setCurrentPage("feed")} 
                onNavigateToAdmin={() => setCurrentPage("admin")}
            />
        );
    }

    if (currentPage === "messages") {
        return <Messages onNavigateToFeed={() => setCurrentPage("feed")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "profileVisibility") {
        return <ProfileVisibility onNavigateToFeed={() => setCurrentPage("feed")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "feedPreferences") {
        return <FeedPreferences onNavigateToFeed={() => setCurrentPage("feed")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "subscription") {
        return <Subscription onNavigateToFeed={() => setCurrentPage("feed")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "switchAccount") {
        return <SwitchAccount onNavigateToFeed={() => setCurrentPage("feed")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "referralEarnings") {
        return <ReferralEarnings onNavigateToFeed={() => setCurrentPage("feed")} onNavigate={handleNavigation} />;
    }

    if (currentPage === "support") {
        return <Support onNavigateToFeed={() => setCurrentPage("feed")} onNavigate={handleNavigation} />;
    }

    return (
        <Feed 
            onNavigateToSettings={() => setCurrentPage("settings")} 
            onNavigate={handleNavigation}
            onMenuNavigate={handleMenuNavigation}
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
