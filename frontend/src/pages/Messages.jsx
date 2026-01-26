import { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { messagesAPI, groupsAPI } from '../services/api';
import ConversationList from '../components/messages/ConversationList';
import ConversationView from '../components/messages/ConversationView';
import NewMessageView from '../components/messages/NewMessageView';
import GroupList from '../components/messages/GroupList';
import GroupChatView from '../components/messages/GroupChatView';
import CreateGroupView from '../components/messages/CreateGroupView';
import GroupManageView from '../components/messages/GroupManageView';
import JoinGroupView from '../components/messages/JoinGroupView';
import BottomNav from '../components/layout/BottomNav';
import '../styles/Messages.css';

export default function Messages({ onNavigateToFeed, onNavigate, inviteCode, onClearInviteCode }) {
    const { user } = useAuth();
    const [conversations, setConversations] = useState([]);
    const [groups, setGroups] = useState([]);
    const [selectedConversation, setSelectedConversation] = useState(null);
    const [selectedGroup, setSelectedGroup] = useState(null);
    const [showNewMessage, setShowNewMessage] = useState(false);
    const [showCreateGroup, setShowCreateGroup] = useState(false);
    const [showManageGroup, setShowManageGroup] = useState(null);
    const [showJoinGroup, setShowJoinGroup] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        loadData();
    }, []);

    // Handle invite code from URL
    useEffect(() => {
        if (inviteCode) {
            setShowJoinGroup(true);
        }
    }, [inviteCode]);

    const loadData = async () => {
        try {
            setLoading(true);
            const [convData, groupsData] = await Promise.all([
                messagesAPI.getConversations(),
                groupsAPI.getMyGroups()
            ]);
            setConversations(convData.conversations || []);
            setGroups(groupsData.groups || []);
        } catch (err) {
            setError('Failed to load messages');
            console.error('Error loading data:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleSelectConversation = (conversation) => {
        setSelectedConversation(conversation);
    };

    const handleSelectGroup = (group) => {
        setSelectedGroup(group);
    };

    const handleBackToList = () => {
        setSelectedConversation(null);
        setSelectedGroup(null);
        setShowManageGroup(null);
        loadData();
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
            loadData();
        } catch (err) {
            setError('Failed to start conversation');
            console.error('Error starting conversation:', err);
        }
    };

    const handleBackFromNewMessage = () => {
        setShowNewMessage(false);
    };

    const handleCreateGroup = () => {
        setShowCreateGroup(true);
    };

    const handleGroupCreated = (group) => {
        setShowCreateGroup(false);
        setSelectedGroup(group);
        loadData();
    };

    const handleBackFromCreateGroup = () => {
        setShowCreateGroup(false);
    };

    const handleManageGroup = (group) => {
        setShowManageGroup(group);
        setSelectedGroup(null);
    };

    const handleBackFromManageGroup = () => {
        setShowManageGroup(null);
        loadData();
    };

    const handleJoinGroupBack = () => {
        setShowJoinGroup(false);
        if (onClearInviteCode) onClearInviteCode();
        loadData();
    };

    const handleGroupJoined = () => {
        setShowJoinGroup(false);
        if (onClearInviteCode) onClearInviteCode();
        loadData();
    };

    // Show join group view
    if (showJoinGroup && inviteCode) {
        return (
            <div className="appShell">
                <div className="messages-page">
                    <JoinGroupView
                        inviteCode={inviteCode}
                        onBack={handleJoinGroupBack}
                        onJoined={handleGroupJoined}
                    />
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    // Show create group view
    if (showCreateGroup) {
        return (
            <div className="appShell">
                <div className="messages-page">
                    <CreateGroupView
                        onBack={handleBackFromCreateGroup}
                        onGroupCreated={handleGroupCreated}
                    />
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    // Show manage group view
    if (showManageGroup) {
        return (
            <div className="appShell">
                <div className="messages-page">
                    <GroupManageView
                        group={showManageGroup}
                        currentUser={user}
                        onBack={handleBackFromManageGroup}
                        onGroupUpdated={loadData}
                    />
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    // Show new message view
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

    // Show individual conversation view
    if (selectedConversation) {
        return (
            <div className="appShell">
                <div className="messages-page">
                    <ConversationView
                        conversation={selectedConversation}
                        currentUser={user}
                        onBack={handleBackToList}
                        onMessageSent={loadData}
                    />
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    // Show group chat view
    if (selectedGroup) {
        return (
            <div className="appShell">
                <div className="messages-page">
                    <GroupChatView
                        group={selectedGroup}
                        currentUser={user}
                        onBack={handleBackToList}
                        onManageGroup={handleManageGroup}
                    />
                    <BottomNav onNavigate={onNavigate} />
                </div>
            </div>
        );
    }

    // Main messages list view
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
                    <div className="messages-content">
                        {/* Groups Section */}
                        <GroupList
                            groups={groups}
                            onSelectGroup={handleSelectGroup}
                            onCreateGroup={handleCreateGroup}
                        />
                        
                        {/* Direct Messages Section */}
                        <div className="dm-section">
                            <h3>Direct Messages</h3>
                            <ConversationList
                                conversations={conversations}
                                currentUser={user}
                                onSelectConversation={handleSelectConversation}
                                onNewMessage={handleNewMessage}
                            />
                        </div>
                    </div>
                )}
                <BottomNav onNavigate={onNavigate} />
            </div>
        </div>
    );
}
