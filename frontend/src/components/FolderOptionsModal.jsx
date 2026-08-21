import { useState } from 'react';
import { FiX, FiGlobe, FiLock, FiEyeOff, FiTrash2, FiLoader } from 'react-icons/fi';
import ConfirmDialog from './ConfirmDialog';
import '../styles/FolderOptionsModal.css';

export default function FolderOptionsModal({ folder, isSubfolder, onClose, onUpdate, onDelete }) {
    const [selectedPrivacy, setSelectedPrivacy] = useState(folder.privacy || folder.privacy_type || 'public');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [confirmOpen, setConfirmOpen] = useState(false);

    const videoCount = folder.video_count || 0;
    const photoCount = folder.photo_post_count || 0;
    const totalPosts = videoCount + photoCount;
    const cascadeDetails = totalPosts > 0
        ? `${videoCount ? `${videoCount} video${videoCount === 1 ? '' : 's'}` : ''}${videoCount && photoCount ? ' and ' : ''}${photoCount ? `${photoCount} photo post${photoCount === 1 ? '' : 's'}` : ''} inside will also be removed.`
        : null;

    const handleSavePrivacy = async () => {
        if (selectedPrivacy === (folder.privacy || folder.privacy_type)) {
            onClose();
            return;
        }

        setSaving(true);
        setError('');

        try {
            await onUpdate(folder.id, selectedPrivacy, isSubfolder);
            onClose();
        } catch (err) {
            setError(err.message || 'Failed to update privacy');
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
                        <div className="folder-options-name">{folder.name}</div>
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
                                onClick={handleSavePrivacy}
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
