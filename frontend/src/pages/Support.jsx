import { useState, useEffect } from "react";
import BottomNav from "../components/layout/BottomNav";
import { reportsAPI } from "../services/api";
import "../styles/Settings.css";
import "../styles/Support.css";
import { FiArrowLeft, FiFlag, FiMail, FiX, FiChevronRight, FiLoader } from "react-icons/fi";


const SUPPORT_EMAIL = "rimsha.memon21@gmail.com";

const SUPPORT_OPTIONS = [
    {
        id: "report",
        label: "Profile Reports",
        icon: FiFlag,
        description: "View your submitted profile reports",
    },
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
    const [showReportsView, setShowReportsView] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState("");
    const [selectedSubcategory, setSelectedSubcategory] = useState("");
    
    // Reports state
    const [reports, setReports] = useState([]);
    const [reportsLoading, setReportsLoading] = useState(false);
    const [reportsError, setReportsError] = useState(null);
    const [reportCount, setReportCount] = useState(0);

    // Fetch report count on mount
    useEffect(() => {
        fetchReportCount();
    }, []);

    const fetchReportCount = async () => {
        try {
            const data = await reportsAPI.getMyReports();
            setReportCount(data.reports?.length || 0);
        } catch (error) {
            console.log('Could not fetch report count:', error.message);
        }
    };

    // Fetch reports when opening reports view
    const fetchReports = async () => {
        setReportsLoading(true);
        setReportsError(null);
        try {
            const data = await reportsAPI.getMyReports();
            setReports(data.reports || []);
            setReportCount(data.reports?.length || 0);
        } catch (error) {
            console.log('Could not fetch reports:', error.message);
            setReportsError('Could not load reports. Please try again.');
        } finally {
            setReportsLoading(false);
        }
    };

    const handleOptionClick = (optionId) => {
        if (optionId === "email") {
            setShowEmailModal(true);
            setSelectedCategory("");
            setSelectedSubcategory("");
        } else if (optionId === "report") {
            setShowReportsView(true);
            fetchReports();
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

    const formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleDateString("en-US", { 
            month: "short", 
            day: "numeric", 
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    const getStatusClass = (status) => {
        switch (status) {
            case 'pending': return 'pending';
            case 'reviewed': return 'pending';
            case 'resolved': return 'resolved';
            case 'dismissed': return 'resolved';
            default: return 'pending';
        }
    };

    // Reports View
    if (showReportsView) {
        return (
            <div className="appShell">
                <div className="settings-page">
                    <div className="settings-top-bar">
                        <button className="back-button" onClick={() => setShowReportsView(false)}>
                            <FiArrowLeft size={20} />
                        </button>
                    </div>

                    <main className="settings-content">
                        <div className="settings-header">
                            <h1>My Profile Reports</h1>
                            <p className="reports-subtitle">Track the status of profiles you have reported</p>
                        </div>

                        <div className="reports-section">
                            {reportsLoading ? (
                                <div className="no-reports-message">
                                    <FiLoader size={48} className="spin" />
                                    <p>Loading reports...</p>
                                </div>
                            ) : reportsError ? (
                                <div className="no-reports-message">
                                    <FiFlag size={48} />
                                    <p>{reportsError}</p>
                                    <button 
                                        onClick={fetchReports}
                                        style={{ 
                                            marginTop: '12px', 
                                            padding: '8px 16px', 
                                            background: '#22c55e', 
                                            border: 'none', 
                                            borderRadius: '6px',
                                            color: 'black',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Retry
                                    </button>
                                </div>
                            ) : reports.length === 0 ? (
                                <div className="no-reports-message">
                                    <FiFlag size={48} />
                                    <p>No reports submitted yet</p>
                                    <span>When you report a profile, it will appear here</span>
                                </div>
                            ) : (
                                <div className="user-reports-list">
                                    {reports.map((report) => (
                                        <div key={report.id} className="user-report-item">
                                            <div className="report-user-info">
                                                <div className="report-avatar">
                                                    {report.reported_username?.charAt(0)?.toUpperCase() || "?"}
                                                </div>
                                                <div className="report-details">
                                                    <span className="reported-username">
                                                        @{report.reported_username}
                                                    </span>
                                                    <span className="report-reason">
                                                        {report.reason_display}
                                                    </span>
                                                </div>
                                            </div>
                                            {report.note && (
                                                <p className="report-note">"{report.note}"</p>
                                            )}
                                            <div className="report-meta">
                                                <span className="report-date">
                                                    {formatDate(report.created_at)}
                                                </span>
                                                <span className={`report-status ${getStatusClass(report.status)}`}>
                                                    {report.status_display}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </main>

                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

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
                                        {option.id === "report" && reportCount > 0 && (
                                            <span className="report-badge">{reportCount}</span>
                                        )}
                                        <FiChevronRight size={18} className="option-arrow" />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </main>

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
