import { useState } from "react";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiFlag, FiX, FiGrid, FiPlay } from "react-icons/fi";
import { reportsAPI } from "../services/api";
import "../styles/UserProfile.css";

// Mock user profiles data
const MOCK_PROFILES = {
    nova: {
        username: "nova",
        displayName: "Nova",
        genre: "Travel",
        bio: "Exploring the world one destination at a time",
        followers: 12500,
        following: 342,
        posts: 89,
        avatar: null,
        videos: [
            { id: 1, thumbnail: "/videos/Cars.mp4", title: "Morning Drive" },
            { id: 2, thumbnail: "/videos/Cars.mp4", title: "Road Trip" },
            { id: 3, thumbnail: "/videos/Cars.mp4", title: "Sunset Drive" },
        ]
    },
    kai: {
        username: "kai",
        displayName: "Kai",
        genre: "Cooking",
        bio: "Professional chef sharing quick recipes",
        followers: 8900,
        following: 156,
        posts: 67,
        avatar: null,
        videos: [
            { id: 1, thumbnail: "/videos/Cooking.mp4", title: "Quick Recipe" },
            { id: 2, thumbnail: "/videos/Cooking.mp4", title: "5 Min Meals" },
        ]
    },
    mila: {
        username: "mila",
        displayName: "Mila",
        genre: "Cats",
        bio: "Cat mom and trainer",
        followers: 15200,
        following: 89,
        posts: 124,
        avatar: null,
        videos: [
            { id: 1, thumbnail: "/videos/cattraining.mp4", title: "Cat Training" },
            { id: 2, thumbnail: "/videos/cattraining.mp4", title: "Cat Tips" },
            { id: 3, thumbnail: "/videos/cattraining.mp4", title: "My Cats" },
        ]
    },
    jules: {
        username: "jules",
        displayName: "Jules",
        genre: "Dogs",
        bio: "Dog trainer and animal lover",
        followers: 9800,
        following: 201,
        posts: 56,
        avatar: null,
        videos: [
            { id: 1, thumbnail: "/videos/DogTraining.mp4", title: "Dog Training" },
            { id: 2, thumbnail: "/videos/DogTraining.mp4", title: "Puppy Tips" },
        ]
    },
    rowan: {
        username: "rowan",
        displayName: "Rowan",
        genre: "Content",
        bio: "Content creator and storyteller",
        followers: 21000,
        following: 445,
        posts: 203,
        avatar: null,
        videos: [
            { id: 1, thumbnail: "/videos/contentcreator.mp4", title: "Behind the Scenes" },
            { id: 2, thumbnail: "/videos/contentcreator.mp4", title: "My Setup" },
            { id: 3, thumbnail: "/videos/contentcreator.mp4", title: "Day in Life" },
        ]
    },
};

const REPORT_REASONS = [
    { id: "spam", label: "Spam or misleading" },
    { id: "harassment", label: "Harassment or bullying" },
    { id: "inappropriate", label: "Inappropriate content" },
    { id: "impersonation", label: "Impersonation" },
    { id: "copyright", label: "Copyright violation" },
    { id: "other", label: "Other" },
];

export default function UserProfile({ username, onBack, onNavigate, onReportSubmit, onMessage }) {
    const [showReportModal, setShowReportModal] = useState(false);
    const [selectedReason, setSelectedReason] = useState("");
    const [reportNote, setReportNote] = useState("");
    const [reportSubmitted, setReportSubmitted] = useState(false);

    const profile = MOCK_PROFILES[username?.toLowerCase()] || null;

    const formatNumber = (num) => {
        if (num >= 1000) {
            return (num / 1000).toFixed(1) + "K";
        }
        return num;
    };

    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmitReport = async () => {
        if (!selectedReason || isSubmitting) return;

        setIsSubmitting(true);
        const reasonLabel = REPORT_REASONS.find(r => r.id === selectedReason)?.label;
        
        try {
            const data = await reportsAPI.submitReport(
                profile.username,
                selectedReason,
                reportNote || null
            );
            
            if (onReportSubmit) {
                onReportSubmit({
                    id: data.report.id,
                    reportedUser: profile.username,
                    reportedDisplayName: profile.displayName,
                    reason: reasonLabel,
                    note: reportNote,
                    date: data.report.created_at,
                });
            }
        } catch (error) {
            console.log('API not available, saving locally:', error.message);
            if (onReportSubmit) {
                onReportSubmit({
                    id: Date.now(),
                    reportedUser: profile.username,
                    reportedDisplayName: profile.displayName,
                    reason: reasonLabel,
                    note: reportNote,
                    date: new Date().toISOString(),
                });
            }
        }

        setIsSubmitting(false);
        setReportSubmitted(true);
        setTimeout(() => {
            setShowReportModal(false);
            setReportSubmitted(false);
            setSelectedReason("");
            setReportNote("");
        }, 2000);
    };

    if (!profile) {
        return (
            <div className="appShell">
                <div className="user-profile-page">
                    <div className="profile-top-bar">
                        <button className="back-button" onClick={onBack}>
                            <FiArrowLeft size={20} />
                        </button>
                        <span className="profile-title">Profile</span>
                        <div style={{ width: 40 }} />
                    </div>
                    <div className="profile-not-found">
                        <p>User not found</p>
                    </div>
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    return (
        <div className="appShell">
            <div className="user-profile-page">
                {/* Top Bar */}
                <div className="profile-top-bar">
                    <button className="back-button" onClick={onBack}>
                        <FiArrowLeft size={20} />
                    </button>
                    <span className="profile-title">@{profile.username}</span>
                    <button 
                        className="report-button"
                        onClick={() => setShowReportModal(true)}
                    >
                        <FiFlag size={18} />
                    </button>
                </div>

                {/* Profile Content */}
                <div className="profile-content">
                    {/* Avatar & Info */}
                    <div className="profile-header">
                        <div className="profile-avatar">
                            {profile.displayName.charAt(0)}
                        </div>
                        <h1 className="profile-display-name">{profile.displayName}</h1>
                        <span className="profile-genre">{profile.genre}</span>
                        <p className="profile-bio">{profile.bio}</p>
                    </div>

                    {/* Stats */}
                    <div className="profile-stats">
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(profile.posts)}</span>
                            <span className="stat-label">Posts</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(profile.followers)}</span>
                            <span className="stat-label">Followers</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(profile.following)}</span>
                            <span className="stat-label">Following</span>
                        </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="profile-actions">
                        <button className="follow-btn">Follow</button>
                        <button 
                            className="message-btn"
                            onClick={() => {
                                if (onMessage) {
                                    onMessage(profile.username, profile.displayName);
                                }
                            }}
                        >
                            Message
                        </button>
                    </div>

                    {/* Content Grid */}
                    <div className="content-section">
                        <div className="content-tabs">
                            <button className="content-tab active">
                                <FiGrid size={18} />
                                <span>Posts</span>
                            </button>
                        </div>

                        <div className="content-grid">
                            {profile.videos.map((video) => (
                                <div key={video.id} className="content-item">
                                    <video 
                                        src={video.thumbnail} 
                                        muted 
                                        loop
                                        className="content-thumbnail"
                                    />
                                    <div className="content-overlay">
                                        <FiPlay size={24} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <BottomNav onNavigate={onNavigate} />
            </div>

            {/* Report Modal */}
            {showReportModal && (
                <div className="modal-overlay" onClick={() => setShowReportModal(false)}>
                    <div className="modal-content report-modal" onClick={(e) => e.stopPropagation()}>
                        {reportSubmitted ? (
                            <div className="report-success">
                                <div className="success-icon">✓</div>
                                <h3>Report Submitted</h3>
                                <p>Thank you for helping keep SkillArea safe.</p>
                            </div>
                        ) : (
                            <>
                                <div className="modal-header">
                                    <h2>Report @{profile.username}</h2>
                                    <button 
                                        className="modal-close-btn"
                                        onClick={() => setShowReportModal(false)}
                                    >
                                        <FiX size={20} />
                                    </button>
                                </div>

                                <div className="modal-body">
                                    <p className="modal-description">
                                        Why are you reporting this profile?
                                    </p>

                                    <div className="report-reasons">
                                        {REPORT_REASONS.map((reason) => (
                                            <label key={reason.id} className="report-reason-item">
                                                <input
                                                    type="radio"
                                                    name="reportReason"
                                                    value={reason.id}
                                                    checked={selectedReason === reason.id}
                                                    onChange={(e) => setSelectedReason(e.target.value)}
                                                />
                                                <span className="reason-label">{reason.label}</span>
                                            </label>
                                        ))}
                                    </div>

                                    <div className="report-note-section">
                                        <label htmlFor="reportNote">Additional details (optional)</label>
                                        <textarea
                                            id="reportNote"
                                            value={reportNote}
                                            onChange={(e) => setReportNote(e.target.value)}
                                            placeholder="Provide more context..."
                                            rows={3}
                                        />
                                    </div>
                                </div>

                                <div className="modal-footer">
                                    <button 
                                        className="modal-cancel-btn"
                                        onClick={() => setShowReportModal(false)}
                                        disabled={isSubmitting}
                                    >
                                        Cancel
                                    </button>
                                    <button 
                                        className="modal-submit-btn report-submit-btn"
                                        onClick={handleSubmitReport}
                                        disabled={!selectedReason || isSubmitting}
                                    >
                                        {isSubmitting ? 'Submitting...' : 'Submit Report'}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
