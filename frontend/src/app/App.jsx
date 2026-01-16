import { useState } from "react";
import { AuthProvider, useAuth } from "../hooks/useAuth";
import Feed from "../pages/Feed";
import AdminAnalytics from "../pages/AdminAnalytics";
import Profile from "../pages/Profile";
import Auth from "../pages/Auth";

function AppContent() {
    const [currentPage, setCurrentPage] = useState("profile");
    const { user, loading } = useAuth();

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

    // Show main app if logged in
    if (currentPage === "admin") {
        return <AdminAnalytics onNavigateToFeed={() => setCurrentPage("feed")} />;
    }

    if (currentPage === "profile") {
        return <Profile onNavigateToFeed={() => setCurrentPage("feed")} />;
    }

    return <Feed onNavigateToAdmin={() => setCurrentPage("admin")} />;
}

export default function App() {
    return (
        <AuthProvider>
            <AppContent />
        </AuthProvider>
    );
}
