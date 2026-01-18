import { useState, useEffect } from "react";
import { AuthProvider, useAuth } from "../hooks/useAuth";
import Feed from "../pages/Feed";
import AdminAnalytics from "../pages/AdminAnalytics";
import Settings from "../pages/Settings";
import Auth from "../pages/Auth";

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

    return <Feed onNavigateToSettings={() => setCurrentPage("settings")} />;
}

export default function App() {
    return (
        <AuthProvider>
            <AppContent />
        </AuthProvider>
    );
}
