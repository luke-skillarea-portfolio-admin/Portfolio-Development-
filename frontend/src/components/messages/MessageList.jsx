import { useState } from 'react';
import { messageReportsAPI, messagesAPI } from '../../services/api';
import { X, MoreVertical } from 'lucide-react';
import MessageActionsMenu from './MessageActionsMenu';
import ConfirmDialog from '../ConfirmDialog';
import '../../styles/Messages.css';

const REPORT_REASONS = [
    { value: 'inappropriate', label: 'Inappropriate Message' },
    { value: 'bullying', label: 'Bullying and Harassment' },
    { value: 'fraudulent', label: 'Fraudulent Activity' },
    { value: 'impersonation', label: 'Impersonation' },
];

export default function MessageList({ messages, currentUser, onReply, onMessageDeleted, messageRefs }) {
    const [expandedMedia, setExpandedMedia] = useState(null);
    // Anchored actions menu (three-dots click). `anchorRect` positions the
    // popover relative to the icon that was clicked.
    const [actionMenu, setActionMenu] = useState(null); // { message, anchorRect }
    const [reportModal, setReportModal] = useState(null);
    const [selectedReason, setSelectedReason] = useState('');
    const [reportNote, setReportNote] = useState('');
    const [submitting, setSubmitting] = useState(false);
    // Themed delete confirm — replaces window.confirm so the popup matches
    // the rest of the app's dialogs.
    const [deletePrompt, setDeletePrompt] = useState(null); // { message }
    const [deleting, setDeleting] = useState(false);

    const formatTime = (dateString) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        const hours = date.getHours();
        const minutes = date.getMinutes();
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const displayHours = hours % 12 || 12;
        return `${displayHours}:${minutes.toString().padStart(2, '0')} ${ampm}`;
    };

    // Three-dots click: open the anchored actions menu at the icon's position.
    const openActionMenu = (message, iconEl) => {
        const rect = iconEl?.getBoundingClientRect();
        if (!rect) return;
        setActionMenu({ message, anchorRect: rect });
    };

    // Copy is meaningful only when there's textual content — for attachment-
    // only messages we grey the item out in the menu.
    const canCopyMessage = (m) => !!(m?.content && m.content.trim());

    const handleCopy = async (message) => {
        try {
            await navigator.clipboard.writeText(message.content || '');
        } catch {
            // Older browsers / non-secure contexts — best-effort fallback.
            const ta = document.createElement('textarea');
            ta.value = message.content || '';
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch { /* noop */ }
            document.body.removeChild(ta);
        }
    };

    const handleReportSelected = (message) => {
        setReportModal({ messageId: message.id, senderUsername: message.sender_username });
        setSelectedReason('');
        setReportNote('');
    };

    // Opens the themed confirm dialog. The actual delete runs from the
    // dialog's onConfirm below so the same code path handles busy state.
    const handleDeleteSelected = (message) => {
        setDeletePrompt({ message });
    };

    const performDelete = async () => {
        if (!deletePrompt) return;
        setDeleting(true);
        try {
            await messagesAPI.deleteMessage(deletePrompt.message.id);
            if (onMessageDeleted) onMessageDeleted(deletePrompt.message.id);
            setDeletePrompt(null);
        } catch (err) {
            alert(err?.message || 'Failed to delete message.');
        } finally {
            setDeleting(false);
        }
    };

    const handleSubmitReport = async () => {
        if (!selectedReason || !reportModal) return;

        setSubmitting(true);
        try {
            await messageReportsAPI.submitReport(
                reportModal.messageId,
                selectedReason,
                reportNote || null
            );
            alert('Report submitted successfully');
            setReportModal(null);
        } catch (err) {
            alert(err.message || 'Failed to submit report');
        } finally {
            setSubmitting(false);
        }
    };

    const scrollToMessage = (messageId) => {
        if (messageRefs?.current?.[messageId]) {
            messageRefs.current[messageId].scrollIntoView({
                behavior: 'smooth',
                block: 'center'
            });
            // Flash the message briefly
            messageRefs.current[messageId].classList.add('message-highlight');
            setTimeout(() => {
                messageRefs.current[messageId]?.classList.remove('message-highlight');
            }, 1500);
        }
    };

    if (messages.length === 0) {
        return (
            <div className="messages-empty">
                <p>No messages yet. Start the conversation!</p>
            </div>
        );
    }

    return (
        <>
            <div className="message-list">
                {messages.map((message) => {
                    const isOwnMessage = message.sender_id === currentUser.id;
                    const hasAttachment = message.attachment_type && message.attachment_type !== 'none';
                    const replyData = message.reply_to_data;

                    return (
                        <div
                            key={message.id}
                            ref={(el) => {
                                if (messageRefs?.current) {
                                    messageRefs.current[message.id] = el;
                                }
                            }}
                            className={`message-item ${isOwnMessage ? 'own-message' : 'other-message'}`}
                        >
                            <div className="message-content">
                                <button
                                    type="button"
                                    className="message-actions-trigger"
                                    aria-label="Message actions"
                                    onClick={(e) => { e.stopPropagation(); openActionMenu(message, e.currentTarget); }}
                                >
                                    <MoreVertical size={14} />
                                </button>
                                {/* Reply Preview */}
                                {replyData && (
                                    <div
                                        className="message-reply-preview"
                                        onClick={() => scrollToMessage(replyData.id)}
                                    >
                                        <div className="reply-preview-bar"></div>
                                        <div className="reply-preview-content">
                                            <span className="reply-preview-sender">
                                                {replyData.sender_id === currentUser.id ? 'You' : `@${replyData.sender_username}`}
                                            </span>
                                            <span className="reply-preview-text">
                                                {replyData.attachment_type && replyData.attachment_type !== 'none'
                                                    ? `[${replyData.attachment_type === 'photo' ? 'Photo' : replyData.attachment_type === 'video' ? 'Video' : 'Audio'}]`
                                                    : ''}
                                                {replyData.content ? ` ${replyData.content}` : ''}
                                            </span>
                                        </div>
                                    </div>
                                )}
                                {/* Attachment */}
                                {hasAttachment && message.attachment_url && (
                                    message.attachment_type === 'audio' ? (
                                        // Audio uses native controls — clicking the player must NOT
                                        // trigger the media-expand modal.
                                        <div
                                            className="message-attachment message-attachment--audio"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <audio
                                                src={message.attachment_url}
                                                controls
                                                preload="metadata"
                                                style={{ width: '100%', minWidth: '220px' }}
                                            />
                                        </div>
                                    ) : (
                                        <div
                                            className="message-attachment"
                                            onClick={() => setExpandedMedia({
                                                type: message.attachment_type,
                                                url: message.attachment_url
                                            })}
                                        >
                                            {message.attachment_type === 'photo' ? (
                                                <img
                                                    src={message.attachment_url}
                                                    alt="Photo attachment"
                                                    className="message-attachment-image"
                                                />
                                            ) : (
                                                <video
                                                    src={message.attachment_url}
                                                    className="message-attachment-video"
                                                    preload="metadata"
                                                />
                                            )}
                                            {message.attachment_type === 'video' && (
                                                <div className="message-attachment-play">▶</div>
                                            )}
                                        </div>
                                    )
                                )}
                                {/* Text content */}
                                {message.content && (
                                    <p className="message-text">{message.content}</p>
                                )}
                                <span className="message-time">{formatTime(message.created_at)}</span>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Expanded Media Modal */}
            {expandedMedia && (
                <div className="media-modal-overlay" onClick={() => setExpandedMedia(null)}>
                    <div className="media-modal-content" onClick={(e) => e.stopPropagation()}>
                        <button
                            className="media-modal-close"
                            onClick={() => setExpandedMedia(null)}
                        >
                            ×
                        </button>
                        {expandedMedia.type === 'photo' ? (
                            <img src={expandedMedia.url} alt="Expanded" />
                        ) : (
                            <video src={expandedMedia.url} controls autoPlay />
                        )}
                    </div>
                </div>
            )}

            {/* Anchored actions menu — three-dots click. */}
            {actionMenu && (
                <MessageActionsMenu
                    anchorRect={actionMenu.anchorRect}
                    isOwnMessage={actionMenu.message.sender_id === currentUser.id}
                    canCopy={canCopyMessage(actionMenu.message)}
                    onReply={() => onReply && onReply(actionMenu.message)}
                    onCopy={() => handleCopy(actionMenu.message)}
                    onReport={() => handleReportSelected(actionMenu.message)}
                    onDelete={() => handleDeleteSelected(actionMenu.message)}
                    onClose={() => setActionMenu(null)}
                />
            )}

            {/* Themed delete confirmation — replaces the native browser popup. */}
            <ConfirmDialog
                open={!!deletePrompt}
                title="Delete this message?"
                message="This can't be undone."
                confirmLabel="Delete"
                busy={deleting}
                onConfirm={performDelete}
                onCancel={() => setDeletePrompt(null)}
            />

            {/* Report Modal */}
            {reportModal && (
                <div className="report-modal-overlay" onClick={() => setReportModal(null)}>
                    <div className="report-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="report-modal-header">
                            <h3>Report Message</h3>
                            <button
                                className="report-modal-close"
                                onClick={() => setReportModal(null)}
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <p className="report-modal-subtitle">
                            Report message from @{reportModal.senderUsername}
                        </p>

                        <div className="report-reasons">
                            {REPORT_REASONS.map((reason) => (
                                <label key={reason.value} className="report-reason-option">
                                    <input
                                        type="radio"
                                        name="reportReason"
                                        value={reason.value}
                                        checked={selectedReason === reason.value}
                                        onChange={(e) => setSelectedReason(e.target.value)}
                                    />
                                    <span>{reason.label}</span>
                                </label>
                            ))}
                        </div>

                        <textarea
                            className="report-note-input"
                            placeholder="Additional details (optional)"
                            value={reportNote}
                            onChange={(e) => setReportNote(e.target.value)}
                            rows={3}
                        />

                        <button
                            className="report-submit-btn"
                            onClick={handleSubmitReport}
                            disabled={!selectedReason || submitting}
                        >
                            {submitting ? 'Submitting...' : 'Submit Report'}
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
