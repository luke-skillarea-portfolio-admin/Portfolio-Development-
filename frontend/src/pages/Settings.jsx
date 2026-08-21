import { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import { SettingsLayout } from "../components/layout/SettingsLayout";
import { authAPI } from "../services/api";
import ConfirmDialog from "../components/ConfirmDialog";

export default function Settings({ onNavigate, onNavigateToMainProfile, onNavigateToAdmin, onNavigateToBio }) {
    const { user, logout, deleteAccount } = useAuth();

    const isAdmin = user?.account_type === 'admin';

    // Account delete state
    const [showDeleteSection, setShowDeleteSection] = useState(false);
    const [deleteUsername, setDeleteUsername] = useState('');
    const [deletePassword, setDeletePassword] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [deletingAccount, setDeletingAccount] = useState(false);

    const resetDeleteForm = () => {
        setDeleteUsername('');
        setDeletePassword('');
        setDeleteError('');
    };

    const canRequestDelete = deleteUsername.trim() === user?.username && deletePassword.length > 0;

    const performDeleteAccount = async () => {
        setDeleteError('');
        setDeletingAccount(true);
        try {
            const result = await deleteAccount(deleteUsername.trim(), deletePassword);
            if (!result.success) {
                setDeleteError(result.error || 'Failed to delete account.');
                setDeleteConfirmOpen(false);
                return;
            }
            // Success: session cleared inside the hook; App will show Auth.
            // Nothing else to do here — parent re-renders based on `user` state.
        } finally {
            setDeletingAccount(false);
        }
    };

    const [showPasswordSection, setShowPasswordSection] = useState(false);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [passwordSuccess, setPasswordSuccess] = useState('');
    const [changingPassword, setChangingPassword] = useState(false);

    const handleLogout = async () => {
        await logout();
    };

    const resetPasswordForm = () => {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setPasswordError('');
        setPasswordSuccess('');
    };

    const handleChangePassword = async () => {
        setPasswordError('');
        setPasswordSuccess('');

        if (!currentPassword || !newPassword || !confirmPassword) {
            setPasswordError('All fields are required');
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordError('New passwords do not match');
            return;
        }
        if (newPassword.length < 8) {
            setPasswordError('Password must be at least 8 characters');
            return;
        }
        if (currentPassword === newPassword) {
            setPasswordError('New password must differ from your current password');
            return;
        }

        setChangingPassword(true);
        try {
            await authAPI.changePassword(currentPassword, newPassword, confirmPassword);
            setPasswordSuccess('Password changed successfully.');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err) {
            setPasswordError(err.message || 'Failed to change password');
        } finally {
            setChangingPassword(false);
        }
    };

    // Get account type display - use account_type_display from backend if available, otherwise format account_type
    const getAccountTypeDisplay = () => {
        if (user?.account_type_display) {
            return user.account_type_display;
        }
        if (user?.account_type) {
            const typeMap = {
                "user": "User",
                "talent": "Talent",
                "agency": "Agency",
                "agency_talent": "Agency Talent",
                "admin": "Admin"
            };
            return typeMap[user.account_type] || user.account_type;
        }
        return "N/A";
    };

    return (
        <div className="appShell">
            <SettingsLayout onNavigateToMainProfile={onNavigateToMainProfile}>
                <div className="settings-header">
                    <h1>Settings</h1>
                </div>

                {/* User Info Section */}
                <div className="settings-section">
                    <h2 className="settings-section-title">Account Information</h2>
                    <div className="user-info-card">
                        <div className="user-info-item">
                            <span className="user-info-label">Username</span>
                            <span className="user-info-value">{user?.username || "N/A"}</span>
                        </div>
                        <div className="user-info-item">
                            <span className="user-info-label">Email</span>
                            <span className="user-info-value">{user?.email || "N/A"}</span>
                        </div>
                        <div className="user-info-item">
                            <span className="user-info-label">Account Type</span>
                            <span className="user-info-value">{getAccountTypeDisplay()}</span>
                        </div>
                        <div className="user-info-item">
                            <span className="user-info-label">Bio</span>
                            <button 
                            className="edit-bio-button"
                            onClick={onNavigateToBio}
                            >
                                Edit
                            </button>
                        </div>
                    </div>
                </div>

                {/* Actions Section */}
                <div className="settings-section">
                    <h2 className="settings-section-title">Actions</h2>
                    <div className="settings-actions">
                        {isAdmin && (
                            <button
                                className="settings-button admin-button"
                                onClick={onNavigateToAdmin}
                            >
                                Admin Analytics
                            </button>
                        )}
                        <button
                            className="settings-button password-button"
                            onClick={() => {
                                if (showPasswordSection) resetPasswordForm();
                                setShowPasswordSection(!showPasswordSection);
                            }}
                        >
                            {showPasswordSection ? 'Cancel Password Change' : 'Reset Password'}
                        </button>
                        <button
                            className="settings-button logout-button"
                            onClick={handleLogout}
                        >
                            Log Out
                        </button>
                        <button
                            className="settings-button delete-account-button"
                            onClick={() => {
                                if (showDeleteSection) resetDeleteForm();
                                setShowDeleteSection(!showDeleteSection);
                            }}
                        >
                            {showDeleteSection ? 'Cancel Account Deletion' : 'Delete Account'}
                        </button>
                    </div>
                </div>

                {/* Password Change Section */}
                {showPasswordSection && (
                    <div className="settings-section">
                        <h2 className="settings-section-title">Change Password</h2>
                        <div className="password-change-form">
                            {passwordError && (
                                <div className="password-message error">{passwordError}</div>
                            )}
                            {passwordSuccess && (
                                <div className="password-message success">{passwordSuccess}</div>
                            )}

                            <div className="password-input-group">
                                <label>Current Password</label>
                                <div className="password-input-wrapper">
                                    <input
                                        type="password"
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        placeholder="Enter current password"
                                    />
                                </div>
                            </div>

                            <div className="password-input-group">
                                <label>New Password</label>
                                <div className="password-input-wrapper">
                                    <input
                                        type="password"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        placeholder="Enter new password"
                                    />
                                </div>
                            </div>

                            <div className="password-input-group">
                                <label>Confirm New Password</label>
                                <div className="password-input-wrapper">
                                    <input
                                        type="password"
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        placeholder="Confirm new password"
                                    />
                                </div>
                            </div>

                            <button
                                className="settings-button submit-password-btn"
                                onClick={handleChangePassword}
                                disabled={changingPassword}
                            >
                                {changingPassword ? 'Changing...' : 'Change Password'}
                            </button>
                        </div>
                    </div>
                )}

                {/* Delete Account Section */}
                {showDeleteSection && (
                    <div className="settings-section delete-account-section">
                        <h2 className="settings-section-title">Delete Account</h2>
                        <div className="delete-account-form">
                            <div className="delete-account-warning">
                                This is permanent. Your posts, folders, messages, and profile will be
                                removed and can't be recovered.
                                {user?.account_type === 'agency' && (
                                    <> Any talents linked to your agency will keep their accounts and
                                    become standalone Talent accounts.</>
                                )}
                            </div>
                            {deleteError && (
                                <div className="password-message error">{deleteError}</div>
                            )}
                            <div className="password-input-group">
                                <label>Type your username to confirm: <strong>{user?.username}</strong></label>
                                <div className="password-input-wrapper">
                                    <input
                                        type="text"
                                        value={deleteUsername}
                                        onChange={(e) => setDeleteUsername(e.target.value)}
                                        placeholder="Your username"
                                        autoComplete="off"
                                    />
                                </div>
                            </div>
                            <div className="password-input-group">
                                <label>Password</label>
                                <div className="password-input-wrapper">
                                    <input
                                        type="password"
                                        value={deletePassword}
                                        onChange={(e) => setDeletePassword(e.target.value)}
                                        placeholder="Enter your password"
                                        autoComplete="current-password"
                                    />
                                </div>
                            </div>
                            <button
                                className="settings-button delete-account-confirm"
                                onClick={() => setDeleteConfirmOpen(true)}
                                disabled={!canRequestDelete || deletingAccount}
                            >
                                Permanently Delete My Account
                            </button>
                        </div>
                    </div>
                )}

                <ConfirmDialog
                    open={deleteConfirmOpen}
                    title="Delete your account?"
                    message={`This will permanently delete "${user?.username}" and all associated content. This can't be undone.`}
                    details={user?.account_type === 'agency'
                        ? 'Your linked agency talents will be detached and kept as standalone Talent accounts.'
                        : null}
                    confirmLabel="Yes, delete forever"
                    busy={deletingAccount}
                    onConfirm={performDeleteAccount}
                    onCancel={() => setDeleteConfirmOpen(false)}
                />
            </SettingsLayout>
            <BottomNav onNavigate={onNavigate} />
        </div>
    );
}
