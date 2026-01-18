import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";

export default function Settings({ onNavigateToFeed, onNavigateToAdmin }) {
    const { user, logout } = useAuth();

    const handleLogout = async () => {
        await logout();
        // After logout, user will be null and App.jsx will show Auth page
    };

    // Determine account type - for now, we'll use a default or check if it exists
    // In a real app, this would come from the backend
    const getAccountType = () => {
        // If user has account_type field, use it
        if (user?.account_type) {
            return user.account_type;
        }
        // Default to "User" for now
        return "User";
    };

    const formatAccountType = (type) => {
        const typeMap = {
            "user": "Normal User",
            "talent": "Talent",
            "agency": "Agency",
            "User": "Normal User"
        };
        return typeMap[type] || type;
    };

    return (
        <div className="appShell">
            <div className="settings-page">
                <div className="settings-top-bar">
                    <button className="back-button" onClick={onNavigateToFeed}>
                        ← Back to Feed
                    </button>
                </div>

                <main className="settings-content">
                    <div className="settings-header">
                        <h1>Settings</h1>
                    </div>

                    {/* User Info Section */}
                    <div className="settings-section">
                        <h2 className="settings-section-title">Account Information</h2>
                        <div className="user-info-card">
                            <div className="user-info-item">
                                <span className="user-info-label">Username</span>
                                <span className="user-info-value">{user?.username || "N/A"}</span>
                            </div>
                            <div className="user-info-item">
                                <span className="user-info-label">Email</span>
                                <span className="user-info-value">{user?.email || "N/A"}</span>
                            </div>
                            <div className="user-info-item">
                                <span className="user-info-label">Account Type</span>
                                <span className="user-info-value">{formatAccountType(getAccountType())}</span>
                            </div>
                        </div>
                    </div>

                    {/* Actions Section */}
                    <div className="settings-section">
                        <h2 className="settings-section-title">Actions</h2>
                        <div className="settings-actions">
                            <button 
                                className="settings-button admin-button"
                                onClick={onNavigateToAdmin}
                            >
                                Admin Analytics
                            </button>
                            <button 
                                className="settings-button logout-button"
                                onClick={handleLogout}
                            >
                                Log Out
                            </button>
                        </div>
                    </div>
                </main>

                <BottomNav />
            </div>
        </div>
    );
}
