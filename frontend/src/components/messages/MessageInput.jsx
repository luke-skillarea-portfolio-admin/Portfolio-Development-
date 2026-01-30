import { useState, useRef } from 'react';
import { ArrowUp, Image, X, Loader } from 'lucide-react';
import '../../styles/Messages.css';

const MAX_MESSAGE_LENGTH = 2000;

export default function MessageInput({ onSendMessage, onUploadAttachment }) {
    const [content, setContent] = useState('');
    const [sending, setSending] = useState(false);
    const [attachment, setAttachment] = useState(null); 
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef(null);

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
                attachment?.url || null
            );
            setContent('');
            setAttachment(null);
        } catch (err) {
            // Error handling is done in parent
        } finally {
            setSending(false);
        }
    };

    const handleFileSelect = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const isImage = file.type.startsWith('image/');
        const isVideo = file.type.startsWith('video/');

        if (!isImage && !isVideo) {
            alert('Only images and videos are allowed');
            return;
        }

        // Create preview
        const preview = URL.createObjectURL(file);
        const attachmentType = isImage ? 'photo' : 'video';

        setAttachment({
            type: attachmentType,
            file,
            preview,
            url: null,
        });

        // Upload file
        if (onUploadAttachment) {
            setUploading(true);
            try {
                const result = await onUploadAttachment(file);
                setAttachment((prev) => ({
                    ...prev,
                    url: result.attachment_url,
                }));
            } catch (err) {
                console.error('Failed to upload attachment:', err);
                alert('Failed to upload file. Please try again.');
                setAttachment(null);
            } finally {
                setUploading(false);
            }
        }

        // Reset file input
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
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
        <form className="message-input-form" onSubmit={handleSubmit}>
            {/* Attachment Preview */}
            {attachment && (
                <div className="attachment-preview">
                    <div className="attachment-preview-content">
                        {attachment.type === 'photo' ? (
                            <img src={attachment.preview} alt="Attachment" />
                        ) : (
                            <video src={attachment.preview} />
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
                    accept="image/*,video/*"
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
    );
}
