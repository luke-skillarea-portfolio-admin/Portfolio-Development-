import { useState, useRef } from 'react';
import { ArrowUp, Image, X, Loader } from 'lucide-react';
import MediaCaptionModal from './MediaCaptionModal';
import '../../styles/Messages.css';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_ATTACHMENT_SIZE_MB = 300;
const MAX_ATTACHMENT_SIZE_BYTES = MAX_ATTACHMENT_SIZE_MB * 1024 * 1024; // 300MB
const MAX_MEDIA_PER_BATCH = 30;

export default function MessageInput({ onSendMessage, onUploadAttachment, replyingTo, onCancelReply }) {
    const [content, setContent] = useState('');
    const [sending, setSending] = useState(false);
    const [attachment, setAttachment] = useState(null);
    const [uploading, setUploading] = useState(false);
    // When the user picks multiple files, we open the caption modal instead of
    // the inline preview flow.
    const [pendingBatch, setPendingBatch] = useState(null);
    const fileInputRef = useRef(null);

    const kindOf = (file) => {
        const t = (file?.type || '').toLowerCase();
        if (t.startsWith('image/')) return 'photo';
        if (t.startsWith('video/')) return 'video';
        if (t.startsWith('audio/')) return 'audio';
        return null;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const hasContent = content.trim().length > 0;
        const hasAttachment = attachment?.url;

        if ((!hasContent && !hasAttachment) || content.length > MAX_MESSAGE_LENGTH || sending) {
            return;
        }

        setSending(true);
        try {
            await onSendMessage(
                content.trim(),
                attachment?.type || 'none',
                attachment?.url || null,
                replyingTo?.id || null
            );
            setContent('');
            setAttachment(null);
            // Reply is cleared by parent after successful send
        } catch (err) {
            // Error handling is done in parent
        } finally {
            setSending(false);
        }
    };

    const handleFileSelect = async (e) => {
        const picked = Array.from(e.target.files || []);
        // Always reset the input so the same files can be picked again after cancel.
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (!picked.length) return;

        // Validate every file up front so we don't half-open a batch.
        const oversize = picked.find((f) => f.size > MAX_ATTACHMENT_SIZE_BYTES);
        if (oversize) {
            const sz = (oversize.size / (1024 * 1024)).toFixed(1);
            alert(`"${oversize.name}" is ${sz} MB. Max upload size is ${MAX_ATTACHMENT_SIZE_MB} MB.`);
            return;
        }
        const bad = picked.find((f) => !kindOf(f));
        if (bad) {
            alert(`"${bad.name}" is not a supported format. Only images, videos, and audio are allowed.`);
            return;
        }
        if (picked.length > MAX_MEDIA_PER_BATCH) {
            alert(`You can attach at most ${MAX_MEDIA_PER_BATCH} media at once.`);
            return;
        }

        // Multi-file → open the caption modal
        if (picked.length > 1) {
            setPendingBatch(picked);
            return;
        }

        // Single file → existing inline preview + textarea flow
        const file = picked[0];
        const attachmentType = kindOf(file);
        const preview = URL.createObjectURL(file);
        setAttachment({ type: attachmentType, file, preview, url: null });

        if (onUploadAttachment) {
            setUploading(true);
            try {
                const result = await onUploadAttachment(file);
                setAttachment((prev) => ({ ...prev, url: result.attachment_url }));
            } catch (err) {
                console.error('Failed to upload attachment:', err);
                alert('Failed to upload file. Please try again.');
                setAttachment(null);
            } finally {
                setUploading(false);
            }
        }
    };

    // Modal completion: upload each file, then send a message per item.
    // Reply context (if any) is attached only to the FIRST message so the
    // thread makes sense.
    const handleBatchSend = async (items) => {
        if (!items.length) { setPendingBatch(null); return; }
        try {
            for (let i = 0; i < items.length; i++) {
                const { file, caption } = items[i];
                const type = kindOf(file);
                let url = null;
                if (onUploadAttachment) {
                    const result = await onUploadAttachment(file);
                    url = result.attachment_url;
                }
                await onSendMessage(
                    (caption || '').trim(),
                    type || 'none',
                    url,
                    i === 0 ? (replyingTo?.id || null) : null,
                );
            }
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

    const canSend = ((content.trim().length > 0 || attachment?.url) &&
                     content.length <= MAX_MESSAGE_LENGTH &&
                     !sending &&
                     !uploading);

    return (
        <>
        {pendingBatch && (
            <MediaCaptionModal
                files={pendingBatch}
                onCancel={() => setPendingBatch(null)}
                onSend={handleBatchSend}
            />
        )}
        <form className="message-input-form" onSubmit={handleSubmit}>
            {/* Reply Preview */}
            {replyingTo && (
                <div className="reply-input-preview">
                    <div className="reply-input-bar"></div>
                    <div className="reply-input-content">
                        <span className="reply-input-label">Replying to @{replyingTo.sender_username}</span>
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
                        onClick={onCancelReply}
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
                    title="Attach photo, video, GIF, or audio"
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
                    className="message-input"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Type a message..."
                    rows={1}
                    maxLength={MAX_MESSAGE_LENGTH}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSubmit(e);
                        }
                    }}
                />
                <button
                    type="submit"
                    className="message-send-button"
                    disabled={!canSend}
                    title="Send message"
                >
                    <ArrowUp size={20} />
                </button>
            </div>
        </form>
        </>
    );
}
