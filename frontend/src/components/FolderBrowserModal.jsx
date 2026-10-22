import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { FiChevronRight, FiFolder, FiHome, FiImage, FiLoader, FiPlay, FiPlus, FiTrash2, FiX } from "react-icons/fi";
import FolderTile from "./FolderTile";
import VideoUpload from "./Feed/VideoUpload";
import ViewCount from "./ViewCount";
import ApprovalBadge from "./ApprovalBadge";
import { childFoldersOf, folderLeafName, isRootFolder, parentFolderOf } from "../utils/folders";
import "../styles/FolderBrowserModal.css";

/**
 * "Media Folders" popup: All folders > Folder > Subfolder, with a breadcrumb.
 * Mount it only while open, so each opening starts at `initialFolderId`.
 *
 * Props
 *   ownerName          shown in the title ("Media Folders — <ownerName>")
 *   folders            flat Subfolder list ("Root > Child" names); memoize it —
 *                      a new reference re-fetches the open folder's files
 *   initialFolderId    folder to open at (null = All folders)
 *   loadFolderContent  async (folder) => ({ videos, photos })
 *   onOpenPost         (kind: 'video' | 'photo', post) => void
 *   onFolderOpen       optional (folderId) => void, called each time a folder is opened
 *   onAddSubfolder     optional (rootFolder) => void       — owner only
 *   onFolderOptions    optional (folder) => void           — owner only
 *   onDeletePost       optional (kind, post) => void       — owner only
 *   onPosted           optional () => void, called after posting into the open
 *                      folder; providing it shows the Post button — owner only
 *   postViews          optional (kind, post) => number    — owner only
 *   folderViews        optional (folder) => number        — owner only
 */
export default function FolderBrowserModal({
    onClose,
    ownerName,
    folders,
    initialFolderId = null,
    loadFolderContent,
    onOpenPost,
    onFolderOpen,
    onAddSubfolder,
    onFolderOptions,
    onDeletePost,
    onPosted,
    postViews,
    folderViews,
}) {
    const [currentId, setCurrentId] = useState(initialFolderId);
    const [posting, setPosting] = useState(false);
    // Files of the last folder fetched; `folder` tells us which one they belong to.
    const [fetched, setFetched] = useState({ folder: null, videos: [], photos: [], error: '' });

    // A deleted folder resolves to null, which drops back to All folders.
    const current = useMemo(
        () => (currentId == null ? null : folders.find((f) => f.id === currentId) || null),
        [folders, currentId],
    );

    // Keyed on the id so a folder list reload doesn't count as a new open.
    const currentFolderId = current?.id;
    useEffect(() => {
        if (currentFolderId != null) onFolderOpen?.(currentFolderId);
    }, [currentFolderId, onFolderOpen]);

    useEffect(() => {
        if (!current) return;
        let cancelled = false;
        Promise.resolve(loadFolderContent(current))
            .then((data) => {
                if (!cancelled) setFetched({ folder: current, videos: data?.videos || [], photos: data?.photos || [], error: '' });
            })
            .catch((err) => {
                if (!cancelled) setFetched({ folder: current, videos: [], photos: [], error: err?.message || 'Failed to load files' });
            });
        return () => { cancelled = true; };
    }, [current, loadFolderContent]);

    useEffect(() => {
        // Escape closes the post form first, then the popup.
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            if (posting) setPosting(false);
            else onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, posting]);

    // Same folder re-fetching after a reload keeps showing its files meanwhile.
    const loading = current && fetched.folder?.id !== current.id;
    const error = loading ? '' : fetched.error;

    const rootFolders = folders.filter(isRootFolder);
    const parent = current ? parentFolderOf(current, folders) : null;
    const crumbs = [parent, current].filter(Boolean);
    const isRootLevel = current && isRootFolder(current);
    const subfolders = isRootLevel ? childFoldersOf(current, folders) : [];

    const files = loading ? [] : [
        ...fetched.videos.map((post) => ({ kind: 'video', post })),
        ...fetched.photos.map((post) => ({ kind: 'photo', post })),
    ].sort((a, b) => new Date(b.post.created_at) - new Date(a.post.created_at));

    return createPortal(
        <div className="fb-overlay" onClick={onClose}>
            <div
                className="fb-modal"
                role="dialog"
                aria-modal="true"
                aria-label={`Media folders of ${ownerName}`}
                onClick={(e) => e.stopPropagation()}
            >
                <header className="fb-header">
                    <h2 className="fb-title">
                        <FiFolder size={20} className="fb-title__icon" />
                        <span>Media Folders — {ownerName}</span>
                    </h2>
                    <nav className="fb-breadcrumb" aria-label="Folder path">
                        <button
                            type="button"
                            className={`fb-crumb ${current ? '' : 'fb-crumb--current'}`}
                            onClick={() => setCurrentId(null)}
                            disabled={!current}
                        >
                            <FiHome size={15} />
                            <span>All folders</span>
                        </button>
                        {crumbs.map((folder) => (
                            <span key={folder.id} className="fb-crumb-step">
                                <FiChevronRight size={15} className="fb-crumb-sep" />
                                <button
                                    type="button"
                                    className={`fb-crumb ${folder === current ? 'fb-crumb--current' : ''}`}
                                    onClick={() => setCurrentId(folder.id)}
                                    disabled={folder === current}
                                >
                                    {folderLeafName(folder)}
                                </button>
                            </span>
                        ))}
                    </nav>
                    <button type="button" className="fb-close-x" onClick={onClose} aria-label="Close">
                        <FiX size={18} />
                    </button>
                </header>

                <div className="fb-body">
                    {!current ? (
                        rootFolders.length === 0 ? (
                            <p className="fb-empty">No folders yet</p>
                        ) : (
                            <div className="folder-grid">
                                {rootFolders.map((folder) => (
                                    <FolderTile
                                        key={folder.id}
                                        folder={folder}
                                        onOpen={() => setCurrentId(folder.id)}
                                        onOptions={onFolderOptions}
                                        views={folderViews?.(folder)}
                                    />
                                ))}
                            </div>
                        )
                    ) : (
                        <>
                            {isRootLevel && (subfolders.length > 0 || onAddSubfolder) && (
                                <section className="fb-section">
                                    <h3 className="fb-section__title">Subfolders</h3>
                                    <div className="folder-grid">
                                        {onAddSubfolder && (
                                            <button
                                                type="button"
                                                className="folder-tile fb-add-tile"
                                                onClick={() => onAddSubfolder(current)}
                                            >
                                                <div className="folder-tile__icon"><FiPlus size={28} /></div>
                                                <div className="folder-tile__label">Add subfolder</div>
                                            </button>
                                        )}
                                        {subfolders.map((folder) => (
                                            <FolderTile
                                                key={folder.id}
                                                folder={folder}
                                                onOpen={() => setCurrentId(folder.id)}
                                                onOptions={onFolderOptions}
                                                views={folderViews?.(folder)}
                                            />
                                        ))}
                                    </div>
                                </section>
                            )}

                            <section className="fb-section">
                                <div className="fb-section__head">
                                    <h3 className="fb-section__title">
                                        Files in <span className="fb-accent">{folderLeafName(current)}</span>
                                    </h3>
                                    {onPosted && (
                                        <button type="button" className="fb-post-btn" onClick={() => setPosting(true)}>
                                            <FiPlus size={16} />
                                            <span>Post</span>
                                        </button>
                                    )}
                                </div>
                                {loading ? (
                                    <p className="fb-empty"><FiLoader size={18} className="spin" /> Loading files…</p>
                                ) : error ? (
                                    <p className="fb-empty fb-empty--error">{error}</p>
                                ) : files.length === 0 ? (
                                    <p className="fb-empty">No files in this folder yet</p>
                                ) : (
                                    <div className="fb-files">
                                        {files.map(({ kind, post }) => (
                                            <FileThumb
                                                key={`${kind}-${post.id}`}
                                                kind={kind}
                                                post={post}
                                                onOpen={() => onOpenPost(kind, post)}
                                                onDelete={onDeletePost ? () => onDeletePost(kind, post) : null}
                                                views={postViews?.(kind, post)}
                                            />
                                        ))}
                                    </div>
                                )}
                            </section>
                        </>
                    )}
                </div>

                <footer className="fb-footer">
                    <button type="button" className="fb-close-btn" onClick={onClose}>Close</button>
                </footer>
            </div>

            {posting && current && (
                <div className="fb-overlay fb-upload-overlay" onClick={(e) => e.stopPropagation()}>
                    <div className="fb-upload">
                        <button type="button" className="fb-close-x fb-upload__close" onClick={() => setPosting(false)} aria-label="Close">
                            <FiX size={18} />
                        </button>
                        <VideoUpload
                            folder={{ id: current.id, name: folderLeafName(current) }}
                            onUpload={() => { setPosting(false); onPosted(); }}
                        />
                    </div>
                </div>
            )}
        </div>,
        document.body,
    );
}

function FileThumb({ kind, post, onOpen, onDelete, views }) {
    const first = post.images?.[0];
    const src = kind === 'video'
        ? (post.stream_url || post.video_url)
        : (first?.image_url || first?.stream_url || '');
    const isVideo = kind === 'video' || first?.media_type === 'video';
    const itemCount = kind === 'photo' ? (post.images?.length || 0) : 1;

    return (
        <div className="fb-file">
            <button type="button" className="fb-file__open" onClick={onOpen} aria-label="Open post">
                {isVideo ? (
                    <video src={src} muted playsInline preload="metadata" />
                ) : (
                    <img src={src} alt="" loading="lazy" />
                )}
                <span className="fb-file__badge" aria-hidden="true">
                    {itemCount > 1 ? itemCount : isVideo ? <FiPlay size={12} /> : <FiImage size={12} />}
                </span>
                <ViewCount views={views} overlay />
                <ApprovalBadge status={post.approval_status} />
            </button>
            {onDelete && (
                <button type="button" className="fb-file__delete" onClick={onDelete} aria-label="Delete post" title="Delete">
                    <FiTrash2 size={14} />
                </button>
            )}
        </div>
    );
}
