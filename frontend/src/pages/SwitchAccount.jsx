import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import { FiArrowLeft } from "react-icons/fi";
import { useAuth } from "../hooks/useAuth";
import { authAPI } from "../services/api";
import { useState } from "react";
import FooterLogo from "../assets/FooterLogo.png";

export default function SwitchAccount({ onNavigateToMainProfile, onNavigate }) {
    const { user, checkAuth } = useAuth();
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const canSwitch = user && (user.account_type === 'user' || user.account_type === 'talent');
    const targetType = user?.account_type === 'user' ? 'talent' : 'user';

    const handleSwitch = async () => {
        setError('');
        setLoading(true);
        try {
            await authAPI.switchAccountType(targetType);
            await checkAuth();
        } catch (e) {
            setError(e?.message || 'Failed to switch account');
        }
        setLoading(false);
    };

    const canPost = user && ['talent', 'agency_talent', 'admin'].includes(user.account_type);

    return (
        <div className="appShell">
            <div className="settings-page">
                <div className="settings-top-bar">
                    <button className="back-button" onClick={onNavigateToMainProfile}>
                        <FiArrowLeft size={20} />
                    </button>
                </div>

                <main className="settings-content">
                    <div className="settings-header">
                        <h1>Switch Account Type</h1>
                    </div>

                    <div className="settings-section">
                        <h2 className="settings-section-title">Current Account</h2>
                        <div className="user-info-card">
                            <div className="user-info-item">
                                <span className="user-info-label">Username</span>
                                <span className="user-info-value">{user?.username}</span>
                            </div>
                            <div className="user-info-item">
                                <span className="user-info-label">Type</span>
                                <span className="user-info-value">{user?.account_type}</span>
                            </div>
                            <div className="user-info-item">
                                <span className="user-info-label">Can Post</span>
                                <span className="user-info-value">{canPost ? 'Yes' : 'No'}</span>
                            </div>
                        </div>
                    </div>

                    <div className="settings-section">
                        <h2 className="settings-section-title">Switch</h2>
                        {!canSwitch ? (
                            <p style={{ color: '#999' }}>Only user or talent accounts can switch between these types.</p>
                        ) : (
                            <button 
                                className="settings-button"
                                onClick={handleSwitch}
                                disabled={loading}
                            >
                                {loading ? 'Switching...' : `Switch to ${targetType}`}
                            </button>
                        )}
                        {error && (
                            <div style={{
                                backgroundColor: 'rgb(97, 44, 44)',
                                color: 'rgb(247, 78, 78)',
                                padding: '12px',
                                borderRadius: '6px',
                                marginTop: '16px',
                                fontSize: '14px',
                            }}>
                                {error}
                            </div>
                        )}
                    </div>
                </main>

                <hr className="footer-line" />
                <div className="footer-logo-container">
                    <img 
                    src={FooterLogo}
                    className="footer-logo" 
                    />
                </div>

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
