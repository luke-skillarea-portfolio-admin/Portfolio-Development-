import { useCallback, useEffect, useState } from "react";
import BottomNav from "../components/layout/BottomNav";
import { savedAPI, talentFavoritesAPI } from "../services/api";
import { FiArrowLeft, FiPlus, FiUser, FiLoader, FiEdit2, FiTrash2, FiPlay, FiStar } from "react-icons/fi";
import { SettingsLayout } from "../components/layout/SettingsLayout";
import ConfirmDialog from "../components/ConfirmDialog";
import "../styles/Favorites.css";

/**
 * Instagram-style Saved page.
 *
 *   Collections tab
 *     - Grid of user-owned collections (default "All Saved" always first).
 *     - "+ New Collection" tile creates a fresh named collection.
 *     - Clicking a tile opens the collection detail view with its saved posts.
 *     - From detail: rename, delete (blocked for default), or open any saved
 *       post — click bubbles up to the parent so the Feed can jump to it.
 *
 *   Talents tab
 *     - Left alone from the old Favorites feature — still uses talentFavoritesAPI.
 */
export default function Favorites({ onNavigateBack, onNavigate, onVideoSelect, onProfileClick }) {
    const [activeTab, setActiveTab] = useState('collections');

    // Collections tab state
    const [collections, setCollections] = useState([]);
    const [collectionsLoading, setCollectionsLoading] = useState(false);
    const [collectionsError, setCollectionsError] = useState('');
    const [openCollection, setOpenCollection] = useState(null); // { id, name, is_default }
    const [collectionPosts, setCollectionPosts] = useState([]);
    const [detailLoading, setDetailLoading] = useState(false);
    const [showCreate, setShowCreate] = useState(false);
    const [newName, setNewName] = useState('');
    const [creating, setCreating] = useState(false);
    const [editingName, setEditingName] = useState(false);
    const [editedName, setEditedName] = useState('');
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [savingEdit, setSavingEdit] = useState(false);
    const [detailBanner, setDetailBanner] = useState('');

    // Talents tab state (unchanged behavior from prior Favorites page)
    const [favoriteTalents, setFavoriteTalents] = useState([]);
    const [talentsLoading, setTalentsLoading] = useState(false);
    const [talentsError, setTalentsError] = useState('');

    const loadCollections = useCallback(async () => {
        setCollectionsLoading(true);
        setCollectionsError('');
        try {
            const data = await savedAPI.listCollections();
            setCollections(data.collections || []);
        } catch (err) {
            setCollectionsError(err?.message || 'Could not load your collections.');
        } finally {
            setCollectionsLoading(false);
        }
    }, []);

    const loadCollectionDetail = useCallback(async (id) => {
        setDetailLoading(true);
        setDetailBanner('');
        try {
            const data = await savedAPI.getCollectionPosts(id);
            setOpenCollection(data.collection);
            setCollectionPosts(data.posts || []);
            setEditedName(data.collection.name);
            setEditingName(false);
        } catch (err) {
            setDetailBanner(err?.message || 'Could not load this collection.');
        } finally {
            setDetailLoading(false);
        }
    }, []);

    const loadTalents = useCallback(async () => {
        setTalentsLoading(true);
        setTalentsError('');
        try {
            const data = await talentFavoritesAPI.getMyFavorites();
            setFavoriteTalents(data.favorites || []);
        } catch (err) {
            setTalentsError(err?.message || 'Could not load favorite talents.');
        } finally {
            setTalentsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (activeTab === 'collections' && !openCollection) loadCollections();
        if (activeTab === 'talents') loadTalents();
    }, [activeTab, openCollection, loadCollections, loadTalents]);

    // Collections list handlers
    const handleCreate = async (e) => {
        e?.preventDefault?.();
        const name = newName.trim();
        if (!name) return;
        setCreating(true);
        try {
            await savedAPI.createCollection(name);
            setNewName('');
            setShowCreate(false);
            await loadCollections();
        } catch (err) {
            alert(err?.message || 'Failed to create collection.');
        } finally {
            setCreating(false);
        }
    };

    // Detail handlers
    const handleRename = async () => {
        const name = editedName.trim();
        if (!name || name === openCollection.name) {
            setEditingName(false);
            setEditedName(openCollection.name);
            return;
        }
        setSavingEdit(true);
        try {
            const data = await savedAPI.renameCollection(openCollection.id, name);
            setOpenCollection(data.collection);
            setEditingName(false);
            setDetailBanner('Renamed.');
            setTimeout(() => setDetailBanner(''), 2000);
        } catch (err) {
            setDetailBanner(err?.message || 'Rename failed.');
        } finally {
            setSavingEdit(false);
        }
    };

    const handleDelete = async () => {
        setSavingEdit(true);
        try {
            await savedAPI.deleteCollection(openCollection.id);
            setConfirmDelete(false);
            setOpenCollection(null);
            await loadCollections();
        } catch (err) {
            setDetailBanner(err?.message || 'Delete failed.');
            setConfirmDelete(false);
        } finally {
            setSavingEdit(false);
        }
    };

    const handleUnsaveFromCollection = async (post) => {
        // Fully unsave the post — mirrors the bookmark-off behavior on the feed.
        try {
            await savedAPI.unsavePost(post.post_type, post.post_id);
            setCollectionPosts((prev) => prev.filter((p) => p.saved_post_id !== post.saved_post_id));
        } catch (err) {
            setDetailBanner(err?.message || 'Failed to remove.');
        }
    };

    const handleOpenPost = (post) => {
        // Both types of post open in the video feed / photo modal on the main feed
        // page. Same navigation contract as the old page — parent decides.
        if (onVideoSelect) onVideoSelect(post.post_id, post.post_type);
    };

    const handleRemoveTalentFavorite = async (talentId) => {
        try {
            await talentFavoritesAPI.toggleFavorite(talentId);
            setFavoriteTalents((prev) => prev.filter((f) => (f.talent_data?.id ?? f.talent) !== talentId));
        } catch (err) {
            console.error(err);
        }
    };

    // Detail view ----------------------------------------------------------------
    if (openCollection) {
        const isDefault = openCollection.is_default;
        return (
            <div className="appShell">
                <SettingsLayout onNavigateToMainProfile={onNavigateBack}>
                    <div className="favorites-header">
                        <button className="favorites-back" onClick={() => { setOpenCollection(null); setEditingName(false); }}>
                            <FiArrowLeft size={20} />
                        </button>
                        {editingName ? (
                            <div style={{ display: 'flex', gap: '8px', flex: 1, alignItems: 'center' }}>
                                <input
                                    autoFocus
                                    value={editedName}
                                    onChange={(e) => setEditedName(e.target.value)}
                                    maxLength={100}
                                    disabled={savingEdit}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') { e.preventDefault(); handleRename(); }
                                        if (e.key === 'Escape') { e.preventDefault(); setEditingName(false); setEditedName(openCollection.name); }
                                    }}
                                    style={inputStyle}
                                />
                                <button type="button" onClick={handleRename} disabled={savingEdit} style={primaryBtnStyle}>
                                    Save
                                </button>
                                <button type="button" onClick={() => { setEditingName(false); setEditedName(openCollection.name); }} disabled={savingEdit} style={ghostBtnStyle}>
                                    Cancel
                                </button>
                            </div>
                        ) : (
                            <>
                                <h1 style={{ flex: 1, margin: 0, fontSize: '18px', fontWeight: 700 }}>{openCollection.name}</h1>
                                {!isDefault && (
                                    <>
                                        <button type="button" onClick={() => { setEditingName(true); setEditedName(openCollection.name); }} title="Rename" aria-label="Rename" style={iconBtnStyle}>
                                            <FiEdit2 size={16} />
                                        </button>
                                        <button type="button" onClick={() => setConfirmDelete(true)} title="Delete" aria-label="Delete" style={{ ...iconBtnStyle, color: '#ff8080' }}>
                                            <FiTrash2 size={16} />
                                        </button>
                                    </>
                                )}
                            </>
                        )}
                    </div>

                    {detailBanner && (
                        <div style={{ padding: '8px 14px', color: '#c9b8ff', fontSize: '13px' }}>{detailBanner}</div>
                    )}

                    {detailLoading ? (
                        <div className="favorites-loading"><FiLoader className="spin" size={22} /></div>
                    ) : collectionPosts.length === 0 ? (
                        <div className="favorites-empty">
                            <p>No saved posts here yet.</p>
                            <p className="favorites-empty-hint">Tap the bookmark on any post to save it. Long-press the bookmark to file it into a specific collection.</p>
                        </div>
                    ) : (
                        <div className="collection-posts-grid">
                            {collectionPosts.map((p) => (
                                <div key={p.saved_post_id} className="collection-post-tile" onClick={() => handleOpenPost(p)}>
                                    {p.post_type === 'video' ? (
                                        <video src={p.thumbnail_url} muted playsInline preload="metadata" />
                                    ) : p.photo_media_type === 'video' ? (
                                        <video src={p.thumbnail_url} muted playsInline preload="metadata" />
                                    ) : (
                                        <img src={p.thumbnail_url} alt="" loading="lazy" />
                                    )}
                                    {p.post_type === 'video' && <div className="tile-overlay-play"><FiPlay size={16} /></div>}
                                    {p.photo_count > 1 && <div className="tile-overlay-count">{p.photo_count}</div>}
                                    <button
                                        type="button"
                                        className="tile-remove-btn"
                                        title="Unsave"
                                        aria-label="Unsave"
                                        onClick={(e) => { e.stopPropagation(); handleUnsaveFromCollection(p); }}
                                    >
                                        <FiTrash2 size={13} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    <ConfirmDialog
                        open={confirmDelete}
                        title={`Delete "${openCollection.name}"?`}
                        message="The saved posts stay in your default collection; only this collection is removed."
                        confirmLabel="Delete"
                        busy={savingEdit}
                        onConfirm={handleDelete}
                        onCancel={() => setConfirmDelete(false)}
                    />
                </SettingsLayout>
                <BottomNav onNavigate={onNavigate} />
            </div>
        );
    }

    // Main view (collections list + talents tab) ---------------------------------
    return (
        <div className="appShell">
            <SettingsLayout onNavigateToMainProfile={onNavigateBack}>
                <div className="favorites-header">
                    <button className="favorites-back" onClick={onNavigateBack}>
                        <FiArrowLeft size={20} />
                    </button>
                    <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>Saved</h1>
                </div>

                <div className="favorites-tabs">
                    <button
                        type="button"
                        className={`favorites-tab${activeTab === 'collections' ? ' active' : ''}`}
                        onClick={() => setActiveTab('collections')}
                    >
                        Collections
                    </button>
                    <button
                        type="button"
                        className={`favorites-tab${activeTab === 'talents' ? ' active' : ''}`}
                        onClick={() => setActiveTab('talents')}
                    >
                        Talents
                    </button>
                </div>

                {activeTab === 'collections' && (
                    <>
                        {collectionsError && <div className="favorites-error">{collectionsError}</div>}
                        {collectionsLoading ? (
                            <div className="favorites-loading"><FiLoader className="spin" size={22} /></div>
                        ) : (
                            <div className="collections-grid">
                                <button type="button" className="collection-tile collection-tile--create" onClick={() => setShowCreate(true)}>
                                    <FiPlus size={28} />
                                    <span>New Collection</span>
                                </button>
                                {collections.map((c) => (
                                    <button
                                        key={c.id}
                                        type="button"
                                        className="collection-tile"
                                        onClick={() => loadCollectionDetail(c.id)}
                                    >
                                        <div className="collection-tile__preview">
                                            {c.preview_urls.length === 0 ? (
                                                <div className="collection-tile__empty">Empty</div>
                                            ) : (
                                                c.preview_urls.slice(0, 4).map((url, i) => (
                                                    <img key={i} src={url} alt="" loading="lazy" />
                                                ))
                                            )}
                                        </div>
                                        <div className="collection-tile__meta">
                                            <div className="collection-tile__name">
                                                {c.is_default && <FiStar size={12} style={{ marginRight: 4, color: '#ffd060' }} />}
                                                {c.name}
                                            </div>
                                            <div className="collection-tile__count">{c.count} {c.count === 1 ? 'post' : 'posts'}</div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}

                        {showCreate && (
                            <div className="favorites-create-overlay" onClick={() => setShowCreate(false)}>
                                <form
                                    className="favorites-create-card"
                                    onClick={(e) => e.stopPropagation()}
                                    onSubmit={handleCreate}
                                >
                                    <h3 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 700 }}>New Collection</h3>
                                    <input
                                        autoFocus
                                        value={newName}
                                        onChange={(e) => setNewName(e.target.value)}
                                        placeholder="e.g. Design inspiration"
                                        maxLength={100}
                                        disabled={creating}
                                        style={inputStyle}
                                    />
                                    <div style={{ display: 'flex', gap: '8px', marginTop: '14px', justifyContent: 'flex-end' }}>
                                        <button type="button" onClick={() => { setShowCreate(false); setNewName(''); }} disabled={creating} style={ghostBtnStyle}>
                                            Cancel
                                        </button>
                                        <button type="submit" disabled={creating || !newName.trim()} style={primaryBtnStyle}>
                                            {creating ? 'Creating…' : 'Create'}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        )}
                    </>
                )}

                {activeTab === 'talents' && (
                    <>
                        {talentsError && <div className="favorites-error">{talentsError}</div>}
                        {talentsLoading ? (
                            <div className="favorites-loading"><FiLoader className="spin" size={22} /></div>
                        ) : favoriteTalents.length === 0 ? (
                            <div className="favorites-empty">
                                <p>No favorite talents yet.</p>
                                <p className="favorites-empty-hint">Tap the star on a profile to add them here.</p>
                            </div>
                        ) : (
                            <div className="talents-list">
                                {favoriteTalents.map((fav) => {
                                    const t = fav.talent_data || {};
                                    const tid = t.id ?? fav.talent;
                                    return (
                                        <div key={fav.id ?? tid} className="talent-row">
                                            <button
                                                type="button"
                                                className="talent-row__profile"
                                                onClick={() => onProfileClick && onProfileClick(t.username)}
                                            >
                                                <div className="talent-row__avatar">
                                                    {t.profile_picture ? (
                                                        <img src={t.profile_picture} alt={t.username} />
                                                    ) : (
                                                        <FiUser size={20} />
                                                    )}
                                                </div>
                                                <div className="talent-row__meta">
                                                    <div className="talent-row__name">@{t.username}</div>
                                                    {t.genre && <div className="talent-row__genre">{t.genre}</div>}
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                className="talent-row__remove"
                                                onClick={() => handleRemoveTalentFavorite(tid)}
                                                aria-label="Remove"
                                                title="Remove"
                                            >
                                                <FiStar size={16} fill="#facc15" color="#facc15" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </>
                )}
            </SettingsLayout>
            <BottomNav onNavigate={onNavigate} />
        </div>
    );
}

// Inline style helpers — reused across the small forms to keep the JSX terse.
const inputStyle = {
    flex: 1,
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.12)',
    background: '#1e1e1e',
    color: '#eaeaea',
    fontFamily: 'inherit',
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
};

const primaryBtnStyle = {
    width: 'auto',
    padding: '9px 16px',
    borderRadius: '8px',
    border: 'none',
    background: '#007bff',
    color: '#fff',
    fontFamily: 'inherit',
    fontWeight: 600,
    fontSize: '14px',
    cursor: 'pointer',
};

const ghostBtnStyle = {
    width: 'auto',
    padding: '9px 14px',
    borderRadius: '8px',
    border: '1px solid #444',
    background: 'transparent',
    color: '#ddd',
    fontFamily: 'inherit',
    fontWeight: 600,
    fontSize: '14px',
    cursor: 'pointer',
};

const iconBtnStyle = {
    width: 'auto',
    padding: '6px 8px',
    background: 'transparent',
    border: 'none',
    color: '#ddd',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
};
