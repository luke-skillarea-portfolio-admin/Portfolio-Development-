import { useCallback, useState, useEffect, useMemo, useRef } from "react";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiPlay, FiStar, FiX, FiImage, FiFolder, FiLock, FiClock, FiXCircle, FiGlobe, FiAlertOctagon, FiUserX, FiUsers } from "react-icons/fi";
import { MdHandshake } from "react-icons/md";
import { usersAPI, talentFavoritesAPI, profileAccessAPI, adminPostsAPI, viewsAPI } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import "../styles/UserProfile.css";
import BioDisplay from "../components/BioDisplay";
import ShareButton from "../components/ShareButton";
import { MentionText } from "../components/AppLink";
import { postPath, postPreviewImage, profilePath } from "../utils/links";
import FolderTile from "../components/FolderTile";
import FolderBrowserModal from "../components/FolderBrowserModal";
import { isRootFolder } from "../utils/folders";

const SUSPEND_ACCOUNT_REASON_OPTIONS = [
    { value: 'violation', label: 'Terms of Service Violation' },
    { value: 'inappropriate', label: 'Inappropriate Behavior' },
    { value: 'spam', label: 'Spam or Fraudulent Activity' },
    { value: 'harassment', label: 'Harassment or Bullying' },
];

export default function UserProfile({ username, onBack, onNavigate, onMessage, currentUser, initialSubfolder, onProfileClick }) {
    const { user } = useAuth();
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [isFavorited, setIsFavorited] = useState(false);
    const [favoriteLoading, setFavoriteLoading] = useState(false);
    const [selectedPost, setSelectedPost] = useState(null);
    const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);

    // Private profile access state
    const [accessRequestLoading, setAccessRequestLoading] = useState(false);
    const [accessStatus, setAccessStatus] = useState(null); // 'pending', 'denied', null

    // Folder functionality
    const [viewMode, setViewMode] = useState('posts'); // 'posts' or 'folders'
    const [contentData, setContentData] = useState({ public: {}, private: {} });
    // Media Folders popup. null = closed, { folderId } = open at that folder.
    const [folderBrowser, setFolderBrowser] = useState(null);

    // Admin suspend post functionality
    const [showSuspendModal, setShowSuspendModal] = useState(false);
    const [suspendReason, setSuspendReason] = useState('');
    const [isSuspending, setIsSuspending] = useState(false);

    // Admin suspend account functionality
    const [showSuspendAccountModal, setShowSuspendAccountModal] = useState(false);
    const [suspendAccountReason, setSuspendAccountReason] = useState('');
    const [isSuspendingAccount, setIsSuspendingAccount] = useState(false);

    const isAdmin = user?.account_type === 'admin' || user?.is_staff || user?.is_superuser;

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

                // Check if this is a private profile and set access status
                if (data.profile?.is_private && data.profile?.access_status) {
                    setAccessStatus(data.profile.access_status);
                }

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

    // Coming from a folder click in the feed: switch to the Folders view and
    // open that subfolder in the Media Folders popup once folders have loaded
    // (only once, so a later folder reload doesn't reopen it).
    const openedFeedFolderRef = useRef(null);
    useEffect(() => {
        if (!initialSubfolder?.fromFeed || !profile) return;
        setViewMode('folders');
        if (initialSubfolder.type !== 'subfolder' || openedFeedFolderRef.current === initialSubfolder) return;
        if (contentData.public?.subfolders?.some(f => f.id === initialSubfolder.id)) {
            openedFeedFolderRef.current = initialSubfolder;
            setFolderBrowser({ folderId: initialSubfolder.id });
        }
    }, [initialSubfolder, profile, contentData.public?.subfolders]);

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

    const handleRequestAccess = async () => {
        if (!profile?.username || accessRequestLoading) return;

        setAccessRequestLoading(true);
        try {
            await profileAccessAPI.requestAccess(profile.username);
            setAccessStatus('pending');
        } catch (err) {
            console.error('Failed to request access:', err.message);
            alert(err.message || 'Failed to send access request');
        } finally {
            setAccessRequestLoading(false);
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
        if (currentUser && !isOwnProfile) viewsAPI.recordPostView(type, post.id);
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

    const toggleViewMode = () => {
        setViewMode(viewMode === 'posts' ? 'folders' : 'posts');
    };

    // Admin suspend handlers
    const openSuspendModal = () => {
        setShowSuspendModal(true);
        setSuspendReason('');
    };

    const closeSuspendModal = () => {
        setShowSuspendModal(false);
        setSuspendReason('');
    };

    const handleSuspendPost = async () => {
        if (!selectedPost || !suspendReason.trim()) return;
        setIsSuspending(true);
        try {
            const postType = selectedPost.type === 'video' ? 'video' : 'photo';
            await adminPostsAPI.suspendPost(postType, selectedPost.id, suspendReason);
            closeSuspendModal();
            closePostModal();
            alert('Post suspended successfully. User has been notified.');
            // Refresh profile to remove suspended post
            const data = await usersAPI.getUserProfile(username);
            setProfile(data.profile);
        } catch (err) {
            alert(err.message || 'Failed to suspend post');
        } finally {
            setIsSuspending(false);
        }
    };

    // Admin suspend account handlers
    const openSuspendAccountModal = () => {
        setShowSuspendAccountModal(true);
        setSuspendAccountReason('');
    };

    const closeSuspendAccountModal = () => {
        setShowSuspendAccountModal(false);
        setSuspendAccountReason('');
    };

    const handleSuspendAccount = async () => {
        if (!profile?.id || !suspendAccountReason) return;
        setIsSuspendingAccount(true);
        try {
            const reasonLabel = SUSPEND_ACCOUNT_REASON_OPTIONS.find(opt => opt.value === suspendAccountReason)?.label || suspendAccountReason;
            await adminPostsAPI.suspendAccount(profile.id, reasonLabel);
            closeSuspendAccountModal();
            alert(`Account @${profile.username} has been suspended.`);
            // Refresh profile to show suspended status
            const data = await usersAPI.getUserProfile(username);
            setProfile(data.profile);
        } catch (err) {
            alert('Failed to suspend account: ' + (err.message || 'Unknown error'));
        } finally {
            setIsSuspendingAccount(false);
        }
    };

    // Load content from API
    const loadContent = async () => {
        if (!username) return;
        try {
            const data = await usersAPI.getUserContent(username);
            setContentData(data.content || { public: {} });
        } catch (error) {
            console.error('Failed to load content:', error);
        }
    };

    const publicFolders = useMemo(() => contentData.public?.subfolders || [], [contentData]);

    // Files of a folder: the profile's public posts filed under it.
    const loadFolderContent = useCallback((folder) => ({
        videos: (profile?.videos || []).filter(v => v.privacy === 'public' && v.subfolder === folder.id),
        photos: (profile?.photo_posts || []).filter(p => p.privacy === 'public' && p.subfolder === folder.id),
    }), [profile]);

    // Load content when view mode changes to folders
    useEffect(() => {
        if (viewMode === 'folders' && username) {
            loadContent();
        }
    }, [viewMode, username]);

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

    // Private profile view - user doesn't have access
    if (profile.is_private && !profile.has_access) {
        return (
            <div className="appShell">
                <div className="user-profile-page">
                    <div className="profile-top-bar">
                        <button className="back-button" onClick={onBack}>
                            <FiArrowLeft size={20} />
                        </button>
                        <span className="profile-title">@{profile.username}</span>
                        <ShareButton path={profilePath(profile.username)} title={`@${profile.username} on Portf4olio`} image={profile.profile_picture} label="Share profile" />
                    </div>

                    <div className="profile-content">
                        <div className="private-profile-view">
                            <div className="private-profile-icon">
                                <FiLock size={48} />
                            </div>
                            <h2 className="private-profile-title">This Account is Private</h2>
                            <p className="private-profile-message">
                                Request access to see their posts and content.
                            </p>

                            {accessStatus === 'pending' ? (
                                <div className="access-status pending">
                                    <FiClock size={20} />
                                    <span>Access Request Pending</span>
                                </div>
                            ) : accessStatus === 'denied' ? (
                                <div className="access-status denied">
                                    <FiXCircle size={20} />
                                    <span>Access Request Denied</span>
                                    <button
                                        className="request-access-btn retry"
                                        onClick={handleRequestAccess}
                                        disabled={accessRequestLoading}
                                    >
                                        {accessRequestLoading ? 'Sending...' : 'Request Again'}
                                    </button>
                                </div>
                            ) : currentUser ? (
                                <button
                                    className="request-access-btn"
                                    onClick={handleRequestAccess}
                                    disabled={accessRequestLoading}
                                >
                                    {accessRequestLoading ? 'Sending...' : 'Request Access'}
                                </button>
                            ) : (
                                <p className="login-prompt">Log in to request access</p>
                            )}
                        </div>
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
                    <div className="top-bar-actions">
                        <ShareButton path={profilePath(profile.username)} title={`@${profile.username} on Portf4olio`} image={profile.profile_picture} label="Share profile" />
                        {!isOwnProfile && currentUser && (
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
                        )}
                    </div>
                </div>

                {/* Profile Content */}
                <div className="profile-content">
                    {/* Privacy Indicator */}
                    <div className="privacy-container">
                        {profile.is_private ? (
                            <FiLock size={20} style={{ color: '#74a0ff' }} title="Private Profile" />
                        ) : (
                            <FiGlobe size={20} style={{ color: '#74a0ff' }} title="Public Profile" />
                        )}
                    </div>
                    {/* Collaboration Logo */}
                    <div className="collab-container">
                        <MdHandshake size={22}/>
                        <div className="num-collabs">
                            {formatNumber(profile.collaboration_count || 0)}
                        </div>
                    </div>
                    {/* Avatar & Info */}
                    <div className="profile-header">
                        <div className="profile-avatar">
                            {profile.profile_picture ? (
                                <img src={profile.profile_picture} alt={profile.username} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                            ) : (
                                profile.username?.charAt(0).toUpperCase()
                            )}
                        </div>
                        <h1 className="profile-display-name">{profile.username}</h1>
                        {profile.genre && <span className="profile-genre">{profile.genre}</span>}
                        {/* Agency backlink for agency_talent profiles. */}
                        {profile.account_type === 'agency_talent' && profile.agency && (
                            <button
                                type="button"
                                className="profile-agency-link"
                                onClick={() => onProfileClick && onProfileClick(profile.agency.username)}
                                aria-label={`Managed by @${profile.agency.username}`}
                                title={`Managed by @${profile.agency.username}`}
                            >
                                <MdHandshake size={14} />
                                <span>Managed by @{profile.agency.username}</span>
                            </button>
                        )}
                        {profile.bio && (
                          <div style={{ maxWidth: '360px', margin: '0 auto', padding: '0 12px' }}>
                            <BioDisplay html={profile.bio} className="profile-bio" />
                          </div>
                        )}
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
                                    onMessage(profile.id, profile.username);
                                }
                            }}
                        >
                            Message
                        </button>
                        {isAdmin && !isOwnProfile && (
                            <button
                                className="suspend-account-btn"
                                onClick={openSuspendAccountModal}
                                style={{
                                    padding: '10px 20px',
                                    background: profile.is_suspended ? '#666' : '#dc2626',
                                    border: 'none',
                                    borderRadius: '8px',
                                    color: 'white',
                                    fontSize: '14px',
                                    fontWeight: '600',
                                    cursor: profile.is_suspended ? 'not-allowed' : 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px'
                                }}
                                disabled={profile.is_suspended}
                            >
                                <FiUserX size={16} />
                                {profile.is_suspended ? 'Account Suspended' : 'Suspend Account'}
                            </button>
                        )}
                    </div>

                    {/* Agency roster — "Profile of Profiles". Shown between the header
                        and the posts grid when this profile belongs to an agency. */}
                    {profile.account_type === 'agency' && Array.isArray(profile.agency_talents) && (
                        <div className="agency-roster">
                            <div className="agency-roster__header">
                                <FiUsers size={16} />
                                <h2 className="agency-roster__title">Talents</h2>
                                <span className="agency-roster__count">{profile.agency_talents.length}</span>
                            </div>
                            {profile.agency_talents.length === 0 ? (
                                <p className="agency-roster__empty">This agency hasn't added any public talents yet.</p>
                            ) : (
                                <div className="agency-roster__grid">
                                    {profile.agency_talents.map((t) => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            className="agency-roster__card"
                                            onClick={() => onProfileClick && onProfileClick(t.username)}
                                            aria-label={`Open ${t.username}'s profile`}
                                        >
                                            <div className="agency-roster__avatar">
                                                {t.profile_picture ? (
                                                    <img src={t.profile_picture} alt={t.username} />
                                                ) : (
                                                    <span>{t.username?.charAt(0).toUpperCase()}</span>
                                                )}
                                            </div>
                                            <div className="agency-roster__name">@{t.username}</div>
                                            {t.genre && <div className="agency-roster__genre">{t.genre}</div>}
                                            <div className="agency-roster__meta">{t.post_count} post{t.post_count === 1 ? '' : 's'}</div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Content Grid */}
                    <div className="content-section">
                        {/* Segmented view toggle: Posts (grid) | Folders - mirrors MainProfile
                            so viewing someone else's profile feels like your own. */}
                        <div className="content-tabs" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginTop: '20px' }}>
                            <div
                                role="tablist"
                                aria-label="Profile content view"
                                style={{
                                    display: 'inline-flex',
                                    background: 'rgba(255, 255, 255, 0.04)',
                                    border: '1px solid rgba(255, 255, 255, 0.08)',
                                    borderRadius: '10px',
                                    padding: '3px',
                                    gap: '2px',
                                }}
                            >
                                {[
                                    { key: 'posts', label: 'Posts', Icon: FiGrid },
                                    { key: 'folders', label: 'Folders', Icon: FiFolder },
                                ].map(({ key, label, Icon }) => {
                                    const isActive = viewMode === key;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            role="tab"
                                            aria-selected={isActive}
                                            onClick={() => (viewMode === key ? null : toggleViewMode())}
                                            style={{
                                                width: 'auto',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                padding: '7px 14px',
                                                borderRadius: '8px',
                                                border: 'none',
                                                fontSize: '13px',
                                                fontWeight: 600,
                                                cursor: isActive ? 'default' : 'pointer',
                                                fontFamily: 'inherit',
                                                background: isActive ? 'rgba(74, 158, 255, 0.22)' : 'transparent',
                                                color: isActive ? '#74a0ff' : '#9aa3ad',
                                                transition: 'background 0.15s, color 0.15s',
                                            }}
                                        >
                                            <Icon size={15} />
                                            <span>{label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {viewMode === 'posts' ? (
                            // Posts view
                            allPosts.length > 0 ? (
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
                                                        playsInline
                                                        preload="metadata"
                                                        className="content-thumbnail"
                                                    />
                                                    <div className="content-overlay" aria-label="Video">
                                                        <FiPlay size={14} />
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    {post.images?.[0]?.media_type === 'video' ? (
                                                        <video
                                                            src={post.images[0].image_url}
                                                            className="content-thumbnail"
                                                            muted
                                                            playsInline
                                                            preload="metadata"
                                                        />
                                                    ) : (
                                                        <img
                                                            src={post.images?.[0]?.image_url}
                                                            alt={post.title || 'Photo post'}
                                                            className="content-thumbnail"
                                                            loading="lazy"
                                                        />
                                                    )}
                                                    {(post.images?.length || 0) > 1 ? (
                                                        <div className="content-overlay" aria-label={`${post.images.length} items`}>
                                                            {post.images.length}
                                                        </div>
                                                    ) : (
                                                        <div className="content-overlay" aria-label="Photo">
                                                            <FiImage size={14} />
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="no-posts">
                                    <p>No posts yet</p>
                                </div>
                            )
                        ) : (
                            // Folders view: root folder tiles; each opens the Media Folders popup.
                            <div className="folders-view">
                                {publicFolders.length === 0 ? (
                                    <div className="no-posts">
                                        <p>No public folders yet</p>
                                    </div>
                                ) : (
                                    <div className="folder-grid">
                                        {publicFolders.filter(isRootFolder).map((folder) => (
                                            <FolderTile
                                                key={folder.id}
                                                folder={folder}
                                                onOpen={() => setFolderBrowser({ folderId: folder.id })}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {folderBrowser && (
                    <FolderBrowserModal
                        onClose={() => setFolderBrowser(null)}
                        ownerName={profile.username}
                        folders={publicFolders}
                        initialFolderId={folderBrowser.folderId}
                        loadFolderContent={loadFolderContent}
                        onOpenPost={(kind, post) => openPost(post, kind)}
                        onFolderOpen={currentUser && !isOwnProfile ? viewsAPI.recordFolderView : undefined}
                    />
                )}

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
                                <ShareButton
                                    path={postPath(selectedPost.type, selectedPost.id)}
                                    title={`Post by @${profile.username} on Portf4olio`}
                                    image={postPreviewImage(selectedPost)}
                                    label="Share post"
                                    className="profileModalClose"
                                />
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
                                        alt={selectedPost.description || 'Photo'}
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
                                <p className="postOwner">@{profile.username}</p>
                                {selectedPost.description && (
                                    <p className="postCaption"><MentionText text={selectedPost.description} /></p>
                                )}
                                {isAdmin && (
                                    <button
                                        className="admin-suspend-btn"
                                        onClick={openSuspendModal}
                                        style={{
                                            marginTop: '12px',
                                            padding: '8px 16px',
                                            background: '#dc2626',
                                            border: 'none',
                                            borderRadius: '6px',
                                            color: 'white',
                                            fontSize: '14px',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px'
                                        }}
                                    >
                                        <FiAlertOctagon size={16} />
                                        Suspend Post
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Admin Suspend Post Modal */}
                {showSuspendModal && selectedPost && (
                    <div className="profileModalOverlay" onClick={closeSuspendModal}>
                        <div className="profileModal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px' }}>
                            <div className="profileModalHeader">
                                <h3 style={{ margin: 0, color: 'white' }}>Suspend Post</h3>
                                <button
                                    type="button"
                                    className="profileModalClose"
                                    onClick={closeSuspendModal}
                                    aria-label="Close"
                                >
                                    <FiX size={20} />
                                </button>
                            </div>
                            <div style={{ padding: '16px' }}>
                                <p style={{ color: 'rgba(255,255,255,0.7)', marginBottom: '12px' }}>
                                    This will suspend the post and notify the user.
                                </p>
                                <textarea
                                    value={suspendReason}
                                    onChange={(e) => setSuspendReason(e.target.value)}
                                    placeholder="Enter suspension reason..."
                                    rows={4}
                                    style={{
                                        width: '100%',
                                        padding: '12px',
                                        background: '#2a2a2a',
                                        border: '1px solid #444',
                                        borderRadius: '8px',
                                        color: 'white',
                                        fontSize: '14px',
                                        resize: 'none',
                                        boxSizing: 'border-box'
                                    }}
                                />
                                <div style={{ display: 'flex', gap: '12px', marginTop: '16px' }}>
                                    <button
                                        onClick={closeSuspendModal}
                                        style={{
                                            flex: 1,
                                            padding: '10px',
                                            background: '#444',
                                            border: 'none',
                                            borderRadius: '6px',
                                            color: 'white',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleSuspendPost}
                                        disabled={!suspendReason.trim() || isSuspending}
                                        style={{
                                            flex: 1,
                                            padding: '10px',
                                            background: isSuspending ? '#666' : '#dc2626',
                                            border: 'none',
                                            borderRadius: '6px',
                                            color: 'white',
                                            cursor: isSuspending ? 'wait' : 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '6px'
                                        }}
                                    >
                                        <FiAlertOctagon size={16} />
                                        {isSuspending ? 'Suspending...' : 'Suspend'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Admin Suspend Account Modal */}
                {showSuspendAccountModal && (
                    <div className="profileModalOverlay" onClick={closeSuspendAccountModal}>
                        <div className="profileModal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px' }}>
                            <div className="profileModalHeader">
                                <h3 style={{ margin: 0, color: 'white' }}>Suspend Account</h3>
                                <button
                                    type="button"
                                    className="profileModalClose"
                                    onClick={closeSuspendAccountModal}
                                    aria-label="Close"
                                >
                                    <FiX size={20} />
                                </button>
                            </div>
                            <div style={{ padding: '16px' }}>
                                <p style={{ color: 'rgba(255,255,255,0.7)', marginBottom: '12px' }}>
                                    Suspending account: <strong style={{ color: 'white' }}>@{profile.username}</strong>
                                </p>
                                <p style={{ color: 'rgba(255,255,255,0.6)', marginBottom: '16px', fontSize: '13px' }}>
                                    This will prevent the user from logging in and hide all their content.
                                </p>
                                <label style={{ display: 'block', marginBottom: '8px', color: 'rgba(255,255,255,0.8)', fontSize: '14px' }}>
                                    Suspension Reason
                                </label>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    {SUSPEND_ACCOUNT_REASON_OPTIONS.map((option) => (
                                        <label
                                            key={option.value}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '10px',
                                                padding: '10px 12px',
                                                background: suspendAccountReason === option.value ? 'rgba(220, 38, 38, 0.2)' : 'rgba(255,255,255,0.05)',
                                                border: suspendAccountReason === option.value ? '1px solid #dc2626' : '1px solid rgba(255,255,255,0.1)',
                                                borderRadius: '8px',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s ease'
                                            }}
                                        >
                                            <input
                                                type="radio"
                                                name="suspendAccountReason"
                                                value={option.value}
                                                checked={suspendAccountReason === option.value}
                                                onChange={(e) => setSuspendAccountReason(e.target.value)}
                                                style={{ accentColor: '#dc2626' }}
                                            />
                                            <span style={{ color: 'white', fontSize: '14px' }}>{option.label}</span>
                                        </label>
                                    ))}
                                </div>
                                <div style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
                                    <button
                                        onClick={closeSuspendAccountModal}
                                        style={{
                                            flex: 1,
                                            padding: '12px',
                                            background: '#444',
                                            border: 'none',
                                            borderRadius: '8px',
                                            color: 'white',
                                            cursor: 'pointer',
                                            fontSize: '14px',
                                            fontWeight: '500'
                                        }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleSuspendAccount}
                                        disabled={!suspendAccountReason || isSuspendingAccount}
                                        style={{
                                            flex: 1,
                                            padding: '12px',
                                            background: (!suspendAccountReason || isSuspendingAccount) ? '#666' : '#dc2626',
                                            border: 'none',
                                            borderRadius: '8px',
                                            color: 'white',
                                            cursor: (!suspendAccountReason || isSuspendingAccount) ? 'not-allowed' : 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '6px',
                                            fontSize: '14px',
                                            fontWeight: '600'
                                        }}
                                    >
                                        <FiUserX size={16} />
                                        {isSuspendingAccount ? 'Suspending...' : 'Suspend Account'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
