import { useState, useEffect, useRef } from 'react';
import { messagesAPI } from '../../services/api';
import MessageList from './MessageList';
import MessageInput from './MessageInput';
import { ProfileLink } from '../AppLink';
import '../../styles/Messages.css';

export default function ConversationView({ conversation, currentUser, onBack, onMessageSent }) {
    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [isScrolledToBottom, setIsScrolledToBottom] = useState(false);
    const [replyingTo, setReplyingTo] = useState(null);
    const messagesEndRef = useRef(null);
    const messagesContainerRef = useRef(null);
    const messageRefs = useRef({});
    const isInitialLoad = useRef(true);

    // `lastSeenId` is the highest message id we already have locally. Delta polls
    // send it as `?since=` so the server only returns messages we haven't seen —
    // instead of resending the entire conversation every 3 seconds.
    const lastSeenIdRef = useRef(0);

    useEffect(() => {
        isInitialLoad.current = true;
        setIsScrolledToBottom(false);
        setReplyingTo(null);
        messageRefs.current = {};
        lastSeenIdRef.current = 0;
        loadMessages();

        // Poll for new messages every 3 seconds.
        const pollInterval = setInterval(pollForNewMessages, 3000);
        return () => clearInterval(pollInterval);
    }, [conversation.id]);

    useEffect(() => {
        if (loading || messages.length === 0) return;

        // Use instant scroll for initial load, smooth for subsequent updates
        if (isInitialLoad.current) {
            // Use multiple timeouts to ensure DOM has fully rendered and layout is complete
            let timer2;
            const timer1 = setTimeout(() => {
                scrollToBottomInstant();
                timer2 = setTimeout(() => {
                    // Double-check scroll position after a brief delay
                    if (messagesContainerRef.current) {
                        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
                    }
                    setIsScrolledToBottom(true);
                    isInitialLoad.current = false;
                }, 10);
            }, 0);
            return () => {
                clearTimeout(timer1);
                if (timer2) clearTimeout(timer2);
            };
        } else {
            scrollToBottom();
        }
    }, [messages, loading]);

    // Update lastSeenIdRef whenever the message list grows so the next poll's
    // `since` is correct.
    const rememberLastSeen = (msgs) => {
        if (!msgs.length) return;
        const maxId = msgs.reduce((acc, m) => (m.id > acc ? m.id : acc), lastSeenIdRef.current);
        lastSeenIdRef.current = maxId;
    };

    const loadMessages = async () => {
        try {
            setLoading(true);
            setIsScrolledToBottom(false);
            // Initial load — no since param.
            const data = await messagesAPI.getConversationMessages(conversation.id);
            const list = data.messages || [];
            setMessages(list);
            rememberLastSeen(list);
            markConversationReadIfNeeded(list);
        } catch (err) {
            setError('Failed to load messages');
            console.error('Error loading messages:', err);
        } finally {
            setLoading(false);
        }
    };

    // Delta poll — only asks for messages newer than the last one we have.
    const pollForNewMessages = async () => {
        try {
            const since = lastSeenIdRef.current || null;
            const data = await messagesAPI.getConversationMessages(conversation.id, since);
            const incoming = data.messages || [];
            if (incoming.length === 0) return;

            // Append; the endpoint already filtered by id > since.
            setMessages((prev) => {
                // Guard against a race where two polls overlap and return the same id.
                const seen = new Set(prev.map((m) => m.id));
                const additions = incoming.filter((m) => !seen.has(m.id));
                if (!additions.length) return prev;
                return [...prev, ...additions];
            });
            rememberLastSeen(incoming);
            markConversationReadIfNeeded(incoming);
        } catch (err) {
            console.error('Error polling messages:', err);
        }
    };

    // If the batch we just received includes any unread from someone else,
    // fire a single batch mark-read for the whole conversation.
    const markConversationReadIfNeeded = async (batch) => {
        const hasUnreadFromOther = batch.some(
            (m) => m.sender_id !== currentUser.id && !m.read_at
        );
        if (!hasUnreadFromOther) return;
        try {
            await messagesAPI.markConversationRead(conversation.id);
            // Tell BottomNav to drop the Messages badge immediately instead of
            // waiting for its 4s polling tick.
            window.dispatchEvent(new Event('messages-changed'));
        } catch (err) {
            console.error('Error batch marking read:', err);
        }
    };

    const scrollToBottomInstant = () => {
        // Use scrollTop for instant scroll
        if (messagesContainerRef.current) {
            messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        } else if (messagesEndRef.current) {
            messagesEndRef.current.scrollIntoView({ behavior: 'auto' });
        }
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    const handleSendMessage = async (content, attachmentType = 'none', attachmentUrl = null, replyToId = null) => {
        try {
            const data = await messagesAPI.sendMessage(
                conversation.id,
                content,
                attachmentType,
                attachmentUrl,
                replyToId
            );
            setMessages((prev) => [...prev, data.message]);
            // Track this message so the next delta poll skips it.
            if (data.message?.id) rememberLastSeen([data.message]);
            setReplyingTo(null);
            if (onMessageSent) onMessageSent();
        } catch (err) {
            setError('Failed to send message');
            console.error('Error sending message:', err);
            throw err;
        }
    };

    const handleUploadAttachment = async (file) => {
        return messagesAPI.uploadAttachment(file);
    };

    const handleReply = (message) => {
        setReplyingTo(message);
    };

    const handleCancelReply = () => {
        setReplyingTo(null);
    };

    const getOtherParticipant = () => {
        if (conversation.participant1_data.id === currentUser.id) {
            return conversation.participant2_data;
        }
        return conversation.participant1_data;
    };

    const otherParticipant = getOtherParticipant();

    return (
        <div className="conversation-view">
            <div className="conversation-view-header">
                <button className="back-button" onClick={onBack}>
                    ← Back
                </button>
                <ProfileLink
                    username={otherParticipant.username}
                    className="conversation-view-participant"
                    aria-label={`View @${otherParticipant.username}'s profile`}
                >
                    <div className="avatar-placeholder">
                        {otherParticipant.profile_picture ? (
                            <img src={otherParticipant.profile_picture} alt={otherParticipant.username} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                        ) : (
                            otherParticipant.username.charAt(0).toUpperCase()
                        )}
                    </div>
                    <span>{otherParticipant.username}</span>
                </ProfileLink>
            </div>

            <div
                className="conversation-view-messages"
                ref={messagesContainerRef}
                style={{ visibility: !isScrolledToBottom && isInitialLoad.current && !loading ? 'hidden' : 'visible' }}
            >
                {loading ? (
                    <div className="messages-loading">Loading messages...</div>
                ) : error ? (
                    <div className="messages-error">{error}</div>
                ) : (
                    <>
                        <MessageList
                            messages={messages}
                            currentUser={currentUser}
                            onReply={handleReply}
                            onMessageDeleted={(id) => setMessages((prev) => prev.filter((m) => m.id !== id))}
                            messageRefs={messageRefs}
                        />
                        <div ref={messagesEndRef} />
                    </>
                )}
            </div>

            <MessageInput
                onSendMessage={handleSendMessage}
                onUploadAttachment={handleUploadAttachment}
                replyingTo={replyingTo}
                onCancelReply={handleCancelReply}
            />
        </div>
    );
}
