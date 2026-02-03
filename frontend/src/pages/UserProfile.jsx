import { useState, useEffect } from "react";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiPlay, FiStar, FiX, FiImage } from "react-icons/fi";
import { MdHandshake } from "react-icons/md";
import { usersAPI, talentFavoritesAPI } from "../services/api";
import "../styles/UserProfile.css";

export default function UserProfile({ username, onBack, onNavigate, onMessage, currentUser }) {
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [isFavorited, setIsFavorited] = useState(false);
    const [favoriteLoading, setFavoriteLoading] = useState(false);
    const [selectedPost, setSelectedPost] = useState(null);
    const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);

    useEffect(() => {
        const fetchProfile = async () => {
            if (!username) {
                setLoading(false);
                return;
            }

            try {
                setLoading(true);
                setError(null);
                const data = await usersAPI.getUserProfile(username);
                setProfile(data.profile);

                // Check if this talent is favorited
                if (data.profile?.id && currentUser && data.profile.id !== currentUser.id) {
                    try {
                        const favData = await talentFavoritesAPI.checkFavorite(data.profile.id);
                        setIsFavorited(favData.is_favorited);
                    } catch {
                        // Ignore favorite check errors
                    }
                }
            } catch (err) {
                setError(err.message || 'Failed to load profile');
            } finally {
                setLoading(false);
            }
        };

        fetchProfile();
    }, [username, currentUser]);

    const handleToggleFavorite = async () => {
        if (!profile?.id || favoriteLoading) return;

        setFavoriteLoading(true);
        try {
            const result = await talentFavoritesAPI.toggleFavorite(profile.id);
            setIsFavorited(result.favorited);
        } catch (err) {
            console.error('Failed to toggle favorite:', err.message);
        } finally {
            setFavoriteLoading(false);
        }
    };

    const isOwnProfile = currentUser && profile && currentUser.id === profile.id;

    const formatNumber = (num) => {
        if (num >= 1000) {
            return (num / 1000).toFixed(1) + "K";
        }
        return num;
    };

    const openPost = (post, type) => {
        setSelectedPost({ ...post, type });
        setCurrentPhotoIndex(0);
    };

    const closePostModal = () => {
        setSelectedPost(null);
        setCurrentPhotoIndex(0);
    };

    const nextPhoto = () => {
        if (selectedPost?.images && currentPhotoIndex < selectedPost.images.length - 1) {
            setCurrentPhotoIndex(prev => prev + 1);
        }
    };

    const prevPhoto = () => {
        if (currentPhotoIndex > 0) {
            setCurrentPhotoIndex(prev => prev - 1);
        }
    };

    const allPosts = [
        ...(profile?.videos || []).map(v => ({ ...v, type: 'video' })),
        ...(profile?.photo_posts || []).map(p => ({ ...p, type: 'photo' }))
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    if (loading) {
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
                    <div className="profile-loading">
                        <p>Loading...</p>
                    </div>
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    if (error || !profile) {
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
                        <p>{error || 'User not found'}</p>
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
                    {!isOwnProfile && currentUser ? (
                        <button
                            className={`favorite-talent-btn ${isFavorited ? 'favorited' : ''}`}
                            onClick={handleToggleFavorite}
                            disabled={favoriteLoading}
                        >
                            <FiStar
                                size={20}
                                fill={isFavorited ? '#facc15' : 'none'}
                                color={isFavorited ? '#facc15' : 'currentColor'}
                            />
                        </button>
                    ) : (
                        <div style={{ width: 40 }} />
                    )}
                </div>

                {/* Profile Content */}
                <div className="profile-content">
                    {/* Collaboration Logo */}
                    <div className="collab-container">
                        <MdHandshake size={22}/>
                        <div className="num-collabs">
                            1.3k
                        </div>
                    </div>
                    {/* Avatar & Info */}
                    <div className="profile-header">
                        <div className="profile-avatar">
                            {profile.username?.charAt(0).toUpperCase()}
                        </div>
                        <h1 className="profile-display-name">{profile.username}</h1>
                        {profile.genre && <span className="profile-genre">{profile.genre}</span>}
                        {profile.bio && <p className="profile-bio">{profile.bio}</p>}
                    </div>

                    {/* Stats */}
                    <div className="profile-stats">
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(profile.post_count || 0)}</span>
                            <span className="stat-label">Posts</span>
                        </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="profile-actions">
                        <button
                            className="message-btn"
                            onClick={() => {
                                if (onMessage) {
                                    onMessage(profile.username, profile.username);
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

                        {allPosts.length > 0 ? (
                            <div className="content-grid">
                                {allPosts.map((post) => (
                                    <button
                                        key={`${post.type}-${post.id}`}
                                        type="button"
                                        className="content-item content-item--button"
                                        onClick={() => openPost(post, post.type)}
                                        aria-label="View post"
                                    >
                                        {post.type === 'video' ? (
                                            <>
                                                <video
                                                    src={post.stream_url || post.video_url}
                                                    muted
                                                    loop
                                                    className="content-thumbnail"
                                                />
                                                <div className="content-overlay">
                                                    <FiPlay size={24} />
                                                </div>
                                            </>
                                        ) : (
                                            <>
                                                <img
                                                    src={post.images?.[0]?.image_url}
                                                    alt={post.title || 'Photo post'}
                                                    className="content-thumbnail"
                                                />
                                                <div className="content-overlay">
                                                    <FiImage size={24} />
                                                </div>
                                            </>
                                        )}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <div className="no-posts">
                                <p>No posts yet</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Post View Modal */}
                {selectedPost && (
                    <div className="profileModalOverlay" onClick={closePostModal}>
                        <div className="profileModal" onClick={(e) => e.stopPropagation()}>
                            <div className="profileModalHeader">
                                <button
                                    type="button"
                                    className="profileModalClose"
                                    onClick={closePostModal}
                                    aria-label="Close"
                                >
                                    <FiX size={20} />
                                </button>
                            </div>

                            {selectedPost.type === 'video' ? (
                                <video
                                    className="profileModalVideo"
                                    src={selectedPost.stream_url || selectedPost.video_url}
                                    controls
                                    autoPlay
                                    playsInline
                                />
                            ) : (
                                <div className="profileModalPhotoContainer">
                                    <img
                                        className="profileModalPhoto"
                                        src={selectedPost.images?.[currentPhotoIndex]?.image_url}
                                        alt={selectedPost.title || 'Photo'}
                                    />
                                    {selectedPost.images?.length > 1 && (
                                        <>
                                            <div className="photoNavigation">
                                                <button
                                                    className="photoNavBtn"
                                                    onClick={prevPhoto}
                                                    disabled={currentPhotoIndex === 0}
                                                >
                                                    ‹
                                                </button>
                                                <span className="photoCounter">
                                                    {currentPhotoIndex + 1} / {selectedPost.images.length}
                                                </span>
                                                <button
                                                    className="photoNavBtn"
                                                    onClick={nextPhoto}
                                                    disabled={currentPhotoIndex === selectedPost.images.length - 1}
                                                >
                                                    ›
                                                </button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}

                            <div className="videoInfoPanel">
                                <h3 className="videoInfoTitle">{selectedPost.title || "Untitled"}</h3>
                                <p className="postOwner">@{profile.username}</p>
                            </div>
                        </div>
                    </div>
                )}

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
