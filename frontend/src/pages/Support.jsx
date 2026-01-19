import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import "../styles/Support.css";
import { FiDollarSign, FiAlertCircle, FiFlag, FiMail } from "react-icons/fi";

const SUPPORT_EMAIL = "support@skillarea.com";

const SUPPORT_OPTIONS = [
    {
        id: "payout",
        label: "Payout Issues",
        icon: FiDollarSign,
        description: "Problems with payments, withdrawals, or earnings",
    },
    {
        id: "account",
        label: "Account Issues",
        icon: FiAlertCircle,
        description: "Can't post, login problems, or account access",
    },
    {
        id: "report",
        label: "Profile Reports",
        icon: FiFlag,
        description: "Report a profile or content issue",
    },
];

export default function Support({ onNavigateToFeed, onNavigate }) {

    const handleEmailClick = () => {
        window.open(`mailto:${SUPPORT_EMAIL}`, "_blank");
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
                        <h1>Support</h1>
                    </div>

                    <div className="support-section">
                        <p className="support-subtitle">How can we help you?</p>
                        
                        <div className="support-options">
                            {SUPPORT_OPTIONS.map((option) => {
                                const Icon = option.icon;
                                return (
                                    <button
                                        key={option.id}
                                        className="support-option-btn"
                                    >
                                        <Icon size={22} />
                                        <div className="support-option-text">
                                            <span className="support-option-label">{option.label}</span>
                                            <span className="support-option-desc">{option.description}</span>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        <button className="support-email-btn" onClick={handleEmailClick}>
                            <FiMail size={18} />
                            <span>Email us directly</span>
                        </button>
                    </div>
                </main>

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
