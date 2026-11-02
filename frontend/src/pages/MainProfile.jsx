import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiMenu, FiX, FiSettings, FiSliders, FiEye, FiCreditCard, FiUsers, FiGift, FiHelpCircle, FiStar, FiEdit, FiGlobe, FiLock, FiCheck, FiLoader, FiFolder, FiPlus, FiChevronRight, FiCamera, FiEyeOff, FiShield } from "react-icons/fi";
import { videosAPI, foldersAPI, contentAPI, agencyAPI, authAPI, privacyAPI, photosAPI } from "../services/api";
import ConfirmDialog from "../components/ConfirmDialog";
import { MdHandshake } from "react-icons/md";
import FolderOptionsModal from "../components/FolderOptionsModal";
import SubfolderCreateModal from "../components/SubfolderCreateModal";
import FolderTile from "../components/FolderTile";
import ViewCount from "../components/ViewCount";
import ApprovalBadge from "../components/ApprovalBadge";
import PendingApprovals from "../components/PendingApprovals";
import FolderBrowserModal from "../components/FolderBrowserModal";
import { findFolder, isRootFolder } from "../utils/folders";
import { canCreateFolders, canPost, hasViewAnalytics } from "../utils/permissions";
import "../styles/UserProfile.css";
import "../styles/Sidebar.css";
import BioDisplay from "../components/BioDisplay";
import ShareButton from "../components/ShareButton";
import { MentionText } from "../components/AppLink";
import { postPath, postPreviewImage, profilePath } from "../utils/links";

export default function MainProfile({ onMenuNavigate, onBack, onNavigate, onNavigateToSettings, onNavigateToBio, onProfileClick, onAgencyTalentClick, initialSubfolder }) {
    //main profile shows the logged in user's profile
    const { user, checkAuth, impersonationOriginalRole, switchRole } = useAuth();

    const [myVideos, setMyVideos] = useState([]);
    const [myPhotos, setMyPhotos] = useState([]);
    const [videosLoading, setVideosLoading] = useState(true);
    const [videosError, setVideosError] = useState("");
    // Bumped after posting from a folder so the Posts grid reloads.
    const [postsReloadKey, setPostsReloadKey] = useState(0);
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [selectedPhotoPost, setSelectedPhotoPost] = useState(null);
    const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
    const [uploadingProfilePic, setUploadingProfilePic] = useState(false);
    const fileInputRef = useRef(null);

    // Remove post-level privacy editing - now folder-level only
    // Legacy folder edit states removed (unused)

    // New folder structure state
    const [viewMode, setViewMode] = useState('posts'); // 'posts' or 'folders'
    const [contentData, setContentData] = useState({ public: {}, private: {}, hidden: {} });
    // Media Folders popup. null = closed, { folderId } = open at that folder
    // (folderId null = "All folders").
    const [folderBrowser, setFolderBrowser] = useState(null);
    const [showCreateFolder, setShowCreateFolder] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [newFolderParent, setNewFolderParent] = useState('root');
    // Drives the SubfolderCreateModal. null closes it. { parent: null } opens
    // it in "new root folder" mode. { parent: { id, name } } opens it in
    // "new subfolder inside parent" mode.
    const [folderCreateModal, setFolderCreateModal] = useState(null);
    const [newFolderPrivacy, setNewFolderPrivacy] = useState('public');
    const [creatingFolder, setCreatingFolder] = useState(false);
    const [folderCreateError, setFolderCreateError] = useState('');

    // Folder options modal state
    const [folderOptionsModal, setFolderOptionsModal] = useState(null);

    // Agency talents state (for agency accounts)
    const [agencyTalents, setAgencyTalents] = useState([]);
    const [agencyTalentsLoading, setAgencyTalentsLoading] = useState(false);

    // View analytics — only fetched for paid roles. Other accounts get
    // `eligible: false` and skip render. Profile views sit in the stats row;
    // post and folder views are shown on each post and folder.
    const [profileViewsStats, setProfileViewsStats] = useState(null);
    const [expandedViewMetric, setExpandedViewMetric] = useState(null); // 'profile'
    const isAnalyticsEligible = hasViewAnalytics(user);
    const viewMetrics = !isAnalyticsEligible || !profileViewsStats?.current_month ? [] : [
        { key: 'profile', label: 'Profile views', ...profileViewsStats },
    ];
    const expandedMetric = viewMetrics.find((metric) => metric.key === expandedViewMetric);
    // null (no analytics) hides the view count.
    const postViews = (kind, post) => (profileViewsStats ? profileViewsStats.post_view_counts?.[kind]?.[post.id] || 0 : null);
    const folderViews = (folder) => (profileViewsStats ? profileViewsStats.folder_view_counts?.[folder.id] || 0 : null);

    useEffect(() => {
        if (!isAnalyticsEligible) {
            setProfileViewsStats(null);
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const data = await authAPI.getProfileViews();
                if (!cancelled && data?.eligible) setProfileViewsStats(data);
            } catch { /* analytics failure is non-blocking */ }
        })();
        return () => { cancelled = true; };
    }, [isAnalyticsEligible]);

    // Sidebar state
    const [sidebarOpen, setSidebarOpen] = useState(false);

    // Profile visibility modal state
    const [showVisibilityModal, setShowVisibilityModal] = useState(false);
    const [savingVisibility, setSavingVisibility] = useState(false);

    // Only allow talent, agency_talent, and agency to change visibility
    const allowedVisibilityTypes = ['talent', 'agency_talent', 'agency'];
    const canChangeVisibility = user && allowedVisibilityTypes.includes(user.account_type);
    // Agency Talents can only use Public and Hidden (not Private)
    const isAgencyTalent = user?.account_type === 'agency_talent';

    const visibilityOptions = [
        {
            value: 'public',
            label: 'Public Profile',
            description: 'Visible to everyone. Your profile appears in search results.',
            icon: FiGlobe
        },
        ...(isAgencyTalent ? [] : [{
            value: 'private',
            label: 'Private Profile',
            description: 'Users must request access to view your profile and content.',
            icon: FiLock
        }]),
        {
            value: 'hidden',
            label: 'Hidden Profile',
            description: 'Not discoverable in search, but accessible via direct link.',
            icon: FiEyeOff
        }
    ];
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

    // "2026-09" → "Sep". Used by the profile-views trend breakdown.
    const formatShortMonth = (yyyyMm) => {
        const [y, m] = yyyyMm.split('-').map(Number);
        return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' });
    };

    const openFolderOptions = (folder) => setFolderOptionsModal({ folder, isSubfolder: true });

    const handleUpdateFolderPrivacy = async (folderId, privacy, isSubfolder) => {
        if (isSubfolder) {
            await foldersAPI.updateSubfolderPrivacy(folderId, privacy);
        } else {
            await foldersAPI.updateFolderPrivacy(folderId, privacy);
        }
        // Reload content to reflect changes
        await loadContent();
    };

    // Rename a folder. Backend enforces per-user name uniqueness — surface any
    // 400/409 error message to the modal.
    const handleRenameFolder = async (folderId, newName, isSubfolder) => {
        if (!isSubfolder) {
            // Root folders aren't supported by this rename flow yet.
            throw new Error('Only subfolders can be renamed.');
        }
        await contentAPI.updateSubfolder(folderId, { name: newName });
        await loadContent();
    };

    const handleDeleteFolder = async (folderId, isSubfolder) => {
        // Delete via the existing API
        if (isSubfolder) {
            await contentAPI.deleteSubfolder(folderId);
        } else {
            await foldersAPI.deleteFolder(folderId);
        }
        // Reload content to reflect changes. If the folder browser had this
        // folder open, it falls back to "All folders" on its own.
        await loadContent();
    };

    // Post delete (video or photo) — invoked from the trash icon on each thumbnail.
    const [pendingDeletePost, setPendingDeletePost] = useState(null); // { kind: 'video'|'photo', id, preview }
    const [deletingPost, setDeletingPost] = useState(false);

    const requestDeletePost = (kind, id, preview) => {
        setPendingDeletePost({ kind, id, preview });
    };

    const performDeletePost = async () => {
        if (!pendingDeletePost) return;
        setDeletingPost(true);
        try {
            if (pendingDeletePost.kind === 'video') {
                await videosAPI.deleteVideo(pendingDeletePost.id);
            } else {
                await photosAPI.deletePost(pendingDeletePost.id);
            }
            setPendingDeletePost(null);
            // Refresh folder counts; the open folder browser re-fetches its files.
            await loadContent();
        } catch (err) {
            console.error('Delete post failed:', err);
            alert(err?.message || 'Failed to delete post');
        } finally {
            setDeletingPost(false);
        }
    };

    // Top-level "Create New Folder" form. Only ever creates root folders now —
    // the parent-selection dropdown was removed to unblock the confusing
    // subfolder flow. Subfolders are created via SubfolderCreateModal opened
    // from a folder's "+ Add subfolder" button.
    const handleCreateFolder = async () => {
        if (!newFolderName.trim()) {
            setFolderCreateError('Please enter a folder name');
            return;
        }

        setCreatingFolder(true);
        setFolderCreateError('');

        try {
            await contentAPI.createSubfolder(newFolderName.trim(), newFolderPrivacy);
            await loadContent();

            // Reset form
            setNewFolderName('');
            setNewFolderPrivacy('public');
            setNewFolderParent('root');
            setShowCreateFolder(false);
        } catch (error) {
            setFolderCreateError(error.message || 'Failed to create folder');
        } finally {
            setCreatingFolder(false);
        }
    };

    // Popup-driven folder create — handles both root folders (no parent) and
    // subfolders (parent given). Mirrors the legacy naming convention
    // ("Parent > Child") so listings and privacy inheritance stay unchanged.
    const createFolderFromModal = async ({ name, privacy }) => {
        const parent = folderCreateModal?.parent;
        const fullName = parent?.name
            ? `${parent.name.split(' > ')[0]} > ${name}`
            : name;
        await contentAPI.createSubfolder(fullName, privacy);
        await loadContent();
    };

    const cancelCreateFolder = () => {
        setShowCreateFolder(false);
        setNewFolderName('');
        setNewFolderPrivacy('public');
        setNewFolderParent('root');
        setFolderCreateError('');
    };

    const handleProfilePictureClick = () => {
        fileInputRef.current?.click();
    };

    const handleProfilePictureChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            alert('Please select an image file');
            return;
        }

        if (file.size > 10485760) {
            alert('Image must be less than 10MB');
            return;
        }

        setUploadingProfilePic(true);
        try {
            await authAPI.uploadProfilePicture(file);
            await checkAuth();
        } catch (error) {
            alert(error.message || 'Failed to upload profile picture');
        } finally {
            setUploadingProfilePic(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const toggleViewMode = () => {
        setViewMode(viewMode === 'posts' ? 'folders' : 'posts');
    };

    const handleVisibilityChange = async (newSetting) => {
        if (newSetting === user.privacy_setting || savingVisibility) return;

        setSavingVisibility(true);
        try {
            await privacyAPI.updatePrivacySettings(newSetting);
            await checkAuth(); // Refresh user data to get updated privacy_setting
            setShowVisibilityModal(false);
        } catch (err) {
            alert('Failed to update profile visibility: ' + (err.message || 'Unknown error'));
        } finally {
            setSavingVisibility(false);
        }
    };

    // Load content from API
    const loadContent = async () => {
        try {
            const data = await contentAPI.getMyContent();
            setContentData(data || { public: {}, private: {}, hidden: {} });
        } catch (error) {
            console.error('Failed to load content:', error);
        }
    };

    // Every folder the owner has, across privacy levels.
    const allFolders = useMemo(() => [
        ...(contentData.public?.subfolders || []),
        ...(contentData.private?.subfolders || []),
        ...(contentData.hidden?.subfolders || []),
    ], [contentData]);
    const rootFolders = allFolders.filter(isRootFolder);

    // Coming from a folder click in the feed: open that folder in the Media
    // Folders popup once folders have loaded (only once per click).
    const openedFeedFolderRef = useRef(null);
    useEffect(() => {
        if (!initialSubfolder?.fromFeed || openedFeedFolderRef.current === initialSubfolder) return;
        const folder = findFolder(allFolders, initialSubfolder);
        if (folder) {
            openedFeedFolderRef.current = initialSubfolder;
            setViewMode('folders');
            setFolderBrowser({ folderId: folder.id });
        }
    }, [initialSubfolder, allFolders]);

    const loadFolderContent = useCallback(async (folder) => {
        const data = await contentAPI.getSubfolderDetail(folder.id);
        return { videos: data.videos || [], photos: data.photo_posts || [] };
    }, []);

    const openFolderPost = (kind, post) => {
        if (kind === 'video') {
            setSelectedVideo(post);
        } else {
            setSelectedPhotoIndex(0);
            setSelectedPhotoPost(post);
        }
    };

    const deleteFolderPost = (kind, post) => {
        const preview = kind === 'video'
            ? (post.stream_url || post.video_url)
            : post.images?.[0]?.image_url;
        requestDeletePost(kind, post.id, preview);
    };

    const closeVideoModal = () => {
        setSelectedVideo(null);
    };

    useEffect(() => {
        const loadMyContent = async () => {
            setVideosLoading(true);
            setVideosError("");
            try {
                // Load videos and photos for posts view
                const vids = await videosAPI.getMyVideos();
                setMyVideos(vids?.videos || []);
                // Own photo posts, including ones still awaiting agency approval
                const photos = await photosAPI.getMyPhotoPosts();
                setMyPhotos(photos?.photo_posts || []);

                // Load folders for editing (legacy - no longer needed)
                // const folderData = await foldersAPI.getFolders();
                // setFolders(folderData || []);

                // Load content organized by public/private
                await loadContent();

                // If user is an agency, load their agency talents
                if (user?.account_type === 'agency') {
                    setAgencyTalentsLoading(true);
                    try {
                        const talentsData = await agencyAPI.getAgencyTalents();
                        setAgencyTalents(talentsData.agency_talents || []);
                    } catch (err) {
                        console.error('Failed to load agency talents:', err);
                    } finally {
                        setAgencyTalentsLoading(false);
                    }
                }
            } catch (e) {
                setVideosError(e?.message || "Failed to load posts");
            } finally {
                setVideosLoading(false);
            }
        };

        if (user?.id) {
            loadMyContent();
        }
    }, [user?.id, user?.username, user?.account_type, postsReloadKey]);

    return (
        <div className="appShell">
            <div className="user-profile-page">
                {/* Top Bar */}
                <div className="profile-top-bar">
                    <button className="back-button" onClick={onBack}>
                        <FiArrowLeft size={20} />
                    </button>
                    <span className="profile-title">@{user.username}</span>
                    <div className="top-bar-actions">
                        <ShareButton path={profilePath(user.username)} title={`@${user.username} on Portf4olio`} image={user.profile_picture} label="Share profile" />
                        <button
                            className="menuButton"
                            onClick={() => setSidebarOpen(true)}
                            title="Menu"
                        >
                            <FiMenu size={20} />
                        </button>
                    </div>
                </div>

                {/* Profile Content */}
                <div className="profile-content">
                    {/* Privacy Indicator - Only shown for talent/agency accounts */}
                    {canChangeVisibility && (
                        <button
                            className="privacy-container"
                            onClick={() => setShowVisibilityModal(true)}
                            title="Change Profile Visibility"
                        >
                            {user.privacy_setting === 'private' ? (
                                <FiLock size={20} style={{ color: '#74a0ff' }} />
                            ) : user.privacy_setting === 'hidden' ? (
                                <FiEyeOff size={20} style={{ color: '#74a0ff' }} />
                            ) : (
                                <FiGlobe size={20} style={{ color: '#74a0ff' }} />
                            )}
                        </button>
                    )}
                    {/* Collaboration Logo */}
                    <div className="collab-container">
                        <MdHandshake size={22}/>
                        <div className="num-collabs">
                            {formatNumber(user.collaboration_count || 0)}
                        </div>
                    </div>
                    {/* Avatar & Info */}
                    <div className="profile-header">
                        <div style={{ position: 'relative', display: 'inline-block', marginBottom: '12px' }}>
                            <div className="profile-avatar" onClick={handleProfilePictureClick} style={{ cursor: 'pointer', marginBottom: 0 }}>
                                {user.profile_picture ? (
                                    <img src={user.profile_picture} alt={user.username} />
                                ) : (
                                    user.username.charAt(0).toUpperCase()
                                )}
                            </div>
                            <div onClick={handleProfilePictureClick} style={{
                                position: 'absolute',
                                bottom: 0,
                                right: 0,
                                background: 'rgba(74, 158, 255, 0.9)',
                                borderRadius: '50%',
                                width: '32px',
                                height: '32px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                border: '2px solid #0a0a0a',
                                cursor: 'pointer'
                            }}>
                                {uploadingProfilePic ? (
                                    <FiLoader size={16} className="spin" />
                                ) : (
                                    <FiCamera size={16} />
                                )}
                            </div>
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleProfilePictureChange}
                            style={{ display: 'none' }}
                        />
                        <h1
                            className="profile-display-name"
                            onClick={() => onProfileClick && onProfileClick(user)}
                            style={{ cursor: onProfileClick ? 'pointer' : undefined }}
                        >
                            {user.username}
                        </h1>
                        {user.genre ? <span className="profile-genre">{user.genre}</span> : null}
                        {/* Click-to-edit bio. When empty we show a subtle "Add bio" affordance
                            so users don't have to hunt for it in Settings. */}
                        {user.bio ? (
                            <div
                                style={{
                                    maxWidth: '360px',
                                    margin: '4px auto 0',
                                    padding: '0 12px',
                                    position: 'relative',
                                }}
                            >
                                <BioDisplay html={user.bio} className="profile-bio" />
                                {onNavigateToBio && (
                                    <button
                                        type="button"
                                        onClick={onNavigateToBio}
                                        aria-label="Edit bio"
                                        title="Edit bio"
                                        style={{
                                            marginTop: 6,
                                            padding: '4px 10px',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 4,
                                            background: 'transparent',
                                            border: '1px solid rgba(255,255,255,0.12)',
                                            borderRadius: 999,
                                            color: 'rgba(255,255,255,0.7)',
                                            fontSize: 12,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <FiEdit size={12} /> Edit bio
                                    </button>
                                )}
                            </div>
                        ) : onNavigateToBio ? (
                            <div
                                role="button"
                                tabIndex={0}
                                onClick={onNavigateToBio}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigateToBio(); } }}
                                title="Add bio"
                                aria-label="Add bio"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px',
                                    cursor: 'pointer',
                                    marginTop: '4px',
                                    padding: '6px 12px',
                                    borderRadius: '999px',
                                    border: '1px dashed rgba(255,255,255,0.15)',
                                    transition: 'background 0.15s, border-color 0.15s',
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)'; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'; }}
                            >
                                <FiEdit size={13} style={{ color: 'rgba(255,255,255,0.5)' }} />
                                <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.55)' }}>
                                    Add a bio
                                </span>
                            </div>
                        ) : null}
                    </div>

                    {/* Stats */}
                    <div className="profile-stats">
                        <div className="stat-item">
                            <span className="stat-value">{formatNumber(myVideos.length + myPhotos.length)}</span>
                            <span className="stat-label">Posts</span>
                        </div>
                        {user?.account_type === 'agency' && (
                            <div className="stat-item">
                                <span className="stat-value">{agencyTalents.length}</span>
                                <span className="stat-label">Talents</span>
                            </div>
                        )}
                        {viewMetrics.map((metric) => (
                            <button
                                key={metric.key}
                                type="button"
                                className="stat-item stat-item--button"
                                onClick={() => setExpandedViewMetric(k => (k === metric.key ? null : metric.key))}
                                aria-expanded={expandedViewMetric === metric.key}
                                title="Show your profile views"
                            >
                                <span className="stat-value stat-value--icon">
                                    <FiEye size={18} aria-hidden="true" />
                                    {formatNumber(metric.current_month.views)}
                                </span>
                                <span className="stat-label">{metric.label}</span>
                            </button>
                        ))}
                    </div>

                    {/* 6-month trend of the tapped view metric, current month last. */}
                    {expandedMetric && (
                        <div style={{ margin: '8px 16px 12px', padding: '10px 12px', background: 'rgba(255,255,255,0.04)', borderRadius: 10 }}>
                            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 8 }}>
                                {expandedMetric.label}: {formatNumber(expandedMetric.current_month.views)} this month
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                                {[...expandedMetric.previous_months].reverse().concat(expandedMetric.current_month).map(({ month, views }) => (
                                    <div key={month} style={{ textAlign: 'center', minWidth: 0, flex: 1 }}>
                                        <div style={{ fontSize: 14, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>
                                            {formatNumber(views)}
                                        </div>
                                        <div style={{ fontSize: 11, color: month === expandedMetric.current_month.month ? '#74a0ff' : 'rgba(255,255,255,0.5)' }}>
                                            {formatShortMonth(month)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Talents' posts awaiting this agency's approval */}
                    {user?.account_type === 'agency' && <PendingApprovals />}

                    {/* Agency Talents Section (only for agency accounts) */}
                    {user?.account_type === 'agency' && (
                        <div className="agency-talents-section" style={{ marginTop: '20px', marginBottom: '20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', paddingLeft: '16px' }}>
                                <FiUsers size={18} color="#74a0ff" />
                                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '600', color: 'rgba(255, 255, 255, 0.9)' }}>
                                    My Agency Talents
                                </h3>
                            </div>
                            {agencyTalentsLoading ? (
                                <div style={{ padding: '20px', textAlign: 'center', color: 'rgba(255, 255, 255, 0.5)' }}>
                                    <FiLoader size={20} className="spin" style={{ marginBottom: '8px' }} />
                                    <p style={{ margin: 0 }}>Loading talents...</p>
                                </div>
                            ) : agencyTalents.length === 0 ? (
                                <div style={{
                                    padding: '20px',
                                    textAlign: 'center',
                                    color: 'rgba(255, 255, 255, 0.5)',
                                    background: 'rgba(255, 255, 255, 0.03)',
                                    borderRadius: '12px',
                                    border: '1px solid rgba(255, 255, 255, 0.08)'
                                }}>
                                    <FiUsers size={32} style={{ marginBottom: '8px', opacity: 0.5 }} />
                                    <p style={{ margin: 0 }}>No agency talents yet</p>
                                    <p style={{ margin: '8px 0 0', fontSize: '13px' }}>Invite talents to join your agency</p>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    {agencyTalents.map((talent) => (
                                        <button
                                            key={talent.id}
                                            onClick={() => onAgencyTalentClick && onAgencyTalentClick(talent.id, talent.username)}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '12px',
                                                padding: '12px 14px',
                                                background: 'rgba(255, 255, 255, 0.04)',
                                                border: '1px solid rgba(255, 255, 255, 0.08)',
                                                borderRadius: '12px',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s ease',
                                                width: '100%',
                                                textAlign: 'left'
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
                                                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                                                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
                                            }}
                                        >
                                            <div style={{
                                                width: '44px',
                                                height: '44px',
                                                borderRadius: '50%',
                                                background: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 100%)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontSize: '16px',
                                                fontWeight: '600',
                                                color: 'white',
                                                flexShrink: 0
                                            }}>
                                                {talent.username.charAt(0).toUpperCase()}
                                            </div>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ fontSize: '15px', fontWeight: '500', color: 'white' }}>
                                                    @{talent.username}
                                                </div>
                                                <div style={{ fontSize: '13px', color: 'rgba(255, 255, 255, 0.5)' }}>
                                                    {talent.total_posts} posts • {talent.privacy_setting}
                                                </div>
                                            </div>
                                            <FiChevronRight size={18} color="rgba(255, 255, 255, 0.4)" />
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Content Grid — posts and folders (agencies post too) */}
                        <div className="content-section">
                            <div className="content-tabs" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginTop: '20px' }}>
                                {/* Segmented view toggle: Posts (grid) | Folders */}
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
                            <div className="content-grid">
                                {videosLoading ? (
                                    <div className="profileGridStatus">Loading posts...</div>
                                ) : videosError ? (
                                    <div className="profileGridStatus profileGridStatus--error">{videosError}</div>
                                ) : myVideos.length === 0 && myPhotos.length === 0 ? (
                                    <div className="profileGridStatus">
                                        <div>No posts yet</div>
                                        {canPost(user) && onNavigate && (
                                            <button
                                                type="button"
                                                className="profileEmptyPostBtn"
                                                onClick={() => onNavigate('post')}
                                            >
                                                <FiPlus size={16} />
                                                <span>Post</span>
                                            </button>
                                        )}
                                    </div>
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
                                                <ViewCount views={postViews('video', video)} overlay />
                                                <ApprovalBadge status={video.approval_status} />
                                            </button>
                                        ))}
                                        {myPhotos.map((post) => {
                                            const first = post.images?.[0];
                                            const src = first?.image_url || first?.stream_url || '';
                                            const isVideo = first?.media_type === 'video';
                                            const itemCount = post.images?.length || 0;
                                            return (
                                                <button
                                                    key={`photo-${post.id}`}
                                                    type="button"
                                                    className="content-item content-item--button"
                                                    onClick={() => { setSelectedPhotoIndex(0); setSelectedPhotoPost(post); }}
                                                    aria-label={`Open post with ${itemCount} item${itemCount === 1 ? '' : 's'}`}
                                                    style={{ position: 'relative' }}
                                                >
                                                    {isVideo ? (
                                                        <video
                                                            className="content-thumbnail"
                                                            src={src}
                                                            muted
                                                            playsInline
                                                            preload="metadata"
                                                        />
                                                    ) : (
                                                        <img
                                                            className="content-thumbnail"
                                                            src={src}
                                                            alt="photo post"
                                                        />
                                                    )}
                                                    {itemCount > 1 && (
                                                        <div
                                                            aria-hidden="true"
                                                            style={{
                                                                position: 'absolute',
                                                                top: '8px',
                                                                right: '8px',
                                                                padding: '3px 8px',
                                                                borderRadius: '12px',
                                                                background: 'rgba(0, 0, 0, 0.6)',
                                                                color: '#fff',
                                                                fontSize: '11px',
                                                                fontWeight: 600,
                                                                letterSpacing: '0.02em',
                                                            }}
                                                        >
                                                            {itemCount}
                                                        </div>
                                                    )}
                                                    <ViewCount views={postViews('photo', post)} overlay />
                                                    <ApprovalBadge status={post.approval_status} />
                                                </button>
                                            );
                                        })}
                                    </>
                                )}
                            </div>
                        ) : (
                            <div className="folders-view" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {videosLoading ? (
                                    <div className="profileGridStatus">Loading folders...</div>
                                ) : (
                                    <>
                                        {/* Folder Explorer Tree */}
                                        <div className="folder-explorer" style={{
                                            border: '1px solid rgba(116, 160, 255, 0.2)',
                                            borderRadius: '12px',
                                            backgroundColor: 'rgba(10, 10, 10, 0.6)',
                                            padding: '14px',
                                            backdropFilter: 'blur(10px)'
                                        }}>
                                            <div style={{
                                                fontSize: '13px',
                                                fontWeight: '600',
                                                color: 'rgba(255, 255, 255, 0.6)',
                                                marginBottom: '12px',
                                                paddingLeft: '8px',
                                                letterSpacing: '0.5px',
                                                textTransform: 'uppercase'
                                            }}>
                                                Folders
                                            </div>

                                            {/* Root folders. Clicking one opens the Media Folders popup. */}
                                            {rootFolders.length > 0 && (
                                                <div className="folder-grid">
                                                    {rootFolders.map((folder) => (
                                                        <FolderTile
                                                            key={folder.id}
                                                            folder={folder}
                                                            onOpen={() => setFolderBrowser({ folderId: folder.id })}
                                                            onOptions={openFolderOptions}
                                                            views={folderViews(folder)}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                            
                                            {allFolders.length === 0 && (
                                                <div style={{ 
                                                    fontSize: '13px', 
                                                    color: 'rgba(255, 255, 255, 0.4)', 
                                                    textAlign: 'center', 
                                                    padding: '16px 0',
                                                    fontStyle: 'italic'
                                                }}>
                                                    No folders created yet
                                                </div>
                                            )}

                                            {/* New Folder Button - opens the themed popup for root-folder creation */}
                                            {canCreateFolders(user) && (
                                            <button
                                                className="new-folder-btn"
                                                onClick={() => setFolderCreateModal({ parent: null })}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    gap: '8px',
                                                    width: '100%',
                                                    padding: '10px',
                                                    marginTop: '8px',
                                                    border: '1.5px dashed rgba(116, 160, 255, 0.3)',
                                                    borderRadius: '8px',
                                                    backgroundColor: 'transparent',
                                                    color: 'rgba(116, 160, 255, 0.8)',
                                                    cursor: 'pointer',
                                                    fontSize: '13px',
                                                    fontWeight: '500',
                                                    transition: 'all 0.2s ease'
                                                }}
                                                onMouseEnter={(e) => {
                                                    e.currentTarget.style.borderColor = 'rgba(116, 160, 255, 0.6)';
                                                    e.currentTarget.style.color = 'rgba(116, 160, 255, 1)';
                                                    e.currentTarget.style.backgroundColor = 'rgba(116, 160, 255, 0.08)';
                                                }}
                                                onMouseLeave={(e) => {
                                                    e.currentTarget.style.borderColor = 'rgba(116, 160, 255, 0.3)';
                                                    e.currentTarget.style.color = 'rgba(116, 160, 255, 0.8)';
                                                    e.currentTarget.style.backgroundColor = 'transparent';
                                                }}
                                            >
                                                <FiPlus size={14} />
                                                <span>New Folder</span>
                                            </button>
                                            )}
                                        </div>

                                        {/* Legacy inline create-folder form was removed - creation now
                                            runs through SubfolderCreateModal for both root and sub. */}
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {selectedPhotoPost ? (
                    <div className="profileModalOverlay" onClick={() => setSelectedPhotoPost(null)}>
                        <div className="profileModal" onClick={(e) => e.stopPropagation()}>
                            <div className="profileModalHeader">
                                <button
                                    type="button"
                                    className="profileModalClose"
                                    onClick={() => setSelectedPhotoPost(null)}
                                    aria-label="Close"
                                >
                                    <FiX size={20} />
                                </button>
                                <ShareButton path={postPath('photo', selectedPhotoPost.id)} title={`Post by @${user.username} on Portf4olio`} image={postPreviewImage(selectedPhotoPost)} label="Share post" className="profileModalClose" />
                            </div>
                            {(() => {
                                const items = selectedPhotoPost.images || [];
                                const current = items[selectedPhotoIndex] || items[0];
                                const src = current?.image_url || current?.stream_url || '';
                                const isVideo = current?.media_type === 'video';
                                return (
                                    <div style={{ position: 'relative', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', maxHeight: '70vh' }}>
                                        {isVideo ? (
                                            <video src={src} controls autoPlay playsInline style={{ maxWidth: '100%', maxHeight: '70vh' }} />
                                        ) : (
                                            <img src={src} alt={`item-${selectedPhotoIndex + 1}`} style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }} />
                                        )}
                                        {items.length > 1 && selectedPhotoIndex > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setSelectedPhotoIndex(i => Math.max(0, i - 1))}
                                                aria-label="Previous"
                                                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(0,0,0,0.55)', color: '#fff', border: 'none', fontSize: '22px', cursor: 'pointer' }}
                                            >‹</button>
                                        )}
                                        {items.length > 1 && selectedPhotoIndex < items.length - 1 && (
                                            <button
                                                type="button"
                                                onClick={() => setSelectedPhotoIndex(i => Math.min(items.length - 1, i + 1))}
                                                aria-label="Next"
                                                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(0,0,0,0.55)', color: '#fff', border: 'none', fontSize: '22px', cursor: 'pointer' }}
                                            >›</button>
                                        )}
                                        {items.length > 1 && (
                                            <div style={{ position: 'absolute', bottom: '12px', left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: '6px' }}>
                                                {items.map((_, i) => (
                                                    <span
                                                        key={i}
                                                        onClick={() => setSelectedPhotoIndex(i)}
                                                        style={{ width: '8px', height: '8px', borderRadius: '50%', background: i === selectedPhotoIndex ? '#fff' : 'rgba(255,255,255,0.4)', cursor: 'pointer' }}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                            {selectedPhotoPost.description && (
                                <div className="videoInfoPanel">
                                    <p className="postCaption" style={{ margin: 0 }}><MentionText text={selectedPhotoPost.description} /></p>
                                </div>
                            )}
                        </div>
                    </div>
                ) : null}

                {selectedVideo ? (
                    <div className="profileModalOverlay" onClick={closeVideoModal}>
                        <div className="profileModal" onClick={(e) => e.stopPropagation()}>
                            <div className="profileModalHeader">
                                <button
                                    type="button"
                                    className="profileModalClose"
                                    onClick={closeVideoModal}
                                    aria-label="Close"
                                >
                                    <FiX size={20} />
                                </button>
                                <ShareButton path={postPath('video', selectedVideo.id)} title={`Post by @${user.username} on Portf4olio`} label="Share post" className="profileModalClose" />
                            </div>

                            <video
                                className="profileModalVideo"
                                src={selectedVideo.stream_url || selectedVideo.video_url}
                                controls
                                autoPlay
                                playsInline
                            />

                            <div className="videoInfoPanel">
                                <h3 className="videoInfoTitle">{selectedVideo.folder_path || "No folder"}</h3>
                            </div>
                        </div>
                    </div>
                ) : null}

                {folderBrowser && (
                    <FolderBrowserModal
                        onClose={() => setFolderBrowser(null)}
                        ownerName={user.username}
                        folders={allFolders}
                        initialFolderId={folderBrowser.folderId}
                        loadFolderContent={loadFolderContent}
                        onOpenPost={openFolderPost}
                        onAddSubfolder={canCreateFolders(user) ? (root) => setFolderCreateModal({ parent: { id: root.id, name: root.name } }) : undefined}
                        onFolderOptions={openFolderOptions}
                        onDeletePost={deleteFolderPost}
                        onPosted={canPost(user) ? () => setPostsReloadKey((k) => k + 1) : undefined}
                        postViews={postViews}
                        folderViews={folderViews}
                    />
                )}

                {/* Folder Options Modal */}
                {folderOptionsModal && (
                    <FolderOptionsModal
                        folder={folderOptionsModal.folder}
                        isSubfolder={folderOptionsModal.isSubfolder}
                        onClose={() => setFolderOptionsModal(null)}
                        onUpdate={handleUpdateFolderPrivacy}
                        onRename={handleRenameFolder}
                        onDelete={handleDeleteFolder}
                    />
                )}

                <SubfolderCreateModal
                    open={!!folderCreateModal}
                    parentFolder={folderCreateModal?.parent || null}
                    onCreate={createFolderFromModal}
                    onClose={() => setFolderCreateModal(null)}
                />

                <ConfirmDialog
                    open={!!pendingDeletePost}
                    title="Delete this post?"
                    message="This can't be undone."
                    confirmLabel="Delete"
                    busy={deletingPost}
                    onConfirm={performDeletePost}
                    onCancel={() => setPendingDeletePost(null)}
                />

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
                            <span>Saved</span>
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
                        {(user?.account_type === 'talent' || user?.account_type === 'agency_talent') && (
                            <button className="sidebarItem" onClick={() => handleMenuItemClick("switchAccount")}>
                                <FiUsers size={18} />
                                <span>Switch Account</span>
                            </button>
                        )}
                        {user?.account_type === 'agency' && (
                            <button className="sidebarItem" onClick={() => handleMenuItemClick("inviteTalent")}>
                                <FiUsers size={18} style={{ color: '#10b981' }} />
                                <span>Invite Talent</span>
                            </button>
                        )}
                        {/* Any regular user (or talent without a linked agency talent) can join */}
                        {['user', 'talent'].includes(user?.account_type) && !user?.can_switch_account && (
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
                        {['admin', 'superadmin'].includes(user?.account_type) && (
                            <button className="sidebarItem" onClick={() => handleMenuItemClick("admin")}>
                                <FiShield size={18} style={{ color: '#c9b8ff' }} />
                                <span>Admin Dashboard</span>
                            </button>
                        )}
                        {/* [TESTING ONLY] Role switcher — visible to admin OR while an admin is impersonating */}
                        {(['admin', 'superadmin'].includes(user?.account_type) || impersonationOriginalRole) && (
                            <div className="sidebarItem" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
                                <span style={{ fontSize: '13px', color: '#c9b8ff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <FiShield size={16} style={{ color: '#c9b8ff' }} />
                                    Switch Role (Testing)
                                </span>
                                <select
                                    value={user?.account_type || ''}
                                    onChange={async (e) => {
                                        const target = e.target.value;
                                        if (!target || target === user?.account_type) return;
                                        const res = await switchRole(target);
                                        if (res.success) {
                                            setSidebarOpen(false);
                                            // Clean the /admin URL so the App guard doesn't bounce non-admin roles to login.
                                            // Uses in-app navigation (no full reload) so switching is instant.
                                            if (window.location.pathname === '/admin') {
                                                window.history.replaceState({}, '', '/');
                                            }
                                            if (onNavigate) onNavigate('feed');
                                        } else {
                                            alert(res.error);
                                        }
                                    }}
                                    style={{
                                        width: '100%',
                                        padding: '7px 10px',
                                        borderRadius: '6px',
                                        border: '1px solid rgba(130,90,220,0.35)',
                                        background: '#2a2438',
                                        color: '#eaeaea',
                                        fontSize: '13px',
                                        cursor: 'pointer',
                                    }}
                                >
                                    {['user', 'talent', 'agency', 'agency_talent', 'admin', ...(impersonationOriginalRole === 'superadmin' ? ['superadmin'] : [])].map((role) => (
                                        <option
                                            key={role}
                                            value={role}
                                            style={{ background: '#2a2438', color: '#eaeaea' }}
                                        >
                                            {role === 'agency_talent' ? 'Agency Talent' : role === 'superadmin' ? 'Super Admin' : role.charAt(0).toUpperCase() + role.slice(1)}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>
                </div>

                {/* Folder Popup - Removed, now using inline display */}

                {/* Profile Visibility Modal */}
                {showVisibilityModal && (
                    <div className="profileModalOverlay" onClick={() => setShowVisibilityModal(false)}>
                        <div className="profileModal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px' }}>
                            <div className="profileModalHeader">
                                <h3 style={{ margin: 0, color: 'white', fontSize: '18px', fontWeight: '600' }}>Profile Visibility</h3>
                                <button
                                    type="button"
                                    className="profileModalClose"
                                    onClick={() => setShowVisibilityModal(false)}
                                    aria-label="Close"
                                >
                                    <FiX size={20} />
                                </button>
                            </div>
                            <div style={{ padding: '16px' }}>
                                <p style={{ color: 'rgba(255,255,255,0.6)', marginBottom: '16px', fontSize: '14px' }}>
                                    Choose who can see your profile and content
                                </p>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {visibilityOptions.map((option) => {
                                        const Icon = option.icon;
                                        const isSelected = user.privacy_setting === option.value;
                                        return (
                                            <button
                                                key={option.value}
                                                onClick={() => handleVisibilityChange(option.value)}
                                                disabled={savingVisibility}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'flex-start',
                                                    gap: '14px',
                                                    padding: '14px 16px',
                                                    background: isSelected ? 'rgba(116, 160, 255, 0.15)' : 'rgba(255,255,255,0.05)',
                                                    border: isSelected ? '1px solid #74a0ff' : '1px solid rgba(255,255,255,0.1)',
                                                    borderRadius: '12px',
                                                    cursor: savingVisibility ? 'wait' : 'pointer',
                                                    transition: 'all 0.2s ease',
                                                    textAlign: 'left',
                                                    width: '100%'
                                                }}
                                            >
                                                <div style={{
                                                    width: '40px',
                                                    height: '40px',
                                                    borderRadius: '10px',
                                                    background: isSelected ? 'rgba(116, 160, 255, 0.2)' : 'rgba(255,255,255,0.08)',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    flexShrink: 0
                                                }}>
                                                    <Icon size={20} style={{ color: isSelected ? '#74a0ff' : 'rgba(255,255,255,0.6)' }} />
                                                </div>
                                                <div style={{ flex: 1 }}>
                                                    <div style={{
                                                        fontSize: '15px',
                                                        fontWeight: '500',
                                                        color: isSelected ? '#74a0ff' : 'white',
                                                        marginBottom: '4px'
                                                    }}>
                                                        {option.label}
                                                    </div>
                                                    <div style={{
                                                        fontSize: '13px',
                                                        color: 'rgba(255,255,255,0.5)',
                                                        lineHeight: '1.4'
                                                    }}>
                                                        {option.description}
                                                    </div>
                                                </div>
                                                {isSelected && (
                                                    <div style={{
                                                        width: '24px',
                                                        height: '24px',
                                                        borderRadius: '50%',
                                                        background: '#74a0ff',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        flexShrink: 0,
                                                        alignSelf: 'center'
                                                    }}>
                                                        <FiCheck size={14} style={{ color: 'white' }} />
                                                    </div>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                                {savingVisibility && (
                                    <div style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '8px',
                                        marginTop: '16px',
                                        color: 'rgba(255,255,255,0.6)',
                                        fontSize: '14px'
                                    }}>
                                        <FiLoader size={16} className="spin" />
                                        <span>Updating...</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}