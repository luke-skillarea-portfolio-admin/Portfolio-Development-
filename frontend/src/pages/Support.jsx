import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import "../styles/Support.css";
import { FiArrowLeft, FiMail, FiChevronRight, FiBriefcase, FiCalendar, FiExternalLink } from "react-icons/fi";
import { SettingsLayout } from "../components/layout/SettingsLayout";


const SUPPORT_EMAIL = "Contact@portf4olio.com";

const SUPPORT_OPTIONS = [
    {
        id: "email",
        label: "Email Us Directly",
        icon: FiMail,
        description: "Send us an email about any issue",
    },
];

// External sister-services shown as their own group so they're clearly
// off-platform (visitors land on skillarea.com / creatorcollabo.org in a new tab).
const EXTERNAL_RESOURCES = [
    {
        id: "skillarea",
        label: "SkillArea.com",
        description: "Find Work",
        href: "https://skillarea.com/",
        icon: FiBriefcase,
    },
    {
        id: "creatorcollabo",
        label: "CreatorCollabo.org",
        description: "Find Events",
        href: "https://creatorcollabo.org/",
        icon: FiCalendar,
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
            <SettingsLayout onNavigateToMainProfile={onNavigateToMainProfile}>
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

                <div className="support-section">
                    <p className="support-subtitle">External Resources</p>
                    <div className="support-options">
                        {EXTERNAL_RESOURCES.map((link) => {
                            const Icon = link.icon;
                            return (
                                <a
                                    key={link.id}
                                    href={link.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="support-option-btn support-option-link"
                                    aria-label={`${link.label} - ${link.description} (opens in a new tab)`}
                                >
                                    <Icon size={22} />
                                    <div className="support-option-text">
                                        <span className="support-option-label">{link.label}</span>
                                        <span className="support-option-desc">{link.description}</span>
                                    </div>
                                    <FiExternalLink size={16} className="option-arrow" aria-hidden="true" />
                                </a>
                            );
                        })}
                    </div>
                </div>
                <div className="app-download-section">
                    <a className="IOS-DownloadBtn">
                        Download IOS
                    </a>
                    <a 
                    className="Android-DownloadBtn"
                    href="/portf4olio.apk" 
                    download="portf4olio.apk"
                    >
                        Download APK
                    </a>
                </div>
            </SettingsLayout>
            <BottomNav onNavigate={onNavigate} />
        </div>
    );
}
