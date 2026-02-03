import { useState, useEffect } from "react";
import BottomNav from "../components/layout/BottomNav";
import { privacyAPI, contentAPI } from "../services/api";
import {
    FiArrowLeft, FiGlobe, FiLock, FiLoader, FiCheck,
    FiChevronRight
} from "react-icons/fi";
import "../styles/Settings.css";
import "../styles/ProfileVisibility.css";
import FooterLogo from "../assets/FooterLogo.png";

export default function ProfileVisibility({ onNavigateToMainProfile, onNavigate, onNavigateToFolder }) {
    const [privacySetting, setPrivacySetting] = useState('public');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(null);

    const [publicCount, setPublicCount] = useState(0);
    const [privateCount, setPrivateCount] = useState(0);

    const profilePrivacyOptions = [
        {
            value: 'public',
            label: 'Public Profile',
            description: 'All content moves to public folder. Visible to everyone.',
            icon: FiGlobe
        },
        {
            value: 'private',
            label: 'Private Profile',
            description: 'All content moves to private folder. Users must request access.',
            icon: FiLock
        }
    ];

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [privacyData, contentData] = await Promise.all([
                privacyAPI.getPrivacySettings(),
                contentAPI.getMyContent()
            ]);
            setPrivacySetting(privacyData.privacy_setting);

            const pub = contentData.public || { subfolders: [], videos: [], photo_posts: [] };
            const priv = contentData.private || { subfolders: [], videos: [], photo_posts: [] };

            const pubSubfolderCount = pub.subfolders.reduce(
                (acc, sf) => acc + (sf.video_count || 0) + (sf.photo_post_count || 0), 0
            );
            const privSubfolderCount = priv.subfolders.reduce(
                (acc, sf) => acc + (sf.video_count || 0) + (sf.photo_post_count || 0), 0
            );

            setPublicCount(pub.videos.length + pub.photo_posts.length + pubSubfolderCount);
            setPrivateCount(priv.videos.length + priv.photo_posts.length + privSubfolderCount);
        } catch (err) {
            setError('Failed to load settings');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleProfilePrivacyChange = async (newSetting) => {
        if (newSetting === privacySetting || saving) return;

        const totalContent = publicCount + privateCount;
        const confirmMsg = totalContent > 0
            ? `This will move ALL your content (${totalContent} items) to the ${newSetting} folder. Continue?`
            : `Set your profile to ${newSetting}?`;

        if (!window.confirm(confirmMsg)) return;

        setSaving(true);
        setError(null);
        setSuccess(null);

        try {
            await privacyAPI.updatePrivacySettings(newSetting);
            setPrivacySetting(newSetting);
            await fetchData();
            showSuccessMessage(`Profile set to ${newSetting}. All content moved.`);
        } catch (err) {
            setError('Failed to update profile privacy');
            console.error(err);
        } finally {
            setSaving(false);
        }
    };

    const showSuccessMessage = (message) => {
        setSuccess(message);
        setTimeout(() => setSuccess(null), 2000);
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

                            {/* Content Folders Section */}
                            <div className="privacy-section">
                                <h2 className="privacy-section-title">Content Organization</h2>
                                <p className="privacy-section-desc">Manage your content in public and private folders</p>

                                <div className="main-folders">
                                    {/* Public Folder */}
                                    <button
                                        className="main-folder-card public"
                                        onClick={() => onNavigateToFolder('public')}
                                    >
                                        <div className="main-folder-icon">
                                            <FiGlobe size={28} />
                                        </div>
                                        <div className="main-folder-info">
                                            <span className="main-folder-name">Public Folder</span>
                                            <span className="main-folder-desc">Visible to everyone</span>
                                            <span className="main-folder-count">{publicCount} items</span>
                                        </div>
                                        <FiChevronRight size={20} className="main-folder-arrow" />
                                    </button>

                                    {/* Private Folder */}
                                    <button
                                        className="main-folder-card private"
                                        onClick={() => onNavigateToFolder('private')}
                                    >
                                        <div className="main-folder-icon">
                                            <FiLock size={28} />
                                        </div>
                                        <div className="main-folder-info">
                                            <span className="main-folder-name">Private Folder</span>
                                            <span className="main-folder-desc">Only you and granted users</span>
                                            <span className="main-folder-count">{privateCount} items</span>
                                        </div>
                                        <FiChevronRight size={20} className="main-folder-arrow" />
                                    </button>
                                </div>
                            </div>

                            <div className="privacy-note">
                                <p>
                                    <strong>Public:</strong> Visible to everyone<br />
                                    <strong>Private:</strong> Only you and users you grant access can view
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
