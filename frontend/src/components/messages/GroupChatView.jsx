import { useState, useEffect, useRef } from 'react';
import { groupsAPI, messagesAPI, messageReportsAPI } from '../../services/api';
import { ArrowLeft, Send, Settings, Users, Link, UserPlus, LogOut, Image, X, Loader } from 'lucide-react';
import MediaCaptionModal from './MediaCaptionModal';
import MessageActionsMenu from './MessageActionsMenu';
import ConfirmDialog from '../ConfirmDialog';
import { ProfileLink } from '../AppLink';
import { MoreVertical } from 'lucide-react';
import '../../styles/Messages.css';

const REPORT_REASONS = [
    { value: 'inappropriate', label: 'Inappropriate Message' },
    { value: 'bullying', label: 'Bullying and Harassment' },
    { value: 'fraudulent', label: 'Fraudulent Activity' },
    { value: 'impersonation', label: 'Impersonation' },
];

const LONG_PRESS_DURATION = 500;
const MAX_ATTACHMENT_SIZE_MB = 300;
const MAX_ATTACHMENT_SIZE_BYTES = MAX_ATTACHMENT_SIZE_MB * 1024 * 1024; // 300MB
const MAX_MEDIA_PER_BATCH = 30;

const kindOfFile = (file) => {
    const t = (file?.type || '').toLowerCase();
    if (t.startsWith('image/')) return 'photo';
    if (t.startsWith('video/')) return 'video';
    if (t.startsWith('audio/')) return 'audio';
    return null;
};

export default function GroupChatView({ group, currentUser, onBack, onManageGroup }) {
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [showOptions, setShowOptions] = useState(false);
    const [copySuccess, setCopySuccess] = useState(false);
    const [attachment, setAttachment] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [pendingBatch, setPendingBatch] = useState(null);
    const [expandedMedia, setExpandedMedia] = useState(null);
    // Anchored actions menu: { message, anchorRect } while open.
    const [actionMenu, setActionMenu] = useState(null);
    // Themed delete confirm — mirrors the DM flow.
    const [deletePrompt, setDeletePrompt] = useState(null);
    const [deletingMsg, setDeletingMsg] = useState(false);
    const [reportModal, setReportModal] = useState({ show: false, message: null });
    const [selectedReason, setSelectedReason] = useState('');
    const [reportNote, setReportNote] = useState('');
    const [submittingReport, setSubmittingReport] = useState(false);
    const [replyingTo, setReplyingTo] = useState(null);
    const messagesEndRef = useRef(null);
    const messageRefs = useRef({});
    const inputRef = useRef(null);
    const fileInputRef = useRef(null);

    const isAdmin = group.my_role === 'admin';

    useEffect(() => {
        messageRefs.current = {};
        loadMessages();
        const interval = setInterval(loadMessages, 5000); // Poll every 5 seconds
        return () => clearInterval(interval);
    }, [group.id]);

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    const loadMessages = async () => {
        try {
            const data = await groupsAPI.getGroupMessages(group.id);
            setMessages(data.messages || []);
        } catch (err) {
            console.error('Error loading group messages:', err);
        } finally {
            setLoading(false);
        }
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    const scrollToMessage = (messageId) => {
        if (messageRefs.current[messageId]) {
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

    const handleSend = async (e) => {
        e.preventDefault();
        const hasContent = newMessage.trim().length > 0;
        const hasAttachment = attachment?.url;

        if ((!hasContent && !hasAttachment) || sending) return;

        setSending(true);
        try {
            await groupsAPI.sendGroupMessage(
                group.id,
                newMessage.trim(),
                attachment?.type || 'none',
                attachment?.url || null,
                replyingTo?.id || null
            );
            setNewMessage('');
            setAttachment(null);
            setReplyingTo(null);
            await loadMessages();
            inputRef.current?.focus();
        } catch (err) {
            console.error('Error sending message:', err);
        } finally {
            setSending(false);
        }
    };

    const handleFileSelect = async (e) => {
        const picked = Array.from(e.target.files || []);
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (!picked.length) return;

        const oversize = picked.find((f) => f.size > MAX_ATTACHMENT_SIZE_BYTES);
        if (oversize) {
            const sz = (oversize.size / (1024 * 1024)).toFixed(1);
            alert(`"${oversize.name}" is ${sz} MB. Max upload size is ${MAX_ATTACHMENT_SIZE_MB} MB.`);
            return;
        }
        const bad = picked.find((f) => !kindOfFile(f));
        if (bad) {
            alert(`"${bad.name}" is not a supported format. Only images, videos, and audio are allowed.`);
            return;
        }
        if (picked.length > MAX_MEDIA_PER_BATCH) {
            alert(`You can attach at most ${MAX_MEDIA_PER_BATCH} media at once.`);
            return;
        }

        // Multi-file → caption modal
        if (picked.length > 1) {
            setPendingBatch(picked);
            return;
        }

        // Single file → inline preview + upload
        const file = picked[0];
        const attachmentType = kindOfFile(file);
        const preview = URL.createObjectURL(file);
        setAttachment({ type: attachmentType, file, preview, url: null });

        setUploading(true);
        try {
            const result = await messagesAPI.uploadAttachment(file);
            setAttachment((prev) => ({ ...prev, url: result.attachment_url }));
        } catch (err) {
            console.error('Failed to upload attachment:', err);
            alert('Failed to upload file. Please try again.');
            setAttachment(null);
        } finally {
            setUploading(false);
        }
    };

    const handleBatchSend = async (items) => {
        if (!items.length) { setPendingBatch(null); return; }
        try {
            for (let i = 0; i < items.length; i++) {
                const { file, caption } = items[i];
                const type = kindOfFile(file);
                const uploadRes = await messagesAPI.uploadAttachment(file);
                await groupsAPI.sendGroupMessage(
                    group.id,
                    (caption || '').trim(),
                    type || 'none',
                    uploadRes.attachment_url,
                    i === 0 ? (replyingTo?.id || null) : null,
                );
            }
            setReplyingTo(null);
            await loadMessages();
        } catch (err) {
            console.error('Batch media send failed:', err);
            alert('Some media failed to send. Please try again.');
        } finally {
            setPendingBatch(null);
        }
    };

    const handleRemoveAttachment = () => {
        if (attachment?.preview) {
            URL.revokeObjectURL(attachment.preview);
        }
        setAttachment(null);
    };

    const handleCopyInviteLink = async () => {
        try {
            const data = await groupsAPI.getInviteLink(group.id);
            const fullLink = `${window.location.origin}${data.invite_link}`;
            await navigator.clipboard.writeText(fullLink);
            setCopySuccess(true);
            setTimeout(() => setCopySuccess(false), 2000);
        } catch (err) {
            console.error('Error getting invite link:', err);
            alert(err.message || 'Failed to get invite link');
        }
    };

    const handleLeaveGroup = async () => {
        if (!confirm('Are you sure you want to leave this group?')) return;

        try {
            await groupsAPI.leaveGroup(group.id);
            onBack();
        } catch (err) {
            alert(err.message || 'Failed to leave group');
        }
    };

    // Anchored actions menu — triggered by the three-dots icon on each message.
    const openActionMenu = (msg, iconEl) => {
        const rect = iconEl?.getBoundingClientRect();
        if (!rect) return;
        setActionMenu({ message: msg, anchorRect: rect });
    };
    const canCopyMessage = (m) => !!(m?.content && m.content.trim());
    const handleCopy = async (message) => {
        try {
            await navigator.clipboard.writeText(message.content || '');
        } catch {
            const ta = document.createElement('textarea');
            ta.value = message.content || '';
            ta.style.position = 'fixed'; ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch { /* noop */ }
            document.body.removeChild(ta);
        }
    };
    const handleReportSelected = (message) => {
        setReportModal({ show: true, message });
        setSelectedReason('');
        setReportNote('');
    };
    const handleDeleteSelected = (message) => {
        setDeletePrompt({ message });
    };

    const performDeleteMessage = async () => {
        if (!deletePrompt) return;
        setDeletingMsg(true);
        try {
            await groupsAPI.deleteGroupMessage(group.id, deletePrompt.message.id);
            setMessages((prev) => prev.filter((m) => m.id !== deletePrompt.message.id));
            setDeletePrompt(null);
        } catch (err) {
            alert(err?.message || 'Failed to delete message.');
        } finally {
            setDeletingMsg(false);
        }
    };

    const handleSubmitReport = async () => {
        if (!selectedReason || !reportModal.message) return;

        setSubmittingReport(true);
        try {
            await messageReportsAPI.submitGroupReport(
                reportModal.message.id,
                selectedReason,
                reportNote || null
            );
            alert('Report submitted successfully. Our team will review it.');
            setReportModal({ show: false, message: null });
            setSelectedReason('');
            setReportNote('');
        } catch (err) {
            alert(err.message || 'Failed to submit report');
        } finally {
            setSubmittingReport(false);
        }
    };

    const formatTime = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const formatDate = (dateString) => {
        const date = new Date(dateString);
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);

        if (date.toDateString() === today.toDateString()) return 'Today';
        if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
        return date.toLocaleDateString();
    };

    // Group messages by date
    const groupedMessages = messages.reduce((acc, msg) => {
        const dateKey = formatDate(msg.created_at);
        if (!acc[dateKey]) acc[dateKey] = [];
        acc[dateKey].push(msg);
        return acc;
    }, {});

    return (
        <div className="conversation-view">
            {pendingBatch && (
                <MediaCaptionModal
                    files={pendingBatch}
                    onCancel={() => setPendingBatch(null)}
                    onSend={handleBatchSend}
                />
            )}
            <div className="conversation-header">
                <button className="back-button" onClick={onBack}>
                    <ArrowLeft size={20} />
                </button>
                <div className="conversation-header-info">
                    <div className="conversation-header-avatar group-avatar">
                        <Users size={18} />
                    </div>
                    <div className="conversation-header-details">
                        <span className="conversation-header-name">{group.name}</span>
                        <span className="conversation-header-status">{group.member_count} members</span>
                    </div>
                </div>
                <button
                    className="conversation-options-btn"
                    onClick={() => setShowOptions(!showOptions)}
                >
                    <Settings size={20} />
                </button>
            </div>

            {/* Options dropdown */}
            {showOptions && (
                <div className="group-options-dropdown">
                    {isAdmin && (
                        <>
                            <button onClick={handleCopyInviteLink}>
                                <Link size={16} />
                                <span>{copySuccess ? 'Link Copied!' : 'Copy Invite Link'}</span>
                            </button>
                            <button onClick={() => { setShowOptions(false); onManageGroup(group); }}>
                                <UserPlus size={16} />
                                <span>Manage Members</span>
                            </button>
                        </>
                    )}
                    <button className="leave-group-btn" onClick={handleLeaveGroup}>
                        <LogOut size={16} />
                        <span>Leave Group</span>
                    </button>
                </div>
            )}

            <div className="messages-container">
                {loading ? (
                    <div className="messages-loading">Loading messages...</div>
                ) : messages.length === 0 ? (
                    <div className="messages-empty">
                        <p>No messages yet. Start the conversation!</p>
                    </div>
                ) : (
                    Object.entries(groupedMessages).map(([date, dateMessages]) => (
                        <div key={date}>
                            <div className="message-date-divider">
                                <span>{date}</span>
                            </div>
                            {dateMessages.map((msg, index) => {
                                const isOwnMessage = msg.sender === currentUser.id;
                                const showAvatar = !isOwnMessage &&
                                    (index === 0 || dateMessages[index - 1]?.sender !== msg.sender);
                                const showName = !isOwnMessage &&
                                    (index === 0 || dateMessages[index - 1]?.sender !== msg.sender);
                                const hasAttachment = msg.attachment_type && msg.attachment_type !== 'none';
                                const replyData = msg.reply_to_data;

                                return (
                                    <div
                                        key={msg.id}
                                        ref={(el) => { messageRefs.current[msg.id] = el; }}
                                        className={`message ${isOwnMessage ? 'message-sent' : 'message-received'} ${!isOwnMessage ? 'message-with-avatar' : ''}`}
                                    >
                                        {!isOwnMessage && (
                                            <div className={`message-avatar-container ${!showAvatar ? 'avatar-placeholder' : ''}`}>
                                                {showAvatar && (
                                                    <ProfileLink username={msg.sender_data?.username} aria-label={`View @${msg.sender_data?.username}'s profile`}>
                                                        <div className="message-avatar">
                                                            {msg.sender_data?.profile_picture ? (
                                                                <img src={msg.sender_data.profile_picture} alt={msg.sender_data.username} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                                                            ) : (
                                                                msg.sender_data?.username?.charAt(0).toUpperCase()
                                                            )}
                                                        </div>
                                                    </ProfileLink>
                                                )}
                                            </div>
                                        )}
                                        <div className="message-content-wrapper">
                                            {showName && (
                                                <ProfileLink username={msg.sender_data?.username} className="message-sender-name">
                                                    {msg.sender_data?.username}
                                                </ProfileLink>
                                            )}
                                            <div className="message-bubble" style={{ position: 'relative' }}>
                                                <div
                                                    type="button"
                                                    className="message-actions-trigger"
                                                    aria-label="Message actions"
                                                    onClick={(e) => { e.stopPropagation(); openActionMenu(msg, e.currentTarget); }}
                                                >
                                                    <MoreVertical size={14} />
                                                </div>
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
                                                {hasAttachment && msg.attachment_url && (
                                                    msg.attachment_type === 'audio' ? (
                                                        <div
                                                            className="message-attachment message-attachment--audio"
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            <audio
                                                                src={msg.attachment_url}
                                                                controls
                                                                preload="metadata"
                                                                style={{ width: '100%', minWidth: '220px' }}
                                                            />
                                                        </div>
                                                    ) : (
                                                        <div
                                                            className="message-attachment"
                                                            onClick={() => setExpandedMedia({
                                                                type: msg.attachment_type,
                                                                url: msg.attachment_url
                                                            })}
                                                        >
                                                            {msg.attachment_type === 'photo' ? (
                                                                <img
                                                                    src={msg.attachment_url}
                                                                    alt="Photo"
                                                                    className="message-attachment-image"
                                                                />
                                                            ) : (
                                                                <video
                                                                    src={msg.attachment_url}
                                                                    className="message-attachment-video"
                                                                    preload="metadata"
                                                                />
                                                            )}
                                                            {msg.attachment_type === 'video' && (
                                                                <div className="message-attachment-play">▶</div>
                                                            )}
                                                        </div>
                                                    )
                                                )}
                                                {msg.content && (
                                                    <p className="message-content">{msg.content}</p>
                                                )}
                                                <span className="message-time">{formatTime(msg.created_at)}</span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ))
                )}
                <div ref={messagesEndRef} />
            </div>

            <form className="message-input-form" onSubmit={handleSend}>
                {/* Reply Preview */}
                {replyingTo && (
                    <div className="reply-input-preview">
                        <div className="reply-input-bar"></div>
                        <div className="reply-input-content">
                            <span className="reply-input-label">Replying to @{replyingTo.sender_data?.username}</span>
                            <span className="reply-input-text">
                                {replyingTo.attachment_type && replyingTo.attachment_type !== 'none'
                                    ? `[${replyingTo.attachment_type === 'photo' ? 'Photo' : replyingTo.attachment_type === 'video' ? 'Video' : 'Audio'}]`
                                    : ''}
                                {replyingTo.content ? ` ${replyingTo.content.substring(0, 50)}${replyingTo.content.length > 50 ? '...' : ''}` : ''}
                            </span>
                        </div>
                        <button
                            type="button"
                            className="reply-input-cancel"
                            onClick={() => setReplyingTo(null)}
                        >
                            <X size={18} />
                        </button>
                    </div>
                )}

                {/* Attachment Preview */}
                {attachment && (
                    <div className="attachment-preview">
                        <div className="attachment-preview-content">
                            {attachment.type === 'photo' && (
                                <img src={attachment.preview} alt="Attachment" />
                            )}
                            {attachment.type === 'video' && (
                                <video src={attachment.preview} />
                            )}
                            {attachment.type === 'audio' && (
                                <audio src={attachment.preview} controls style={{ width: '100%' }} />
                            )}
                            {uploading && (
                                <div className="attachment-uploading">
                                    <Loader className="spin" size={24} />
                                </div>
                            )}
                        </div>
                        <button
                            type="button"
                            className="attachment-remove"
                            onClick={handleRemoveAttachment}
                            disabled={sending}
                        >
                            <X size={16} />
                        </button>
                    </div>
                )}

                <div className="message-input-container">
                    <button
                        type="button"
                        className="message-attach-button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={sending || uploading}
                        title="Attach photo or video"
                    >
                        <Image size={20} />
                    </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,video/*,audio/*"
                        multiple
                        onChange={handleFileSelect}
                        style={{ display: 'none' }}
                    />
                    <textarea
                        ref={inputRef}
                        placeholder="Type a message..."
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        disabled={sending}
                        className="message-input"
                        rows={1}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSend(e);
                            }
                        }}
                    />
                    <button
                        type="submit"
                        disabled={(!newMessage.trim() && !attachment?.url) || sending || uploading}
                        className="message-send-button"
                    >
                        <Send size={20} />
                    </button>
                </div>
            </form>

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
                    isOwnMessage={actionMenu.message.sender === currentUser.id}
                    canCopy={canCopyMessage(actionMenu.message)}
                    onReply={() => { setReplyingTo(actionMenu.message); inputRef.current?.focus(); }}
                    onCopy={() => handleCopy(actionMenu.message)}
                    onReport={() => handleReportSelected(actionMenu.message)}
                    onDelete={() => handleDeleteSelected(actionMenu.message)}
                    onClose={() => setActionMenu(null)}
                />
            )}

            {/* Themed delete confirm - replaces the native browser popup. */}
            <ConfirmDialog
                open={!!deletePrompt}
                title="Delete this message?"
                message="This can't be undone."
                confirmLabel="Delete"
                busy={deletingMsg}
                onConfirm={performDeleteMessage}
                onCancel={() => setDeletePrompt(null)}
            />

            {/* Report Modal */}
            {reportModal.show && (
                <div className="report-modal-overlay" onClick={() => setReportModal({ show: false, message: null })}>
                    <div className="report-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="report-modal-header">
                            <h3>Report Message</h3>
                            <button
                                className="report-modal-close"
                                onClick={() => setReportModal({ show: false, message: null })}
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <div className="report-modal-body">
                            <p className="report-modal-subtitle">Why are you reporting this message?</p>
                            <div className="report-reasons">
                                {REPORT_REASONS.map((reason) => (
                                    <label key={reason.value} className="report-reason-option">
                                        <input
                                            type="radio"
                                            name="report-reason"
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
                                disabled={!selectedReason || submittingReport}
                            >
                                {submittingReport ? 'Submitting...' : 'Submit Report'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
