import { useState, useEffect } from "react";
import { agencyAPI } from "../services/api";
import {
    FiArrowLeft, FiGlobe, FiLock, FiEyeOff, FiLoader, FiChevronRight,
    FiFolder, FiVideo, FiImage, FiCheck
} from "react-icons/fi";
import BottomNav from "../components/layout/BottomNav";
import "../styles/AgencyTalentManager.css";

export default function AgencyTalentManager({ talentId, talentUsername, onBack, onNavigate }) {
    const [loading, setLoading] = useState(true);
    const [content, setContent] = useState(null);
    const [error, setError] = useState(null);
    const [savingPrivacy, setSavingPrivacy] = useState(null);
    const [success, setSuccess] = useState(null);

    useEffect(() => {
        if (talentId) {
            fetchTalentContent();
        }
    }, [talentId]);

    const fetchTalentContent = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await agencyAPI.getTalentContent(talentId);
            setContent(data);
        } catch (err) {
            setError('Failed to load talent content');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleSubfolderPrivacyChange = async (subfolderId, newPrivacy) => {
        setSavingPrivacy(subfolderId);
        try {
            await agencyAPI.updateTalentSubfolderPrivacy(talentId, subfolderId, newPrivacy);
            await fetchTalentContent();
            showSuccess(`Folder privacy updated to ${newPrivacy}`);
        } catch (err) {
            setError(err.message || 'Failed to update folder privacy');
        } finally {
            setSavingPrivacy(null);
        }
    };

    const showSuccess = (message) => {
        setSuccess(message);
        setTimeout(() => setSuccess(null), 2000);
    };

    const getPrivacyIcon = (privacy) => {
        switch (privacy) {
            case 'public': return <FiGlobe size={16} />;
            case 'private': return <FiLock size={16} />;
            case 'hidden': return <FiEyeOff size={16} />;
            default: return <FiGlobe size={16} />;
        }
    };

    const getPrivacyColor = (privacy) => {
        switch (privacy) {
            case 'public': return '#22c55e';
            case 'private': return '#3b82f6';
            case 'hidden': return '#6b7280';
            default: return '#22c55e';
        }
    };

    const renderContentSection = (sectionName, sectionData, sectionIcon, sectionColor) => {
        const subfolders = sectionData?.subfolders || [];
        const videos = sectionData?.videos || [];
        const photoPosts = sectionData?.photo_posts || [];
        const totalItems = videos.length + photoPosts.length +
            subfolders.reduce((acc, sf) => acc + (sf.video_count || 0) + (sf.photo_post_count || 0), 0);

        return (
            <div className="content-section" key={sectionName}>
                <div className="section-header" style={{ borderLeftColor: sectionColor }}>
                    <div className="section-icon" style={{ background: `${sectionColor}20`, color: sectionColor }}>
                        {sectionIcon}
                    </div>
                    <div className="section-info">
                        <span className="section-title">{sectionName.charAt(0).toUpperCase() + sectionName.slice(1)} Folder</span>
                        <span className="section-count">{totalItems} items</span>
                    </div>
                </div>

                {/* Subfolders */}
                {subfolders.length > 0 && (
                    <div className="subfolders-list">
                        {subfolders.map((subfolder) => (
                            <div key={subfolder.id} className="subfolder-item">
                                <div className="subfolder-info">
                                    <FiFolder size={18} style={{ color: sectionColor }} />
                                    <span className="subfolder-name">{subfolder.name}</span>
                                    <span className="subfolder-count">
                                        {(subfolder.video_count || 0) + (subfolder.photo_post_count || 0)} items
                                    </span>
                                </div>
                                <div className="privacy-selector">
                                    <select
                                        value={subfolder.privacy_type || subfolder.privacy}
                                        onChange={(e) => handleSubfolderPrivacyChange(subfolder.id, e.target.value)}
                                        disabled={savingPrivacy === subfolder.id}
                                        className={`privacy-select ${subfolder.privacy_type || subfolder.privacy}`}
                                    >
                                        <option value="public">Public</option>
                                        <option value="private">Private</option>
                                        <option value="hidden">Hidden</option>
                                    </select>
                                    {savingPrivacy === subfolder.id && (
                                        <FiLoader size={14} className="spin" />
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Root videos */}
                {videos.length > 0 && (
                    <div className="content-items">
                        <h4 className="items-title">
                            <FiVideo size={14} /> Videos ({videos.length})
                        </h4>
                        <div className="items-grid">
                            {videos.slice(0, 6).map((video) => (
                                <div key={video.id} className="content-item">
                                    <div className="item-thumb video">
                                        {video.video_url ? (
                                            <video src={video.video_url} muted />
                                        ) : (
                                            <FiVideo size={20} />
                                        )}
                                    </div>
                                </div>
                            ))}
                            {videos.length > 6 && (
                                <div className="content-item more">
                                    +{videos.length - 6}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Root photo posts */}
                {photoPosts.length > 0 && (
                    <div className="content-items">
                        <h4 className="items-title">
                            <FiImage size={14} /> Photos ({photoPosts.length})
                        </h4>
                        <div className="items-grid">
                            {photoPosts.slice(0, 6).map((post) => (
                                <div key={post.id} className="content-item">
                                    <div className="item-thumb photo">
                                        {post.photos?.[0]?.image_url ? (
                                            <img src={post.photos[0].image_url} alt="" />
                                        ) : (
                                            <FiImage size={20} />
                                        )}
                                    </div>
                                </div>
                            ))}
                            {photoPosts.length > 6 && (
                                <div className="content-item more">
                                    +{photoPosts.length - 6}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {subfolders.length === 0 && videos.length === 0 && photoPosts.length === 0 && (
                    <p className="empty-section">No content in this folder</p>
                )}
            </div>
        );
    };

    return (
        <div className="appShell">
            <div className="agency-talent-manager">
                {/* Header */}
                <div className="manager-header">
                    <button className="back-btn" onClick={onBack}>
                        <FiArrowLeft size={20} />
                    </button>
                    <div className="header-info">
                        <h1>Manage Content</h1>
                        <span className="talent-username">@{talentUsername}</span>
                    </div>
                </div>

                {/* Success message */}
                {success && (
                    <div className="success-message">
                        <FiCheck size={16} />
                        <span>{success}</span>
                    </div>
                )}

                {/* Error message */}
                {error && (
                    <div className="error-message">{error}</div>
                )}

                {/* Content */}
                {loading ? (
                    <div className="loading-state">
                        <FiLoader size={32} className="spin" />
                        <p>Loading content...</p>
                    </div>
                ) : content ? (
                    <div className="content-sections">
                        {renderContentSection('public', content.public, <FiGlobe size={20} />, '#22c55e')}
                        {renderContentSection('private', content.private, <FiLock size={20} />, '#3b82f6')}
                        {renderContentSection('hidden', content.hidden, <FiEyeOff size={20} />, '#6b7280')}
                    </div>
                ) : (
                    <div className="empty-state">
                        <p>No content found</p>
                    </div>
                )}

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
