import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import { FiArrowLeft } from "react-icons/fi";
import FooterLogo from "../assets/FooterLogo.png";

export default function ReferralEarnings({ onNavigateToMainProfile, onNavigate }) {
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
                        <h1>Referral Earnings</h1>
                    </div>

                    {/* Empty for now */}
                    <div className="settings-section">
                        <p style={{ color: '#999', textAlign: 'center', marginTop: '40px' }}>
                            Referral earnings coming soon...
                            <br /><br />
                            1 Referral = $10.99 Credit = 1 month Subscription
                        </p>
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
