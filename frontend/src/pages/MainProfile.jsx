import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import { FiArrowLeft, FiGrid, FiMenu, FiX, FiSettings, FiSliders, FiEye, FiCreditCard, FiUsers, FiGift, FiHelpCircle, FiStar, FiEdit, FiGlobe, FiLock, FiCheck, FiLoader, FiFolder, FiPlus } from "react-icons/fi";
import { videosAPI, postsAPI, foldersAPI, contentAPI } from "../services/api";
import { MdHandshake } from "react-icons/md";
import FolderPopup from "../components/FolderPopup";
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

    // New folder structure state
    const [viewMode, setViewMode] = useState('posts'); // 'posts' or 'folders'
    const [contentData, setContentData] = useState({ public: {}, private: {} });
    const [selectedFolder, setSelectedFolder] = useState(null);
    const [selectedFolderContent, setSelectedFolderContent] = useState({ videos: [], photos: [] });
    const [showCreateFolder, setShowCreateFolder] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [newFolderParent, setNewFolderParent] = useState('root');
    const [newFolderType, setNewFolderType] = useState('public');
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
            let folderName = newFolderName.trim();
            
            // If creating a subfolder, prefix with parent name
            if (newFolderParent !== 'root') {
                const allFolders = [...(contentData.public?.subfolders || []), ...(contentData.private?.subfolders || [])];
                const parentFolder = allFolders.find(f => f.id.toString() === newFolderParent);
                if (parentFolder) {
                    folderName = `${parentFolder.name} > ${folderName}`;
                }
            }
            
            await contentAPI.createSubfolder(folderName, newFolderType);
            
            // Reload content
            await loadContent();
            
            // Reset form
            setNewFolderName('');
            setNewFolderType('public');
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
        setNewFolderType('public');
        setNewFolderParent('root');
        setFolderCreateError('');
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
            } catch (e) {
                setVideosError(e?.message || "Failed to load posts");
            } finally {
                setVideosLoading(false);
            }
        };

        if (user?.id) {
            loadMyContent();
        }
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
                            {formatNumber(user.collaboration_count || 0)}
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
                                            
                                            {/* New Folder Button */}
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

                                            {showCreateFolder && (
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
                                                        value={newFolderType}
                                                        onChange={(e) => setNewFolderType(e.target.value)}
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