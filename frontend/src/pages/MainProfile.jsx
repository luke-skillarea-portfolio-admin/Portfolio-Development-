import { useEffect, useState, useRef } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiMenu, FiX, FiSettings, FiSliders, FiEye, FiCreditCard, FiUsers, FiGift, FiHelpCircle, FiStar, FiEdit, FiGlobe, FiLock, FiCheck, FiLoader, FiFolder, FiPlus, FiChevronRight, FiCamera } from "react-icons/fi";
import { videosAPI, postsAPI, foldersAPI, contentAPI, agencyAPI, authAPI } from "../services/api";
import { MdHandshake } from "react-icons/md";
import FolderPopup from "../components/FolderPopup";
import FolderOptionsModal from "../components/FolderOptionsModal";
import "../styles/UserProfile.css";
import "../styles/Sidebar.css";

export default function MainProfile({ onMenuNavigate, onBack, onNavigate, onNavigateToSettings, onProfileClick, onAgencyTalentClick }) {
    //main profile shows the logged in user's profile
    const { user, checkAuth } = useAuth();

    const [myVideos, setMyVideos] = useState([]);
    const [myPhotos, setMyPhotos] = useState([]);
    const [videosLoading, setVideosLoading] = useState(true);
    const [videosError, setVideosError] = useState("");
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [uploadingProfilePic, setUploadingProfilePic] = useState(false);
    const fileInputRef = useRef(null);

    // Remove post-level privacy editing - now folder-level only
    const [editFolderId, setEditFolderId] = useState("");
    const [folders, setFolders] = useState([]);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [saveSuccess, setSaveSuccess] = useState(false);

    // New folder structure state
    const [viewMode, setViewMode] = useState('posts'); // 'posts' or 'folders'
    const [contentData, setContentData] = useState({ public: {}, private: {} });
    const [selectedFolder, setSelectedFolder] = useState(null);
    const [selectedFolderContent, setSelectedFolderContent] = useState({ videos: [], photos: [] });
    const [showCreateFolder, setShowCreateFolder] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [newFolderParent, setNewFolderParent] = useState('root');
    const [newFolderPrivacy, setNewFolderPrivacy] = useState('public');
    const [creatingFolder, setCreatingFolder] = useState(false);
    const [folderCreateError, setFolderCreateError] = useState('');

    // Folder options modal state
    const [folderOptionsModal, setFolderOptionsModal] = useState(null);
    const longPressTimerRef = useRef(null);
    const longPressThreshold = 500; // 500ms for long press

    // Agency talents state (for agency accounts)
    const [agencyTalents, setAgencyTalents] = useState([]);
    const [agencyTalentsLoading, setAgencyTalentsLoading] = useState(false);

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

    // Long-press handlers for folders
    const handleFolderLongPressStart = (folder, isSubfolder) => {
        // Agency talent cannot manage folders
        if (user?.account_type === 'agency_talent') {
            return;
        }
        
        longPressTimerRef.current = setTimeout(() => {
            setFolderOptionsModal({ folder, isSubfolder });
        }, longPressThreshold);
    };

    const handleFolderLongPressEnd = () => {
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
    };

    const handleUpdateFolderPrivacy = async (folderId, privacy, isSubfolder) => {
        if (isSubfolder) {
            await foldersAPI.updateSubfolderPrivacy(folderId, privacy);
        } else {
            await foldersAPI.updateFolderPrivacy(folderId, privacy);
        }
        // Reload content to reflect changes
        await loadContent();
    };

    const handleDeleteFolder = async (folderId, isSubfolder) => {
        // Delete via the existing API
        if (isSubfolder) {
            await contentAPI.deleteSubfolder(folderId);
        } else {
            await foldersAPI.deleteFolder(folderId);
        }
        // Reload content to reflect changes
        await loadContent();
        // Close folder view if it's open
        if (selectedFolder && selectedFolder.id === folderId) {
            setSelectedFolder(null);
        }
    };

    const handleCreateFolder = async () => {
        if (!newFolderName.trim()) {
            setFolderCreateError('Please enter a folder name');
            return;
        }

        setCreatingFolder(true);
        setFolderCreateError('');

        try {
            let folderName = newFolderName.trim();
            
            // If creating a subfolder, prefix with parent name
            if (newFolderParent !== 'root') {
                const allFolders = [...(contentData.public?.subfolders || []), ...(contentData.private?.subfolders || [])];
                const parentFolder = allFolders.find(f => f.id.toString() === newFolderParent);
                if (parentFolder) {
                    folderName = `${parentFolder.name} > ${folderName}`;
                }
            }
            
            await contentAPI.createSubfolder(folderName, newFolderPrivacy);
            
            // Reload content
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

    // Load content from API
    const loadContent = async () => {
        try {
            const data = await contentAPI.getMyContent();
            setContentData(data || { public: {}, private: {} });
        } catch (error) {
            console.error('Failed to load content:', error);
        }
    };

    // Handle folder click
    const handleFolderClick = async (folder, isSubfolder = false) => {
        try {
            if (isSubfolder) {
                // Load subfolder content
                const data = await contentAPI.getSubfolderDetail(folder.id);
                setSelectedFolderContent({
                    videos: data.videos || [],
                    photos: data.photo_posts || []
                });
            } else {
                // Default folder - combine content from both public and private that's not in subfolders
                const publicSection = contentData.public || {};
                const privateSection = contentData.private || {};
                setSelectedFolderContent({
                    videos: [...(publicSection.videos || []), ...(privateSection.videos || [])],
                    photos: [...(publicSection.photo_posts || []), ...(privateSection.photo_posts || [])]
                });
            }
            setSelectedFolder(folder);
        } catch (error) {
            console.error('Failed to load folder content:', error);
        }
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
                // Also fetch unified posts and filter photos by current user
                const posts = await postsAPI.getFeed();
                const photos = (posts?.posts || []).filter(p => p.type === 'photo' && (p.user === user.id || p.user_username === user.username));
                setMyPhotos(photos);

                // Load folders for editing
                const folderData = await foldersAPI.getFolders();
                setFolders(folderData || []);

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
    }, [user?.id, user?.username, user?.account_type]);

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
                    {/* Privacy Indicator */}
                    <div className="privacy-container">
                        {user.privacy_setting === 'private' ? (
                            <FiLock size={20} style={{ color: '#74a0ff' }} title="Private Profile" />
                        ) : (
                            <FiGlobe size={20} style={{ color: '#74a0ff' }} title="Public Profile" />
                        )}
                    </div>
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
                        {user?.account_type === 'agency' && (
                            <div className="stat-item">
                                <span className="stat-value">{agencyTalents.length}</span>
                                <span className="stat-label">Talents</span>
                            </div>
                        )}
                    </div>

                    {/* Agency Talents Section (only for agency accounts) */}
                    {user?.account_type === 'agency' && (
                        <div className="agency-talents-section" style={{ marginTop: '20px', marginBottom: '20px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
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

                    {/* Content Grid */}
                    <div className="content-section">
                        <div className="content-tabs" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginTop: '20px' }}>
                            <div className="content-tab active">
                                <FiGrid size={18} />
                                <span>{viewMode === 'posts' ? 'Posts' : 'Folders'}</span>
                            </div>
                            <button 
                                className="toggle-view-btn" 
                                onClick={toggleViewMode}
                                style={{
                                    background: 'rgba(74, 158, 255, 0.2)',
                                    border: '1px solid rgba(74, 158, 255, 0.4)',
                                    borderRadius: '12px',
                                    padding: '4px',
                                    cursor: 'pointer',
                                    color: '#74a0ff',
                                    transition: 'all 0.2s ease',
                                    width: '50px',
                                    height: '50px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}
                                onMouseEnter={(e) => {
                                    e.target.style.backgroundColor = 'rgba(74, 158, 255, 0.3)';
                                    e.target.style.borderColor = 'rgba(74, 158, 255, 0.6)';
                                }}
                                onMouseLeave={(e) => {
                                    e.target.style.backgroundColor = 'rgba(74, 158, 255, 0.2)';
                                    e.target.style.borderColor = 'rgba(74, 158, 255, 0.4)';
                                }}
                            >
                                <FiFolder size={16} />
                            </button>
                        </div>



                        {viewMode === 'posts' ? (
                            <div className="content-grid">
                                {videosLoading ? (
                                    <div className="profileGridStatus">Loading posts...</div>
                                ) : videosError ? (
                                    <div className="profileGridStatus profileGridStatus--error">{videosError}</div>
                                ) : myVideos.length === 0 && myPhotos.length === 0 ? (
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
                        ) : (
                            <div className="folders-view">
                                {videosLoading ? (
                                    <div className="profileGridStatus">Loading folders...</div>
                                ) : (
                                    <>
                                        {/* Default Folder */}
                                        <div className="folder-main-section" style={{
                                            marginBottom: '20px',
                                            padding: '16px',
                                            border: '1px solid rgba(116, 116, 116, 0.2)',
                                            borderRadius: '8px',
                                            backgroundColor: 'rgba(116, 116, 116, 0.05)'
                                        }}>
                                            <button
                                                className="folder-main-button"
                                                onClick={() => handleFolderClick({ name: 'Default', type: 'public' }, false)}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    width: '100%',
                                                    background: 'none',
                                                    border: 'none',
                                                    color: 'rgba(255, 255, 255, 0.9)',
                                                    cursor: 'pointer',
                                                    padding: '8px 0'
                                                }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    <FiFolder size={18} color="#747474" />
                                                    <span style={{ fontSize: '16px', fontWeight: '600' }}>Default</span>
                                                    <span style={{ fontSize: '14px', color: 'rgba(255, 255, 255, 0.6)' }}>
                                                        ({(contentData.public?.videos?.length || 0) + (contentData.public?.photo_posts?.length || 0)} items)
                                                    </span>
                                                </div>
                                                <FiFolder size={16} />
                                            </button>
                                        </div>

                                        {/* All Folders with their Subfolders */}
                                        <div className="all-folders" style={{ marginBottom: '20px' }}>
                                            {(() => {
                                                const allFolders = [...(contentData.public?.subfolders || []), ...(contentData.private?.subfolders || [])];
                                                const rootFolders = allFolders.filter(folder => !folder.name.includes(' > '));
                                                
                                                return rootFolders.map((folder) => {
                                                    const subfolders = allFolders.filter(subfolder => 
                                                        subfolder.name.startsWith(folder.name + ' > ')
                                                    );
                                                    
                                                    return (
                                                        <div key={`folder-group-${folder.id}`} className="folder-group" style={{ marginBottom: '16px' }}>
                                                            {/* Root Folder */}
                                                            <button
                                                                className="main-folder-button"
                                                                onClick={() => handleFolderClick(folder, true)}
                                                                onMouseDown={() => handleFolderLongPressStart(folder, true)}
                                                                onMouseUp={handleFolderLongPressEnd}
                                                                onTouchStart={() => handleFolderLongPressStart(folder, true)}
                                                                onTouchEnd={handleFolderLongPressEnd}
                                                                style={{
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'space-between',
                                                                    width: '100%',
                                                                    padding: '12px 16px',
                                                                    border: '1px solid rgba(116, 116, 116, 0.2)',
                                                                    borderRadius: '8px',
                                                                    backgroundColor: 'rgba(116, 116, 116, 0.05)',
                                                                    cursor: 'pointer',
                                                                    color: 'rgba(255, 255, 255, 0.9)',
                                                                    transition: 'all 0.2s ease'
                                                                }}
                                                                onMouseEnter={(e) => {
                                                                    e.target.style.backgroundColor = 'rgba(116, 116, 116, 0.1)';
                                                                }}
                                                                onMouseLeave={(e) => {
                                                                    e.target.style.backgroundColor = 'rgba(116, 116, 116, 0.05)';
                                                                    handleFolderLongPressEnd();
                                                                }}
                                                            >
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                                    <FiFolder size={16} color="#747474" />
                                                                    <span style={{ fontSize: '16px', fontWeight: '500' }}>{folder.name}</span>
                                                                    <span style={{ fontSize: '14px', color: 'rgba(255, 255, 255, 0.6)' }}>
                                                                        ({(folder.video_count || 0) + (folder.photo_post_count || 0)} items)
                                                                    </span>
                                                                </div>
                                                                <FiFolder size={14} color="#747474" />
                                                            </button>
                                                            
                                                            {/* Subfolders */}
                                                            {subfolders.map((subfolder) => (
                                                                <button
                                                                    key={`subfolder-${subfolder.id}`}
                                                                    className="subfolder-button"
                                                                    onClick={() => handleFolderClick(subfolder, true)}
                                                                    onMouseDown={() => handleFolderLongPressStart(subfolder, true)}
                                                                    onMouseUp={handleFolderLongPressEnd}
                                                                    onTouchStart={() => handleFolderLongPressStart(subfolder, true)}
                                                                    onTouchEnd={handleFolderLongPressEnd}
                                                                    style={{
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        justifyContent: 'space-between',
                                                                        width: '100%',
                                                                        padding: '8px 16px 8px 32px', // Indent for subfolder
                                                                        marginTop: '4px',
                                                                        border: '1px solid rgba(116, 116, 116, 0.1)',
                                                                        borderRadius: '6px',
                                                                        backgroundColor: 'rgba(116, 116, 116, 0.02)',
                                                                        cursor: 'pointer',
                                                                        color: 'rgba(255, 255, 255, 0.8)',
                                                                        transition: 'all 0.2s ease'
                                                                    }}
                                                                    onMouseEnter={(e) => {
                                                                        e.target.style.backgroundColor = 'rgba(116, 116, 116, 0.08)';
                                                                    }}
                                                                    onMouseLeave={(e) => {
                                                                        e.target.style.backgroundColor = 'rgba(116, 116, 116, 0.02)';
                                                                        handleFolderLongPressEnd();
                                                                    }}
                                                                >
                                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                                        <FiFolder size={14} color="#999" />
                                                                        <span style={{ fontSize: '14px', fontWeight: '400' }}>
                                                                            {subfolder.name.split(' > ').pop()}
                                                                        </span>
                                                                        <span style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.5)' }}>
                                                                            ({(subfolder.video_count || 0) + (subfolder.photo_post_count || 0)} items)
                                                                        </span>
                                                                    </div>
                                                                    <FiFolder size={12} color="#999" />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    );
                                                })
                                            })()}
                                            
                                            {/* New Folder Button - Only show for non-agency_talent accounts */}
                                            {user?.account_type !== 'agency_talent' && (
                                                <button
                                                    className="new-folder-btn"
                                                    onClick={() => setShowCreateFolder(true)}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        gap: '8px',
                                                        width: '100%',
                                                        padding: '12px',
                                                        border: '2px dashed rgba(255, 255, 255, 0.3)',
                                                        borderRadius: '6px',
                                                        backgroundColor: 'transparent',
                                                        color: 'rgba(255, 255, 255, 0.7)',
                                                        cursor: 'pointer',
                                                        fontSize: '14px',
                                                        fontWeight: '500',
                                                        transition: 'all 0.2s ease'
                                                }}
                                                onMouseEnter={(e) => {
                                                    e.target.style.borderColor = 'rgba(255, 255, 255, 0.5)';
                                                    e.target.style.color = 'rgba(255, 255, 255, 0.9)';
                                                    e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
                                                }}
                                                onMouseLeave={(e) => {
                                                    e.target.style.borderColor = 'rgba(255, 255, 255, 0.3)';
                                                    e.target.style.color = 'rgba(255, 255, 255, 0.7)';
                                                    e.target.style.backgroundColor = 'transparent';
                                                }}
                                            >
                                                <FiPlus size={16} />
                                                <span>New folder</span>
                                            </button>
                                            )}

                                            {showCreateFolder && user?.account_type !== 'agency_talent' && (
                                                <div className="create-folder-form" style={{
                                                    padding: '16px',
                                                    marginTop: '16px',
                                                    border: '1px solid rgba(255, 255, 255, 0.1)',
                                                    borderRadius: '8px',
                                                    backgroundColor: 'rgba(255, 255, 255, 0.05)'
                                                }}>
                                                    <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: 'rgba(255, 255, 255, 0.9)' }}>
                                                        Create New Folder
                                                    </h4>
                                                    <select
                                                        value={newFolderParent}
                                                        onChange={(e) => setNewFolderParent(e.target.value)}
                                                        style={{
                                                            width: '100%',
                                                            padding: '8px 12px',
                                                            marginBottom: '12px',
                                                            border: '1px solid rgba(255, 255, 255, 0.1)',
                                                            borderRadius: '4px',
                                                            fontSize: '14px',
                                                            backgroundColor: 'rgba(255, 255, 255, 0.05)',
                                                            color: 'rgba(255, 255, 255, 0.9)',
                                                            boxSizing: 'border-box'
                                                        }}
                                                    >
                                                        <option value="root" style={{ backgroundColor: '#2a2a2a', color: 'rgba(255, 255, 255, 0.9)' }}>Root (New Folder)</option>
                                                        {[...(contentData.public?.subfolders || []), ...(contentData.private?.subfolders || [])]
                                                            .filter(folder => !folder.name.includes(' > ')) // Only show root folders
                                                            .map((folder) => (
                                                                <option key={folder.id} value={folder.id.toString()} style={{ backgroundColor: '#2a2a2a', color: 'rgba(255, 255, 255, 0.9)' }}>
                                                                    {folder.name} (Create Subfolder)
                                                                </option>
                                                            ))
                                                        }
                                                    </select>
                                                    <input
                                                        type="text"
                                                        placeholder={newFolderParent === 'root' ? 'Folder name' : 'Subfolder name'}
                                                        value={newFolderName}
                                                        onChange={(e) => setNewFolderName(e.target.value)}
                                                        style={{
                                                            width: '100%',
                                                            padding: '8px 12px',
                                                            marginBottom: '12px',
                                                            border: '1px solid rgba(255, 255, 255, 0.1)',
                                                            borderRadius: '4px',
                                                            fontSize: '14px',
                                                            backgroundColor: 'rgba(255, 255, 255, 0.05)',
                                                            color: 'rgba(255, 255, 255, 0.9)',
                                                            boxSizing: 'border-box'
                                                        }}
                                                    />
                                                    <select
                                                        value={newFolderPrivacy}
                                                        onChange={(e) => setNewFolderPrivacy(e.target.value)}
                                                        style={{
                                                            width: '100%',
                                                            padding: '8px 12px',
                                                            marginBottom: '12px',
                                                            border: '1px solid rgba(255, 255, 255, 0.1)',
                                                            borderRadius: '4px',
                                                            fontSize: '14px',
                                                            backgroundColor: 'rgba(255, 255, 255, 0.05)',
                                                            color: 'rgba(255, 255, 255, 0.9)',
                                                            boxSizing: 'border-box'
                                                        }}
                                                    >
                                                        <option value="public" style={{ backgroundColor: '#2a2a2a', color: 'rgba(255, 255, 255, 0.9)' }}>Public</option>
                                                        <option value="private" style={{ backgroundColor: '#2a2a2a', color: 'rgba(255, 255, 255, 0.9)' }}>Private</option>
                                                        <option value="hidden" style={{ backgroundColor: '#2a2a2a', color: 'rgba(255, 255, 255, 0.9)' }}>Hidden (Unlisted)</option>
                                                    </select>
                                                    {folderCreateError && (
                                                        <div style={{ color: '#ff6b6b', fontSize: '12px', marginBottom: '12px' }}>
                                                            {folderCreateError}
                                                        </div>
                                                    )}
                                                    <div style={{ display: 'flex', gap: '8px' }}>
                                                        <button
                                                            onClick={handleCreateFolder}
                                                            disabled={creatingFolder}
                                                            style={{
                                                                padding: '8px 16px',
                                                                backgroundColor: '#4a9eff',
                                                                color: 'white',
                                                                border: 'none',
                                                                borderRadius: '4px',
                                                                fontSize: '12px',
                                                                cursor: creatingFolder ? 'not-allowed' : 'pointer',
                                                                opacity: creatingFolder ? 0.6 : 1
                                                            }}
                                                        >
                                                            {creatingFolder ? 'Creating...' : (newFolderParent === 'root' ? 'Create Folder' : 'Create Subfolder')}
                                                        </button>
                                                        <button
                                                            onClick={cancelCreateFolder}
                                                            style={{
                                                                padding: '8px 16px',
                                                                backgroundColor: 'rgba(255, 255, 255, 0.1)',
                                                                color: 'rgba(255, 255, 255, 0.8)',
                                                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                                                borderRadius: '4px',
                                                                fontSize: '12px',
                                                                cursor: 'pointer'
                                                            }}
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {(!contentData.public?.subfolders?.length && !contentData.private?.subfolders?.length) && (
                                                <div style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.5)', textAlign: 'center', marginBottom: '16px' }}>
                                                    No folders yet
                                                </div>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                </div>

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

                {/* Folder Options Modal */}
                {folderOptionsModal && (
                    <FolderOptionsModal
                        folder={folderOptionsModal.folder}
                        isSubfolder={folderOptionsModal.isSubfolder}
                        onClose={() => setFolderOptionsModal(null)}
                        onUpdate={handleUpdateFolderPrivacy}
                        onDelete={handleDeleteFolder}
                    />
                )}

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

                {/* Folder Popup */}
                {selectedFolder && (
                    <FolderPopup
                        folder={selectedFolder}
                        isSubfolder={selectedFolder.privacy_type !== undefined}
                        videos={selectedFolderContent.videos}
                        photos={selectedFolderContent.photos}
                        onClose={() => setSelectedFolder(null)}
                    />
                )}

                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}