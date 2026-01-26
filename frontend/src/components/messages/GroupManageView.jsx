import { useState, useEffect } from 'react';
import { groupsAPI, messagesAPI } from '../../services/api';
import { ArrowLeft, UserPlus, UserMinus, Shield, Link, Check, X, Clock, Search } from 'lucide-react';
import '../../styles/Messages.css';

export default function GroupManageView({ group, currentUser, onBack, onGroupUpdated }) {
    const [groupData, setGroupData] = useState(group);
    const [pendingMembers, setPendingMembers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [copySuccess, setCopySuccess] = useState(false);
    const [actionLoading, setActionLoading] = useState(null);
    
    // Add members state
    const [showAddMembers, setShowAddMembers] = useState(false);
    const [allUsers, setAllUsers] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedUsers, setSelectedUsers] = useState([]);
    const [addingMembers, setAddingMembers] = useState(false);

    useEffect(() => {
        loadGroupData();
    }, [group.id]);

    useEffect(() => {
        if (showAddMembers) {
            loadAllUsers();
        }
    }, [showAddMembers]);

    const loadAllUsers = async () => {
        try {
            const data = await messagesAPI.getUsers();
            setAllUsers(data.users || []);
        } catch (err) {
            console.error('Error loading users:', err);
        }
    };

    const loadGroupData = async () => {
        setLoading(true);
        try {
            const [detailData, pendingData] = await Promise.all([
                groupsAPI.getGroupDetail(group.id),
                groupsAPI.getPendingMembers(group.id)
            ]);
            setGroupData(detailData.group);
            setPendingMembers(pendingData.pending_members || []);
        } catch (err) {
            console.error('Error loading group data:', err);
        } finally {
            setLoading(false);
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
            alert(err.message || 'Failed to get invite link');
        }
    };

    const handleAdmitMember = async (userId) => {
        setActionLoading(`admit-${userId}`);
        try {
            await groupsAPI.admitMember(group.id, userId);
            await loadGroupData();
            if (onGroupUpdated) onGroupUpdated();
        } catch (err) {
            alert(err.message || 'Failed to admit member');
        } finally {
            setActionLoading(null);
        }
    };

    const handleRemoveMember = async (userId, username) => {
        if (!confirm(`Remove ${username} from the group?`)) return;
        
        setActionLoading(`remove-${userId}`);
        try {
            await groupsAPI.removeMember(group.id, userId);
            await loadGroupData();
            if (onGroupUpdated) onGroupUpdated();
        } catch (err) {
            alert(err.message || 'Failed to remove member');
        } finally {
            setActionLoading(null);
        }
    };

    const handleMakeAdmin = async (userId, username) => {
        if (!confirm(`Make ${username} an admin?`)) return;
        
        setActionLoading(`admin-${userId}`);
        try {
            await groupsAPI.makeAdmin(group.id, userId);
            await loadGroupData();
            if (onGroupUpdated) onGroupUpdated();
        } catch (err) {
            alert(err.message || 'Failed to promote member');
        } finally {
            setActionLoading(null);
        }
    };

    const handleRejectMember = async (userId) => {
        setActionLoading(`reject-${userId}`);
        try {
            await groupsAPI.removeMember(group.id, userId);
            await loadGroupData();
        } catch (err) {
            alert(err.message || 'Failed to reject member');
        } finally {
            setActionLoading(null);
        }
    };

    const toggleUserSelection = (userId) => {
        setSelectedUsers(prev => 
            prev.includes(userId) 
                ? prev.filter(id => id !== userId)
                : [...prev, userId]
        );
    };

    const handleAddMembers = async () => {
        if (selectedUsers.length === 0) return;
        
        setAddingMembers(true);
        try {
            const result = await groupsAPI.addMembers(group.id, selectedUsers);
            await loadGroupData();
            setSelectedUsers([]);
            setShowAddMembers(false);
            setSearchQuery('');
            if (onGroupUpdated) onGroupUpdated();
            alert(result.message || 'Members added successfully');
        } catch (err) {
            alert(err.message || 'Failed to add members');
        } finally {
            setAddingMembers(false);
        }
    };

    // Filter users for add members modal
    const memberIds = (groupData.members_data || []).map(m => m.user_data.id);
    const pendingIds = pendingMembers.map(m => m.user_data.id);
    const availableUsers = allUsers.filter(user => 
        !memberIds.includes(user.id) && 
        !pendingIds.includes(user.id) &&
        user.id !== currentUser.id
    );
    const filteredUsers = availableUsers.filter(user =>
        user.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
        user.email.toLowerCase().includes(searchQuery.toLowerCase())
    );

    if (loading) {
        return (
            <div className="group-manage-view">
                <div className="group-manage-header">
                    <button className="back-button" onClick={onBack}>
                        <ArrowLeft size={20} />
                    </button>
                    <h2>Manage Group</h2>
                </div>
                <div className="group-manage-loading">Loading...</div>
            </div>
        );
    }

    const members = groupData.members_data || [];
    const admins = members.filter(m => m.role === 'admin');
    const regularMembers = members.filter(m => m.role === 'member');

    return (
        <div className="group-manage-view">
            <div className="group-manage-header">
                <button className="back-button" onClick={onBack}>
                    <ArrowLeft size={20} />
                </button>
                <h2>Manage Group</h2>
            </div>

            <div className="group-manage-content">
                {/* Add Members Section */}
                <div className="manage-section">
                    <h3>
                        <UserPlus size={18} />
                        Add Members
                    </h3>
                    <button className="invite-link-btn" onClick={() => setShowAddMembers(true)}>
                        <UserPlus size={18} />
                        <span>Add Members Directly</span>
                    </button>
                    <p className="section-note">Add users directly to the group without requiring approval.</p>
                </div>

                {/* Invite Link Section */}
                <div className="manage-section">
                    <h3>Invite Link</h3>
                    <button className="invite-link-btn" onClick={handleCopyInviteLink}>
                        <Link size={18} />
                        <span>{copySuccess ? 'Link Copied!' : 'Copy Invite Link'}</span>
                    </button>
                    <p className="section-note">Share this link to invite new members. They'll need admin approval to join.</p>
                </div>

                {/* Pending Requests Section */}
                {pendingMembers.length > 0 && (
                    <div className="manage-section">
                        <h3>
                            <Clock size={18} />
                            Pending Requests ({pendingMembers.length})
                        </h3>
                        <div className="members-list">
                            {pendingMembers.map((member) => (
                                <div key={member.id} className="member-item pending-member">
                                    <div className="member-avatar">
                                        {member.user_data.username.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="member-info">
                                        <span className="member-name">{member.user_data.username}</span>
                                        <span className="member-email">{member.user_data.email}</span>
                                    </div>
                                    <div className="member-actions">
                                        <button
                                            className="action-btn admit-btn"
                                            onClick={() => handleAdmitMember(member.user_data.id)}
                                            disabled={actionLoading === `admit-${member.user_data.id}`}
                                            title="Admit"
                                        >
                                            <Check size={16} />
                                        </button>
                                        <button
                                            className="action-btn reject-btn"
                                            onClick={() => handleRejectMember(member.user_data.id)}
                                            disabled={actionLoading === `reject-${member.user_data.id}`}
                                            title="Reject"
                                        >
                                            <X size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Admins Section */}
                <div className="manage-section">
                    <h3>
                        <Shield size={18} />
                        Admins ({admins.length})
                    </h3>
                    <div className="members-list">
                        {admins.map((member) => (
                            <div key={member.id} className="member-item">
                                <div className="member-avatar admin-avatar">
                                    {member.user_data.username.charAt(0).toUpperCase()}
                                </div>
                                <div className="member-info">
                                    <span className="member-name">
                                        {member.user_data.username}
                                        {member.user_data.id === currentUser.id && ' (You)'}
                                    </span>
                                    <span className="member-role">Admin</span>
                                </div>
                                {member.user_data.id !== currentUser.id && admins.length > 1 && (
                                    <div className="member-actions">
                                        <button
                                            className="action-btn remove-btn"
                                            onClick={() => handleRemoveMember(member.user_data.id, member.user_data.username)}
                                            disabled={actionLoading === `remove-${member.user_data.id}`}
                                            title="Remove"
                                        >
                                            <UserMinus size={16} />
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Members Section */}
                <div className="manage-section">
                    <h3>Members ({regularMembers.length})</h3>
                    {regularMembers.length === 0 ? (
                        <p className="no-members">No regular members yet</p>
                    ) : (
                        <div className="members-list">
                            {regularMembers.map((member) => (
                                <div key={member.id} className="member-item">
                                    <div className="member-avatar">
                                        {member.user_data.username.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="member-info">
                                        <span className="member-name">{member.user_data.username}</span>
                                        <span className="member-email">{member.user_data.email}</span>
                                    </div>
                                    <div className="member-actions">
                                        <button
                                            className="action-btn promote-btn"
                                            onClick={() => handleMakeAdmin(member.user_data.id, member.user_data.username)}
                                            disabled={actionLoading === `admin-${member.user_data.id}`}
                                            title="Make Admin"
                                        >
                                            <Shield size={16} />
                                        </button>
                                        <button
                                            className="action-btn remove-btn"
                                            onClick={() => handleRemoveMember(member.user_data.id, member.user_data.username)}
                                            disabled={actionLoading === `remove-${member.user_data.id}`}
                                            title="Remove"
                                        >
                                            <UserMinus size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Add Members Modal */}
            {showAddMembers && (
                <div className="add-members-modal-overlay" onClick={() => setShowAddMembers(false)}>
                    <div className="add-members-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="add-members-modal-header">
                            <h3>Add Members</h3>
                            <button className="close-modal-btn" onClick={() => setShowAddMembers(false)}>
                                <X size={20} />
                            </button>
                        </div>
                        
                        <div className="add-members-search">
                            <Search size={18} />
                            <input
                                type="text"
                                placeholder="Search users..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                        </div>

                        <div className="add-members-list">
                            {filteredUsers.length === 0 ? (
                                <p className="no-users-found">No users found</p>
                            ) : (
                                filteredUsers.map((user) => (
                                    <div 
                                        key={user.id} 
                                        className={`add-member-item ${selectedUsers.includes(user.id) ? 'selected' : ''}`}
                                        onClick={() => toggleUserSelection(user.id)}
                                    >
                                        <div className="member-avatar">
                                            {user.username.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="member-info">
                                            <span className="member-name">{user.username}</span>
                                            <span className="member-email">{user.email}</span>
                                        </div>
                                        <div className="selection-indicator">
                                            {selectedUsers.includes(user.id) && <Check size={18} />}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        {selectedUsers.length > 0 && (
                            <div className="add-members-footer">
                                <button 
                                    className="add-members-submit"
                                    onClick={handleAddMembers}
                                    disabled={addingMembers}
                                >
                                    {addingMembers ? 'Adding...' : `Add ${selectedUsers.length} Member${selectedUsers.length > 1 ? 's' : ''}`}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
