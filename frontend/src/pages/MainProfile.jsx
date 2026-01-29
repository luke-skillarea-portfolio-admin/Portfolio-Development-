import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiMenu, FiX, FiSettings, FiSliders, FiEye, FiCreditCard, FiUsers, FiGift, FiHelpCircle, FiHeart } from "react-icons/fi";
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
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(1000)}</span>
                            <span className="stat-label">Followers</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(1000)}</span>
                            <span className="stat-label">Following</span>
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
                    <div className="profileModalOverlay" onClick={() => setSelectedVideo(null)}>
                        <div className="profileModal" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                className="profileModalClose"
                                onClick={() => setSelectedVideo(null)}
                                aria-label="Close"
                            >
                                <FiX size={20} />
                            </button>
                            <video
                                className="profileModalVideo"
                                src={selectedVideo.stream_url || selectedVideo.video_url}
                                controls
                                autoPlay
                                playsInline
                            />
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
                            <FiHeart size={18} />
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
                            <span>Switch to Group Account</span>
                        </button>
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