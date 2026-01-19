import { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { messagesAPI } from '../services/api';
import ConversationList from '../components/messages/ConversationList';
import ConversationView from '../components/messages/ConversationView';
import NewMessageView from '../components/messages/NewMessageView';
import BottomNav from '../components/layout/BottomNav';
import '../styles/Messages.css';

export default function Messages({ onNavigateToFeed, onNavigate }) {
    const { user } = useAuth();
    const [conversations, setConversations] = useState([]);
    const [selectedConversation, setSelectedConversation] = useState(null);
    const [showNewMessage, setShowNewMessage] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        loadConversations();
    }, []);

    const loadConversations = async () => {
        try {
            setLoading(true);
            const data = await messagesAPI.getConversations();
            setConversations(data.conversations || []);
        } catch (err) {
            setError('Failed to load conversations');
            console.error('Error loading conversations:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleSelectConversation = (conversation) => {
        setSelectedConversation(conversation);
    };

    const handleBackToList = () => {
        setSelectedConversation(null);
        loadConversations(); // Refresh to update unread counts
    };

    const handleNewMessage = () => {
        setShowNewMessage(true);
        setSelectedConversation(null);
    };

    const handleStartConversation = async (participantId) => {
        try {
            const data = await messagesAPI.createOrGetConversation(participantId);
            setSelectedConversation(data.conversation);
            setShowNewMessage(false);
            loadConversations(); // Refresh conversations list
        } catch (err) {
            setError('Failed to start conversation');
            console.error('Error starting conversation:', err);
        }
    };

    const handleBackFromNewMessage = () => {
        setShowNewMessage(false);
    };

    if (showNewMessage) {
        return (
            <div className="appShell">
                <div className="messages-page">
                    <div className="messages-top-bar">
                        <button className="back-to-feed-button" onClick={handleBackFromNewMessage}>
                            ← Back
                        </button>
                    </div>
                    <NewMessageView
                        currentUser={user}
                        onSelectUser={handleStartConversation}
                    />
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    if (selectedConversation) {
        return (
            <div className="appShell">
                <div className="messages-page">
                    <ConversationView
                        conversation={selectedConversation}
                        currentUser={user}
                        onBack={handleBackToList}
                        onMessageSent={loadConversations}
                    />
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    return (
        <div className="appShell">
            <div className="messages-page">
                <div className="messages-top-bar">
                    <button className="back-to-feed-button" onClick={onNavigateToFeed}>
                        ← Back to Feed
                    </button>
                </div>
                <div className="messages-header">
                    <h1>Messages</h1>
                </div>
                {loading ? (
                    <div className="messages-loading">Loading conversations...</div>
                ) : error ? (
                    <div className="messages-error">{error}</div>
                ) : (
                    <ConversationList
                        conversations={conversations}
                        currentUser={user}
                        onSelectConversation={handleSelectConversation}
                        onNewMessage={handleNewMessage}
                    />
                )}
                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
