import { useState } from "react";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import "../styles/Support.css";
import { FiArrowLeft, FiMail, FiX, FiChevronRight } from "react-icons/fi";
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

const EMAIL_CATEGORIES = {
    general: {
        label: "General Inquiry",
        subcategories: [],
    },
    account: {
        label: "Account Issues",
        subcategories: [
            "Can't log in",
            "Can't post content",
            "Account suspended",
            "Change email/username",
            "Delete account",
            "Other",
        ],
    },
    payment: {
        label: "Payment Issues",
        subcategories: [
            "Payment not processing",
            "Refund request",
            "Subscription issue",
            "Billing question",
            "Other",
        ],
    },
    platform: {
        label: "Platform Report",
        subcategories: [
            "Bug report",
            "Feature request",
            "Performance issue",
            "Other",
        ],
    },
    content: {
        label: "Content Issues",
        subcategories: [
            "Copyright claim",
            "Content removal request",
            "Other",
        ],
    },
};

export default function Support({ onNavigateToMainProfile, onNavigate }) {
    const [showEmailModal, setShowEmailModal] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState("");
    const [selectedSubcategory, setSelectedSubcategory] = useState("");

    const handleOptionClick = (optionId) => {
        if (optionId === "email") {
            setShowEmailModal(true);
            setSelectedCategory("");
            setSelectedSubcategory("");
        }
    };

    const handleCategoryChange = (e) => {
        setSelectedCategory(e.target.value);
        setSelectedSubcategory("");
    };

    const handleSubcategoryChange = (e) => {
        setSelectedSubcategory(e.target.value);
    };

    const handleSendEmail = () => {
        let subject = "";
        
        if (selectedCategory) {
            const categoryLabel = EMAIL_CATEGORIES[selectedCategory]?.label || "";
            if (selectedSubcategory) {
                subject = `${categoryLabel}: ${selectedSubcategory}`;
            } else {
                subject = categoryLabel;
            }
        }

        const encodedSubject = encodeURIComponent(subject);
        window.open(`mailto:${SUPPORT_EMAIL}?subject=${encodedSubject}`, "_blank");
        setShowEmailModal(false);
    };

    const currentSubcategories = selectedCategory 
        ? EMAIL_CATEGORIES[selectedCategory]?.subcategories || []
        : [];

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

                <hr className="footer-line" />
                <div className="footer-logo-container">
                    <img 
                    src={FooterLogo}
                    className="footer-logo" 
                    />
                </div>

                <BottomNav onNavigate={onNavigate} />
            </div>

            {/* Email Modal */}
            {showEmailModal && (
                <div className="modal-overlay" onClick={() => setShowEmailModal(false)}>
                    <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Email Support</h2>
                            <button 
                                className="modal-close-btn"
                                onClick={() => setShowEmailModal(false)}
                            >
                                <FiX size={20} />
                            </button>
                        </div>

                        <div className="modal-body">
                            <p className="modal-description">
                                Select a category to help us route your request
                            </p>

                            <div className="form-group">
                                <label htmlFor="category">Category</label>
                                <select
                                    id="category"
                                    value={selectedCategory}
                                    onChange={handleCategoryChange}
                                    className="support-select"
                                >
                                    <option value="">Select a category...</option>
                                    {Object.entries(EMAIL_CATEGORIES).map(([key, value]) => (
                                        <option key={key} value={key}>
                                            {value.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {currentSubcategories.length > 0 && (
                                <div className="form-group">
                                    <label htmlFor="subcategory">Sub-category</label>
                                    <select
                                        id="subcategory"
                                        value={selectedSubcategory}
                                        onChange={handleSubcategoryChange}
                                        className="support-select"
                                    >
                                        <option value="">Select a sub-category...</option>
                                        {currentSubcategories.map((sub) => (
                                            <option key={sub} value={sub}>
                                                {sub}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {selectedCategory && (
                                <div className="subject-preview">
                                    <span className="preview-label">Subject line preview:</span>
                                    <span className="preview-text">
                                        {selectedSubcategory 
                                            ? `${EMAIL_CATEGORIES[selectedCategory]?.label}: ${selectedSubcategory}`
                                            : EMAIL_CATEGORIES[selectedCategory]?.label
                                        }
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="modal-footer">
                            <button 
                                className="modal-cancel-btn"
                                onClick={() => setShowEmailModal(false)}
                            >
                                Cancel
                            </button>
                            <button 
                                className="modal-submit-btn"
                                onClick={handleSendEmail}
                                disabled={!selectedCategory}
                            >
                                <FiMail size={16} />
                                Email Us Directly
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
