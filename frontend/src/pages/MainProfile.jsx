import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiMenu, FiX, FiSettings, FiSliders, FiEye, FiCreditCard, FiUsers, FiGift, FiHelpCircle, FiStar, FiEdit, FiGlobe, FiLock, FiCheck, FiLoader } from "react-icons/fi";
import { videosAPI, postsAPI } from "../services/api";
import "../styles/UserProfile.css";
import "../styles/Sidebar.css";

export default function MainProfile({ onMenuNavigate, onBack, onNavigate , onNavigateToSettings }) {
    //main profile shows the logged in user's profile
    const { user } = useAuth();

    const [myVideos, setMyVideos] = useState([]);
    const [myPhotos, setMyPhotos] = useState([]);
    const [videosLoading, setVideosLoading] = useState(true);
    const [videosError, setVideosError] = useState("");
    const [selectedVideo, setSelectedVideo] = useState(null);

    const [isEditing, setIsEditing] = useState(false);
    const [editTitle, setEditTitle] = useState("");
    const [editPrivacy, setEditPrivacy] = useState("public");
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [saveSuccess, setSaveSuccess] = useState(false);

    // Sidebar state
    const [sidebarOpen, setSidebarOpen] = useState(false);
        const handleMenuItemClick = (page) => {
            setSidebarOpen(false);
            if (onMenuNavigate) {
                onMenuNavigate(page);
            }
        };
        const handleSettingsClick = () => {
            setSidebarOpen(false);
            if (onNavigateToSettings) {
                onNavigateToSettings();
            }
        };
        
    const formatNumber = (num) => {
        if (num >= 1000) {
            return (num / 1000).toFixed(1) + "K";
        }
        return num;
    };

    const openEditMode = () => {
        if (selectedVideo) {
            setEditTitle(selectedVideo.title || "");
            setEditPrivacy(selectedVideo.privacy || "public");
            setIsEditing(true);
            setSaveError("");
            setSaveSuccess(false);
        }
    };

    const closeEditMode = () => {
        setIsEditing(false);
        setSaveError("");
        setSaveSuccess(false);
    };

    const handleSaveVideo = async () => {
        if (!selectedVideo || saving) return;

        setSaving(true);
        setSaveError("");
        setSaveSuccess(false);

        try {
            const result = await videosAPI.updateVideo(selectedVideo.id, {
                title: editTitle,
                privacy: editPrivacy,
            });

            // Update the video in local state
            setMyVideos((prev) =>
                prev.map((v) =>
                    v.id === selectedVideo.id ? { ...v, ...result.video } : v
                )
            );

            // Update selectedVideo with new data
            setSelectedVideo({ ...selectedVideo, ...result.video });
            setSaveSuccess(true);

            // Close edit mode after brief success indication
            setTimeout(() => {
                setIsEditing(false);
                setSaveSuccess(false);
            }, 1000);
        } catch (err) {
            setSaveError(err.message || "Failed to save changes");
        } finally {
            setSaving(false);
        }
    };

    const closeVideoModal = () => {
        setSelectedVideo(null);
        setIsEditing(false);
        setSaveError("");
        setSaveSuccess(false);
    };

    useEffect(() => {
        const loadMyContent = async () => {
            setVideosLoading(true);
            setVideosError("");
            try {
                const vids = await videosAPI.getMyVideos();
                setMyVideos(vids?.videos || []);
                // Also fetch unified posts and filter photos by current user
                const posts = await postsAPI.getFeed();
                const photos = (posts?.posts || []).filter(p => p.type === 'photo' && (p.user === user.id || p.user_username === user.username));
                setMyPhotos(photos);
            } catch (e) {
                setVideosError(e?.message || "Failed to load posts");
            } finally {
                setVideosLoading(false);
            }
        };

        loadMyContent();
    }, [user?.id, user?.username]);

    return (
        <div className="appShell">
            <div className="user-profile-page">
                {/* Top Bar */}
                <div className="profile-top-bar">
                    <button className="back-button" onClick={onBack}>
                        <FiArrowLeft size={20} />
                    </button>
                    <span className="profile-title">@{user.username}</span>
                    <button 
                    className="menuButton" 
                    onClick={() => setSidebarOpen(true)} 
                    title="Menu"
                >
                    <FiMenu size={20} />
                    </button>
                </div>

                {/* Profile Content */}
                <div className="profile-content">
                    {/* Avatar & Info */}
                    <div className="profile-header">
                        <div className="profile-avatar">
                            {user.username.charAt(0).toUpperCase()}
                        </div>
                        <h1 className="profile-display-name">{user.username}</h1>
                        {user.genre ? <span className="profile-genre">{user.genre}</span> : null}
                        {user.bio ? <p className="profile-bio">{user.bio}</p> : null}
                    </div>

                    {/* Stats */}
                    <div className="profile-stats">
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(myVideos.length + myPhotos.length)}</span>
                            <span className="stat-label">Posts</span>
                        </div>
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
                            {videosLoading ? (
                                <div className="profileGridStatus">Loading posts...</div>
                            ) : videosError ? (
                                <div className="profileGridStatus profileGridStatus--error">{videosError}</div>
                            ) : myVideos.length === 0 ? (
                                <div className="profileGridStatus">No posts yet</div>
                            ) : (
                                <>
                                    {myVideos.map((video) => (
                                        <button
                                            key={`video-${video.id}`}
                                            type="button"
                                            className="content-item content-item--button"
                                            onClick={() => setSelectedVideo(video)}
                                            aria-label="Open post"
                                        >
                                            <video
                                                className="content-thumbnail"
                                                src={video.stream_url || video.video_url}
                                                muted
                                                playsInline
                                                preload="metadata"
                                            />
                                            <div className="content-overlay">▶</div>
                                        </button>
                                    ))}
                                    {myPhotos.map((post) => (
                                        <div key={`photo-${post.id}`} className="content-item">
                                            <img
                                                className="content-thumbnail"
                                                src={(post.images && post.images[0] && (post.images[0].image_url || post.images[0].stream_url)) || ''}
                                                alt="photo post"
                                            />
                                        </div>
                                    ))}
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {selectedVideo ? (
                    <div className="profileModalOverlay" onClick={closeVideoModal}>
                        <div className="profileModal profileModal--withEdit" onClick={(e) => e.stopPropagation()}>
                            <div className="profileModalHeader">
                                <button
                                    type="button"
                                    className="profileModalClose"
                                    onClick={closeVideoModal}
                                    aria-label="Close"
                                >
                                    <FiX size={20} />
                                </button>
                                {!isEditing && (
                                    <button
                                        type="button"
                                        className="profileModalEdit"
                                        onClick={openEditMode}
                                        aria-label="Edit video"
                                    >
                                        <FiEdit size={18} />
                                    </button>
                                )}
                            </div>

                            <video
                                className="profileModalVideo"
                                src={selectedVideo.stream_url || selectedVideo.video_url}
                                controls
                                autoPlay
                                playsInline
                            />

                            {isEditing ? (
                                <div className="videoEditPanel">
                                    <h3 className="videoEditTitle">Edit Video</h3>

                                    {saveError && (
                                        <div className="videoEditError">{saveError}</div>
                                    )}

                                    {saveSuccess && (
                                        <div className="videoEditSuccess">
                                            <FiCheck size={16} />
                                            <span>Saved!</span>
                                        </div>
                                    )}

                                    <div className="videoEditField">
                                        <label htmlFor="editTitle">Title</label>
                                        <input
                                            id="editTitle"
                                            type="text"
                                            value={editTitle}
                                            onChange={(e) => setEditTitle(e.target.value)}
                                            placeholder="Enter video title..."
                                            maxLength={255}
                                        />
                                    </div>

                                    {user?.account_type !== 'agency_talent' && (
                                        <div className="videoEditField">
                                            <label>Privacy</label>
                                            <div className="privacyOptions">
                                                <button
                                                    type="button"
                                                    className={`privacyOption ${editPrivacy === 'public' ? 'active' : ''}`}
                                                    onClick={() => setEditPrivacy('public')}
                                                >
                                                    <FiGlobe size={18} />
                                                    <span>Public</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`privacyOption ${editPrivacy === 'private' ? 'active' : ''}`}
                                                    onClick={() => setEditPrivacy('private')}
                                                >
                                                    <FiLock size={18} />
                                                    <span>Private</span>
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {user?.account_type === 'agency_talent' && (
                                        <div className="videoEditField">
                                            <div style={{ fontSize: '14px', color: '#888', padding: '12px', backgroundColor: '#2a2a2a', borderRadius: '6px' }}>
                                                <strong>Privacy:</strong> {selectedVideo.privacy === 'public' ? 'Public' : 'Private'}
                                                <div style={{ fontSize: '12px', color: '#aaa', marginTop: '4px' }}>
                                                    Only your agency can change post privacy
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="videoEditActions">
                                        <button
                                            type="button"
                                            className="videoEditCancel"
                                            onClick={closeEditMode}
                                            disabled={saving}
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="button"
                                            className="videoEditSave"
                                            onClick={handleSaveVideo}
                                            disabled={saving}
                                        >
                                            {saving ? (
                                                <>
                                                    <FiLoader className="spin" size={16} />
                                                    <span>Saving...</span>
                                                </>
                                            ) : (
                                                <span>Save Changes</span>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="videoInfoPanel">
                                    <h3 className="videoInfoTitle">{selectedVideo.title || "Untitled"}</h3>
                                    <div className="videoInfoPrivacy">
                                        {selectedVideo.privacy === 'public' && <><FiGlobe size={14} /> <span>Public</span></>}
                                        {selectedVideo.privacy === 'private' && <><FiLock size={14} /> <span>Private</span></>}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                ) : null}

                {/* Sidebar Overlay */}
                {sidebarOpen && (
                    <div 
                        className="sidebarOverlay" 
                        onClick={() => setSidebarOpen(false)} 
                    />
                )}

                {/* Sidebar */}
                <div className={`sidebar ${sidebarOpen ? "sidebar--open" : ""}`}>
                    <div className="sidebarHeader">
                        <span className="sidebarTitle">Menu</span>
                        <button 
                            className="sidebarClose" 
                            onClick={() => setSidebarOpen(false)}
                        >
                            <FiX size={20} />
                        </button>
                    </div>
                    <div className="sidebarContent">
                        <button className="sidebarItem" onClick={handleSettingsClick}>
                            <FiSettings size={18} />
                            <span>Settings</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("favorites")}>
                            <FiStar size={18} />
                            <span>Favorites</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("profileVisibility")}>
                            <FiEye size={18} />
                            <span>Profile Visibility</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("feedPreferences")}>
                            <FiSliders size={18} />
                            <span>Feed Preferences</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("subscription")}>
                            <FiCreditCard size={18} />
                            <span>Subscription</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("switchAccount")}>
                            <FiUsers size={18} />
                            <span>Switch Account</span>
                        </button>
                        {user?.account_type === 'agency' && (
                            <button className="sidebarItem" onClick={() => handleMenuItemClick("inviteTalent")}>
                                <FiUsers size={18} style={{ color: '#10b981' }} />
                                <span>Invite Talent</span>
                            </button>
                        )}
                        {user?.account_type === 'talent' && !user?.can_switch_account && (
                            <button className="sidebarItem" onClick={() => handleMenuItemClick("joinAgencyTalent")}>
                                <FiUsers size={18} style={{ color: '#f59e0b' }} />
                                <span>Join Agency Talent</span>
                            </button>
                        )}
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("referralEarnings")}>
                            <FiGift size={18} />
                            <span>Referral Earnings</span>
                        </button>
                        <button className="sidebarItem" onClick={() => handleMenuItemClick("support")}>
                            <FiHelpCircle size={18} />
                            <span>Support</span>
                        </button>
                    </div>
                </div>

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}