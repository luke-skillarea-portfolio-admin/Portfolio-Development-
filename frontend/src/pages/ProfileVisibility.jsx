import { useState, useEffect } from "react";
import BottomNav from "../components/layout/BottomNav";
import { privacyAPI, videosAPI } from "../services/api";
import { FiArrowLeft, FiGlobe, FiLock, FiEyeOff, FiLoader, FiCheck, FiChevronDown, FiChevronRight, FiPlay } from "react-icons/fi";
import "../styles/Settings.css";
import "../styles/ProfileVisibility.css";
import FooterLogo from "../assets/FooterLogo.png";

export default function ProfileVisibility({ onNavigateToMainProfile, onNavigate }) {
    const [privacySetting, setPrivacySetting] = useState('public');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(null);

    // Video folders state
    const [videoFolders, setVideoFolders] = useState({
        public: [],
        private: [],
        hidden: []
    });
    const [videoCounts, setVideoCounts] = useState({ public: 0, private: 0, hidden: 0 });
    const [expandedFolder, setExpandedFolder] = useState(null);

    const profilePrivacyOptions = [
        {
            value: 'public',
            label: 'Public Profile',
            description: 'Your profile appears in search and discovery',
            icon: FiGlobe
        },
        {
            value: 'private',
            label: 'Private Profile',
            description: 'Profile visible but content requires approval',
            icon: FiLock
        },
        {
            value: 'hidden',
            label: 'Hidden Profile',
            description: "Profile won't appear in search or feed",
            icon: FiEyeOff
        }
    ];

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [privacyData, videosData] = await Promise.all([
                privacyAPI.getPrivacySettings(),
                videosAPI.getMyVideosByPrivacy()
            ]);
            setPrivacySetting(privacyData.privacy_setting);
            setVideoFolders({
                public: videosData.public || [],
                private: videosData.private || [],
                hidden: videosData.hidden || []
            });
            setVideoCounts(videosData.counts || { public: 0, private: 0, hidden: 0 });
        } catch (err) {
            setError('Failed to load settings');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleProfilePrivacyChange = async (newSetting) => {
        if (newSetting === privacySetting || saving) return;

        setSaving(true);
        setError(null);
        setSuccess(null);

        try {
            await Promise.all([
                privacyAPI.updatePrivacySettings(newSetting),
                videosAPI.bulkUpdatePrivacy(newSetting)
            ]);
            setPrivacySetting(newSetting);

            const videosData = await videosAPI.getMyVideosByPrivacy();
            setVideoFolders({
                public: videosData.public || [],
                private: videosData.private || [],
                hidden: videosData.hidden || []
            });
            setVideoCounts(videosData.counts || { public: 0, private: 0, hidden: 0 });

            showSuccess(`Profile and all videos set to ${newSetting}`);
        } catch (err) {
            setError('Failed to update settings');
            console.error(err);
        } finally {
            setSaving(false);
        }
    };

    const handleSingleVideoPrivacy = async (videoId, newPrivacy) => {
        try {
            await videosAPI.updateVideoPrivacy(videoId, newPrivacy);
            // Refresh video data
            const videosData = await videosAPI.getMyVideosByPrivacy();
            setVideoFolders({
                public: videosData.public || [],
                private: videosData.private || [],
                hidden: videosData.hidden || []
            });
            setVideoCounts(videosData.counts || { public: 0, private: 0, hidden: 0 });
            showSuccess('Video privacy updated');
        } catch (err) {
            setError('Failed to update video');
            console.error(err);
        }
    };

    const showSuccess = (message) => {
        setSuccess(message);
        setTimeout(() => setSuccess(null), 2000);
    };

    const toggleFolder = (folder) => {
        setExpandedFolder(expandedFolder === folder ? null : folder);
    };

    const getFolderIcon = (type) => {
        switch (type) {
            case 'public': return FiGlobe;
            case 'private': return FiLock;
            case 'hidden': return FiEyeOff;
            default: return FiGlobe;
        }
    };

    const getFolderColor = (type) => {
        switch (type) {
            case 'public': return '#22c55e';
            case 'private': return '#3b82f6';
            case 'hidden': return '#6b7280';
            default: return '#22c55e';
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
                        <h1>Profile Visibility</h1>
                    </div>

                    {loading ? (
                        <div className="privacy-loading">
                            <FiLoader size={32} className="spin" />
                            <p>Loading settings...</p>
                        </div>
                    ) : (
                        <>
                            {error && (
                                <div className="privacy-error">{error}</div>
                            )}

                            {success && (
                                <div className="privacy-success">
                                    <FiCheck size={16} />
                                    <span>{success}</span>
                                </div>
                            )}

                            {/* Profile Visibility Section */}
                            <div className="privacy-section">
                                <h2 className="privacy-section-title">Profile Discoverability</h2>
                                <div className="privacy-options">
                                    {profilePrivacyOptions.map((option) => {
                                        const Icon = option.icon;
                                        const isSelected = privacySetting === option.value;

                                        return (
                                            <button
                                                key={option.value}
                                                className={`privacy-option ${isSelected ? 'selected' : ''}`}
                                                onClick={() => handleProfilePrivacyChange(option.value)}
                                                disabled={saving}
                                            >
                                                <div className="privacy-option-icon">
                                                    <Icon size={24} />
                                                </div>
                                                <div className="privacy-option-content">
                                                    <span className="privacy-option-label">{option.label}</span>
                                                    <span className="privacy-option-description">{option.description}</span>
                                                </div>
                                                <div className={`privacy-option-radio ${isSelected ? 'checked' : ''}`}>
                                                    {isSelected && <div className="radio-dot" />}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Video Folders */}
                            <div className="privacy-section">
                                <h2 className="privacy-section-title">Video Folders</h2>
                                <p className="privacy-section-desc">Manage individual video privacy</p>

                                {['public', 'private', 'hidden'].map((folderType) => {
                                    const Icon = getFolderIcon(folderType);
                                    const color = getFolderColor(folderType);
                                    const isExpanded = expandedFolder === folderType;
                                    const videos = videoFolders[folderType] || [];
                                    const count = videoCounts[folderType] || 0;

                                    return (
                                        <div key={folderType} className="video-folder">
                                            <button
                                                className="folder-header"
                                                onClick={() => toggleFolder(folderType)}
                                            >
                                                <div className="folder-icon" style={{ backgroundColor: `${color}20`, color }}>
                                                    <Icon size={20} />
                                                </div>
                                                <div className="folder-info">
                                                    <span className="folder-name">{folderType.charAt(0).toUpperCase() + folderType.slice(1)} Videos</span>
                                                    <span className="folder-count">{count} videos</span>
                                                </div>
                                                {isExpanded ? <FiChevronDown size={20} /> : <FiChevronRight size={20} />}
                                            </button>

                                            {isExpanded && (
                                                <div className="folder-content">
                                                    {videos.length === 0 ? (
                                                        <p className="folder-empty">No {folderType} videos</p>
                                                    ) : (
                                                        <div className="folder-videos">
                                                            {videos.map((video) => (
                                                                <div key={video.id} className="folder-video-item">
                                                                    <div className="video-thumb">
                                                                        <video src={video.stream_url} muted />
                                                                        <FiPlay className="play-icon" size={16} />
                                                                    </div>
                                                                    <div className="video-info">
                                                                        <span className="video-title">{video.title || 'Untitled'}</span>
                                                                    </div>
                                                                    <select
                                                                        className="video-privacy-select"
                                                                        value={video.privacy}
                                                                        onChange={(e) => handleSingleVideoPrivacy(video.id, e.target.value)}
                                                                    >
                                                                        <option value="public">Public</option>
                                                                        <option value="private">Private</option>
                                                                        <option value="hidden">Hidden</option>
                                                                    </select>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="privacy-note">
                                <p>
                                    <strong>Public:</strong> Visible to everyone<br />
                                    <strong>Private:</strong> Only you and users you grant access can view<br />
                                    <strong>Hidden:</strong> Only visible to you
                                </p>
                            </div>
                        </>
                    )}

                    <hr className="footer-line" />
                    <div className="footer-logo-container">
                        <img 
                        src={FooterLogo}
                        className="footer-logo" 
                        />
                    </div>

                </main>

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
