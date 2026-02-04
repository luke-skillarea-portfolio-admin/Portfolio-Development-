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

    const canSwitch = user?.can_switch_account;
    const switchableType = user?.switchable_account_type;

    const handleSwitch = async () => {
        setError('');
        setLoading(true);
        try {
            await authAPI.switchAccountType();
            await checkAuth();
        } catch (e) {
            setError(e?.message || 'Failed to switch account');
        }
        setLoading(false);
    };

    const getAccountTypeDisplay = (accountType) => {
        const typeMap = {
            "user": "User",
            "talent": "Talent", 
            "agency": "Agency",
            "agency_talent": "Agency Talent",
            "admin": "Admin"
        };
        return typeMap[accountType] || accountType;
    };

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
                                <span className="user-info-value">{getAccountTypeDisplay(user?.account_type)}</span>
                            </div>
                        </div>
                    </div>

                    <div className="settings-section">
                        <h2 className="settings-section-title">Switch Account</h2>
                        {!canSwitch ? (
                            <div style={{ 
                                backgroundColor: '#2a2a2a', 
                                padding: '16px', 
                                borderRadius: '8px',
                                color: '#b0b0b0' 
                            }}>
                                <p>You need both a Talent account and an Agency Talent account with the same email to use account switching.</p>
                                <p style={{ marginTop: '8px', fontSize: '14px' }}>
                                    Create additional accounts through the signup page with the same email and password.
                                </p>
                            </div>
                        ) : (
                            <div>
                                <div style={{ 
                                    backgroundColor: '#2a2a2a', 
                                    padding: '16px', 
                                    borderRadius: '8px',
                                    marginBottom: '16px'
                                }}>
                                    <p style={{ color: '#b0b0b0', marginBottom: '8px' }}>
                                        Switch to your <strong>{getAccountTypeDisplay(switchableType)}</strong> account
                                    </p>
                                    <p style={{ color: '#888', fontSize: '14px' }}>
                                        You can switch back anytime using this same feature.
                                    </p>
                                </div>
                                <button 
                                    className="settings-button"
                                    onClick={handleSwitch}
                                    disabled={loading}
                                    style={{
                                        backgroundColor: loading ? '#666' : '#007AFF',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: '6px',
                                        padding: '12px 24px',
                                        fontSize: '16px',
                                        cursor: loading ? 'not-allowed' : 'pointer',
                                        fontWeight: 'bold'
                                    }}
                                >
                                    {loading ? 'Switching...' : `Switch to ${getAccountTypeDisplay(switchableType)}`}
                                </button>
                            </div>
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
