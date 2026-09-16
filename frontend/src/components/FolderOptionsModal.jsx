import { useState } from 'react';
import { FiX, FiGlobe, FiLock, FiEyeOff, FiTrash2, FiLoader, FiEdit2 } from 'react-icons/fi';
import ConfirmDialog from './ConfirmDialog';
import '../styles/FolderOptionsModal.css';

const MAX_FOLDER_NAME_LEN = 255;

export default function FolderOptionsModal({ folder, isSubfolder, onClose, onUpdate, onRename, onDelete }) {
    const [selectedPrivacy, setSelectedPrivacy] = useState(folder.privacy || folder.privacy_type || 'public');
    const [editingName, setEditingName] = useState(false);
    const [editedName, setEditedName] = useState(folder.name || '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [confirmOpen, setConfirmOpen] = useState(false);
    // Rename is only offered when the parent provides a handler.
    const canRename = typeof onRename === 'function';

    const videoCount = folder.video_count || 0;
    const photoCount = folder.photo_post_count || 0;
    const totalPosts = videoCount + photoCount;
    const cascadeDetails = totalPosts > 0
        ? `${videoCount ? `${videoCount} video${videoCount === 1 ? '' : 's'}` : ''}${videoCount && photoCount ? ' and ' : ''}${photoCount ? `${photoCount} photo post${photoCount === 1 ? '' : 's'}` : ''} inside will also be removed.`
        : null;

    const handleSaveChanges = async () => {
        const currentPrivacy = folder.privacy || folder.privacy_type;
        const trimmedName = editedName.trim();
        const privacyChanged = selectedPrivacy !== currentPrivacy;
        const nameChanged = canRename && trimmedName && trimmedName !== folder.name;

        if (nameChanged && !trimmedName) {
            setError('Folder name cannot be empty.');
            return;
        }

        if (!privacyChanged && !nameChanged) {
            onClose();
            return;
        }

        setSaving(true);
        setError('');

        try {
            // Rename first so a name collision fails before we change privacy.
            if (nameChanged) {
                await onRename(folder.id, trimmedName, isSubfolder);
            }
            if (privacyChanged) {
                await onUpdate(folder.id, selectedPrivacy, isSubfolder);
            }
            onClose();
        } catch (err) {
            setError(err.message || 'Failed to save changes');
        } finally {
            setSaving(false);
        }
    };

    const performDelete = async () => {
        setSaving(true);
        setError('');
        try {
            await onDelete(folder.id, isSubfolder);
            setConfirmOpen(false);
            onClose();
        } catch (err) {
            setError(err.message || 'Failed to delete folder');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="folder-options-overlay" onClick={onClose}>
            <div className="folder-options-modal" onClick={(e) => e.stopPropagation()}>
                <div className="folder-options-header">
                    <div className="">
                        <h3>Folder Options</h3>
                    </div>
                    <div className="folder-options-close" onClick={onClose}>
                        <FiX size={20} />
                    </div>
                </div>

                <div className="folder-options-content">
                    <div className="folder-options-section">
                        <label className="folder-options-label">Folder Name</label>
                        {canRename && editingName ? (
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                <input
                                    type="text"
                                    value={editedName}
                                    onChange={(e) => setEditedName(e.target.value)}
                                    maxLength={MAX_FOLDER_NAME_LEN}
                                    disabled={saving}
                                    autoFocus
                                    onKeyDown={(e) => {
                                        if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setEditedName(folder.name || '');
                                            setEditingName(false);
                                        }
                                    }}
                                    style={{
                                        flex: 1,
                                        width: 'auto',
                                        padding: '8px 12px',
                                        borderRadius: '8px',
                                        border: '1px solid rgba(255,255,255,0.14)',
                                        background: '#1e1e1e',
                                        color: '#eaeaea',
                                        fontFamily: 'inherit',
                                        fontSize: '15px',
                                        outline: 'none',
                                        boxSizing: 'border-box',
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => { setEditedName(folder.name || ''); setEditingName(false); }}
                                    disabled={saving}
                                    style={{
                                        width: 'auto',
                                        padding: '8px 12px',
                                        background: 'transparent',
                                        border: '1px solid #444',
                                        borderRadius: '8px',
                                        color: '#aaa',
                                        cursor: 'pointer',
                                        fontFamily: 'inherit',
                                        fontSize: '13px',
                                    }}
                                >
                                    Cancel
                                </button>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                                <div className="folder-options-name" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {editedName || folder.name}
                                </div>
                                {canRename && (
                                    <button
                                        type="button"
                                        onClick={() => setEditingName(true)}
                                        disabled={saving}
                                        aria-label="Rename folder"
                                        title="Rename folder"
                                        style={{
                                            width: 'auto',
                                            padding: '6px 10px',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            background: 'rgba(74, 158, 255, 0.14)',
                                            border: '1px solid rgba(74, 158, 255, 0.32)',
                                            borderRadius: '8px',
                                            color: '#74a0ff',
                                            cursor: 'pointer',
                                            fontFamily: 'inherit',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                        }}
                                    >
                                        <FiEdit2 size={13} />
                                        <span>Rename</span>
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="folder-options-section">
                        <label className="folder-options-label">Privacy</label>
                        <div className="folder-privacy-options">
                            <button
                                type="button"
                                className={`folder-privacy-option ${selectedPrivacy === 'public' ? 'active' : ''}`}
                                onClick={() => setSelectedPrivacy('public')}
                                disabled={saving}
                            >
                                <FiGlobe size={18} />
                                <div className="folder-privacy-text">
                                    <span className="folder-privacy-title">Public</span>
                                    <span className="folder-privacy-desc">Visible to everyone</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                className={`folder-privacy-option ${selectedPrivacy === 'private' ? 'active' : ''}`}
                                onClick={() => setSelectedPrivacy('private')}
                                disabled={saving}
                            >
                                <FiLock size={18} />
                                <div className="folder-privacy-text">
                                    <span className="folder-privacy-title">Private</span>
                                    <span className="folder-privacy-desc">Only visible with permission</span>
                                </div>
                            </button>

                            <button
                                type="button"
                                className={`folder-privacy-option ${selectedPrivacy === 'hidden' ? 'active' : ''}`}
                                onClick={() => setSelectedPrivacy('hidden')}
                                disabled={saving}
                            >
                                <FiEyeOff size={18} />
                                <div className="folder-privacy-text">
                                    <span className="folder-privacy-title">Hidden</span>
                                    <span className="folder-privacy-desc">Unlisted, accessible via link</span>
                                </div>
                            </button>
                        </div>
                    </div>

                    {error && <div className="folder-options-error">{error}</div>}

                    <div className="folder-options-actions">
                        <button
                            type="button"
                            className="folder-options-delete"
                            onClick={() => setConfirmOpen(true)}
                            disabled={saving}
                        >
                            <FiTrash2 size={16} />
                            <span>Delete Folder</span>
                        </button>
                        <ConfirmDialog
                            open={confirmOpen}
                            title={`Delete "${folder.name}"?`}
                            message="This can't be undone."
                            details={cascadeDetails}
                            confirmLabel="Delete"
                            busy={saving}
                            onConfirm={performDelete}
                            onCancel={() => setConfirmOpen(false)}
                        />

                        <div className="folder-options-main-actions">
                            <button
                                type="button"
                                className="folder-options-cancel"
                                onClick={onClose}
                                disabled={saving}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="folder-options-save"
                                onClick={handleSaveChanges}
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
                </div>
            </div>
        </div>
    );
}
