import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";

export default function ProfileVisibility({ onNavigateToFeed, onNavigate }) {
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
                        <h1>Profile Visibility</h1>
                    </div>

                    {/* Empty for now */}
                    <div className="settings-section">
                        <p style={{ color: '#999', textAlign: 'center', marginTop: '40px' }}>
                            Profile visibility options coming soon...
                        </p>
                    </div>
                </main>

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
