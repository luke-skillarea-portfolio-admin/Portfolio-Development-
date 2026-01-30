import { useState, useRef } from 'react';
import { messageReportsAPI } from '../../services/api';
import { X } from 'lucide-react';
import '../../styles/Messages.css';

const REPORT_REASONS = [
    { value: 'spam', label: 'Spam or misleading' },
    { value: 'harassment', label: 'Harassment or bullying' },
    { value: 'inappropriate', label: 'Inappropriate content' },
    { value: 'violence', label: 'Violence or dangerous acts' },
    { value: 'hate_speech', label: 'Hate speech' },
    { value: 'other', label: 'Other' },
];

const LONG_PRESS_DURATION = 500;

export default function MessageList({ messages, currentUser }) {
    const [expandedMedia, setExpandedMedia] = useState(null);
    const [reportModal, setReportModal] = useState(null); 
    const [selectedReason, setSelectedReason] = useState('');
    const [reportNote, setReportNote] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const longPressTimer = useRef(null);
    const longPressTriggered = useRef(false);

    const formatTime = (dateString) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        const hours = date.getHours();
        const minutes = date.getMinutes();
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const displayHours = hours % 12 || 12;
        return `${displayHours}:${minutes.toString().padStart(2, '0')} ${ampm}`;
    };

    const handleLongPressStart = (message) => {
        // Can't report your own messages
        if (message.sender_id === currentUser.id) return;

        longPressTriggered.current = false;
        longPressTimer.current = setTimeout(() => {
            longPressTriggered.current = true;
            setReportModal({
                messageId: message.id,
                senderUsername: message.sender_username,
            });
            setSelectedReason('');
            setReportNote('');
        }, LONG_PRESS_DURATION);
    };

    const handleLongPressEnd = () => {
        if (longPressTimer.current) {
            clearTimeout(longPressTimer.current);
            longPressTimer.current = null;
        }
    };

    const handleContextMenu = (e, message) => {
        if (message.sender_id !== currentUser.id) {
            e.preventDefault();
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

                    return (
                        <div
                            key={message.id}
                            className={`message-item ${isOwnMessage ? 'own-message' : 'other-message'}`}
                            onTouchStart={() => handleLongPressStart(message)}
                            onTouchEnd={handleLongPressEnd}
                            onTouchCancel={handleLongPressEnd}
                            onMouseDown={() => handleLongPressStart(message)}
                            onMouseUp={handleLongPressEnd}
                            onMouseLeave={handleLongPressEnd}
                            onContextMenu={(e) => handleContextMenu(e, message)}
                        >
                            <div className="message-content">
                                {/* Attachment */}
                                {hasAttachment && message.attachment_url && (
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
