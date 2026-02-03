import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import "../styles/Support.css";
import { FiArrowLeft, FiMail, FiChevronRight } from "react-icons/fi";
import FooterLogo from "../assets/FooterLogo.png";


const SUPPORT_EMAIL = "Contact@portf4olio.com";

const SUPPORT_OPTIONS = [
    {
        id: "email",
        label: "Email Us Directly",
        icon: FiMail,
        description: "Send us an email about any issue",
    },
];

export default function Support({ onNavigateToMainProfile, onNavigate }) {
    const handleOptionClick = (optionId) => {
        if (optionId === "email") {
            window.location.href = `mailto:${SUPPORT_EMAIL}`;
        }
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
                                        onClick={() => handleOptionClick(option.id)}
                                    >
                                        <Icon size={22} />
                                        <div className="support-option-text">
                                            <span className="support-option-label">{option.label}</span>
                                            <span className="support-option-desc">{option.description}</span>
                                        </div>
                                        <FiChevronRight size={18} className="option-arrow" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </main>
                <div className="app-download-section">
                    <button className="IOS-DownloadBtn">
                        Download IOS
                    </button>
                    <button className="Android-DownloadBtn">
                        Download APK
                    </button>
                </div>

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
