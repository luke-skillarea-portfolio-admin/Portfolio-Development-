import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiMenu, FiX, FiSettings, FiSliders, FiEye, FiCreditCard, FiUsers, FiGift, FiHelpCircle, FiStar, FiEdit, FiGlobe, FiLock, FiCheck, FiLoader } from "react-icons/fi";
import { videosAPI, postsAPI, foldersAPI } from "../services/api";
import { MdHandshake } from "react-icons/md";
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
    const [editFolderId, setEditFolderId] = useState("");
    const [folders, setFolders] = useState([]);
    const [editPrivacy, setEditPrivacy] = useState("public");
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [saveSuccess, setSaveSuccess] = useState(false);

    // View mode state (posts vs folders)
    const [viewMode, setViewMode] = useState('posts'); // 'posts' or 'folders'
    const [showCreateFolder, setShowCreateFolder] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [selectedParentFolder, setSelectedParentFolder] = useState('');
    const [creatingFolder, setCreatingFolder] = useState(false);
    const [folderCreateError, setFolderCreateError] = useState('');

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
            setEditFolderId(selectedVideo.folder ? selectedVideo.folder.toString() : "");
            setEditPrivacy(selectedVideo.privacy || "public");
            setIsEditing(true);
            setSaveError("");
            setSaveSuccess(false);
        }
    };

    const closeEditMode = () => {
        setIsEditing(false);
        setEditFolderId("");
        setSaveError("");
        setSaveSuccess(false);
    };

    const handleCreateFolder = async () => {
        if (!newFolderName.trim()) {
            setFolderCreateError('Please enter a folder name');
            return;
        }

        setCreatingFolder(true);
        setFolderCreateError('');

        try {
            const parentId = selectedParentFolder || null;
            const newFolder = await foldersAPI.createFolder(newFolderName.trim(), parentId);
            
            // Reload folders
            const folderData = await foldersAPI.getFolders();
            setFolders(folderData || []);
            
            // Reset form
            setNewFolderName('');
            setSelectedParentFolder('');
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
        setSelectedParentFolder('');
        setFolderCreateError('');
    };

    const toggleViewMode = () => {
        setViewMode(viewMode === 'posts' ? 'folders' : 'posts');
    };

    // Group posts by folder for folders view
    const getPostsByFolder = () => {
        const folderGroups = {};
        
        // Add videos to their folders
        myVideos.forEach(video => {
            const folderPath = video.folder_path || 'No folder';
            if (!folderGroups[folderPath]) {
                folderGroups[folderPath] = { videos: [], photos: [] };
            }
            folderGroups[folderPath].videos.push(video);
        });
        
        // Add photos to their folders
        myPhotos.forEach(photo => {
            const folderPath = photo.folder_path || 'No folder';
            if (!folderGroups[folderPath]) {
                folderGroups[folderPath] = { videos: [], photos: [] };
            }
            folderGroups[folderPath].photos.push(photo);
        });
        
        return folderGroups;
    };

    const handleSaveVideo = async () => {
        if (!selectedVideo || saving) return;

        setSaving(true);
        setSaveError("");
        setSaveSuccess(false);

        try {
            const result = await videosAPI.updateVideo(selectedVideo.id, {
                folderId: editFolderId || null,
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
                
                // Load folders for editing
                const folderData = await foldersAPI.getFolders();
                setFolders(folderData || []);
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
                            <button className="content-tab active" onClick={toggleViewMode}>
                                <FiGrid size={18} />
                                <span>{viewMode === 'posts' ? 'Posts' : 'Folders'}</span>
                            </button>
                            {viewMode === 'folders' && (
                                <button 
                                    className="content-tab" 
                                    onClick={() => setShowCreateFolder(true)}
                                    style={{ marginLeft: '8px', fontSize: '12px' }}
                                >
                                    + New Folder
                                </button>
                            )}
                        </div>

                        {showCreateFolder && (
                            <div className="create-folder-form" style={{
                                padding: '16px',
                                margin: '16px 0',
                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                borderRadius: '8px',
                                backgroundColor: 'rgba(255, 255, 255, 0.05)'
                            }}>
                                <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: 'rgba(255, 255, 255, 0.9)' }}>
                                    Create New Folder
                                </h4>
                                <input
                                    type="text"
                                    placeholder="Folder name"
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
                                    value={selectedParentFolder}
                                    onChange={(e) => setSelectedParentFolder(e.target.value)}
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
                                    <option value="" style={{ backgroundColor: '#2a2a2a', color: 'rgba(255, 255, 255, 0.9)' }}>Root folder</option>
                                    {folders.filter(f => !f.is_subfolder).map(folder => (
                                        <option key={folder.id} value={folder.id} style={{ backgroundColor: '#2a2a2a', color: 'rgba(255, 255, 255, 0.9)' }}>
                                            {folder.name}
                                        </option>
                                    ))}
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
                                        {creatingFolder ? 'Creating...' : 'Create'}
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
                                        {Object.entries(getPostsByFolder()).map(([folderPath, posts]) => (
                                            <div key={folderPath} className="folder-section" style={{
                                                marginBottom: '24px',
                                                padding: '16px',
                                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                                borderRadius: '8px',
                                                backgroundColor: 'rgba(255, 255, 255, 0.05)'
                                            }}>
                                                <h3 style={{
                                                    margin: '0 0 16px 0',
                                                    fontSize: '16px',
                                                    fontWeight: '600',
                                                    color: 'rgba(255, 255, 255, 0.9)'
                                                }}>
                                                    {folderPath}
                                                </h3>
                                                <div className="content-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '8px' }}>
                                                    {posts.videos.map((video) => (
                                                        <button
                                                            key={`folder-video-${video.id}`}
                                                            type="button"
                                                            className="content-item content-item--button"
                                                            onClick={() => setSelectedVideo(video)}
                                                            aria-label="Open post"
                                                            style={{ aspectRatio: '1', height: 'auto' }}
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
                                                    {posts.photos.map((post) => (
                                                        <div 
                                                            key={`folder-photo-${post.id}`} 
                                                            className="content-item"
                                                            style={{ aspectRatio: '1', height: 'auto' }}
                                                        >
                                                            <img
                                                                className="content-thumbnail"
                                                                src={(post.images && post.images[0] && (post.images[0].image_url || post.images[0].stream_url)) || ''}
                                                                alt="photo post"
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                                {posts.videos.length === 0 && posts.photos.length === 0 && (
                                                    <div className="profileGridStatus" style={{ fontSize: '12px', color: 'rgba(255, 255, 255, 0.6)', marginTop: '16px' }}>
                                                        No posts in this folder
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                        {Object.keys(getPostsByFolder()).length === 0 && (
                                            <div className="profileGridStatus">No folders or posts yet</div>
                                        )}
                                    </>
                                )}
                            </div>
                        )}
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
                                        <label htmlFor="editFolder">Folder</label>
                                        <select
                                            id="editFolder"
                                            value={editFolderId}
                                            onChange={(e) => setEditFolderId(e.target.value)}
                                        >
                                            <option value="">Select folder...</option>
                                            {folders.filter(f => f.is_subfolder).map(folder => (
                                                <option key={folder.id} value={folder.id}>
                                                    {folder.full_path}
                                                </option>
                                            ))}
                                        </select>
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
                                    <h3 className="videoInfoTitle">{selectedVideo.folder_path || "No folder"}</h3>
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