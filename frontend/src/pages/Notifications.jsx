import BottomNav from "../components/layout/BottomNav";
import "../styles/Notifications.css";

export default function Notifications({ onNavigate, onBack }) {
    return (
        <div className="appShell">
            <div className="notifications-page">
                <div className="notifications-top-bar">
                    <button className="back-button-notifications" onClick={onBack}>
                        ← Back to Feed
                    </button>
                </div>
                <div className="notifications-header">
                    <h1>Notifications</h1>
                </div>
                <div className="notifications-content">
                    <p>No new notifications.</p>
                    <p>When you have notifications, they will appear here.</p>
                </div>
                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
};