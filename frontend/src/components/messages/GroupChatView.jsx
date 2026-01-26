import { useState, useEffect, useRef } from 'react';
import { groupsAPI } from '../../services/api';
import { ArrowLeft, Send, Settings, Users, Link, UserPlus, LogOut } from 'lucide-react';
import '../../styles/Messages.css';

export default function GroupChatView({ group, currentUser, onBack, onManageGroup }) {
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [showOptions, setShowOptions] = useState(false);
    const [copySuccess, setCopySuccess] = useState(false);
    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);

    const isAdmin = group.my_role === 'admin';

    useEffect(() => {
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

    const handleSend = async (e) => {
        e.preventDefault();
        if (!newMessage.trim() || sending) return;

        setSending(true);
        try {
            await groupsAPI.sendGroupMessage(group.id, newMessage.trim());
            setNewMessage('');
            await loadMessages();
            inputRef.current?.focus();
        } catch (err) {
            console.error('Error sending message:', err);
        } finally {
            setSending(false);
        }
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
                                
                                return (
                                    <div
                                        key={msg.id}
                                        className={`message ${isOwnMessage ? 'message-sent' : 'message-received'} ${!isOwnMessage ? 'message-with-avatar' : ''}`}
                                    >
                                        {!isOwnMessage && (
                                            <div className={`message-avatar-container ${!showAvatar ? 'avatar-placeholder' : ''}`}>
                                                {showAvatar && (
                                                    <div className="message-avatar">
                                                        {msg.sender_data?.username?.charAt(0).toUpperCase()}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        <div className="message-content-wrapper">
                                            {showName && (
                                                <span className="message-sender-name">{msg.sender_data?.username}</span>
                                            )}
                                            <div className="message-bubble">
                                                <p className="message-content">{msg.content}</p>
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
                <div className="message-input-container">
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
                        disabled={!newMessage.trim() || sending}
                        className="message-send-button"
                    >
                        <Send size={20} />
                    </button>
                </div>
            </form>
        </div>
    );
}
