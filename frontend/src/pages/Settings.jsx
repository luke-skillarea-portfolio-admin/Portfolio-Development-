import { useState, useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import { SettingsLayout } from "../components/layout/SettingsLayout";
import { authAPI } from "../services/api";
import ConfirmDialog from "../components/ConfirmDialog";
import {
    getBrowserNotificationsEnabled,
    setBrowserNotificationsEnabled,
    requestBrowserNotificationPermission,
    isBrowserNotificationSupported,
} from "../utils/browserNotifications";

export default function Settings({ onNavigate, onNavigateToMainProfile, onNavigateToAdmin, onNavigateToBio }) {
    const { user, logout, deleteAccount, applyUserUpdate, checkAuth } = useAuth();

    const isAdmin = user?.account_type === 'admin';

    // Inline edit for Username / Email. Only one field can be in edit
    // mode at a time so users can't accidentally leave half-typed drafts around.
    const [editingField, setEditingField] = useState(null); // 'username' | 'email' | null
    const [draftValue, setDraftValue] = useState('');
    const [profileSaving, setProfileSaving] = useState(false);
    const [profileError, setProfileError] = useState('');
    const [profileSuccess, setProfileSuccess] = useState('');

    const startEditProfile = (field) => {
        setProfileError('');
        setProfileSuccess('');
        setEditingField(field);
        const current = { username: user?.username, email: user?.email }[field];
        setDraftValue(current || '');
    };

    const cancelEditProfile = () => {
        setEditingField(null);
        setDraftValue('');
        setProfileError('');
        setProfileSuccess('');
    };

    const saveEditProfile = async () => {
        if (!editingField) return;
        setProfileSaving(true);
        setProfileError('');
        setProfileSuccess('');
        const field = editingField;
        const nextValue = draftValue.trim();
        try {
            const response = await authAPI.updateProfile({ [field]: nextValue });
            // Prefer the object echoed by PATCH; fall back to a /me/ refresh in
            // case something upstream (e.g. a proxy) stripped the body.
            if (response?.user) {
                applyUserUpdate(response.user);
            } else {
                await checkAuth();
            }
            setEditingField(null);
            setDraftValue('');
            setProfileSuccess(`${field[0].toUpperCase()}${field.slice(1)} updated.`);
        } catch (err) {
            setProfileError(err?.message || 'Failed to update profile');
        } finally {
            setProfileSaving(false);
        }
    };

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

    // Notification preferences
    const [emailNotifs, setEmailNotifs] = useState(true);
    const [emailNotifsSaving, setEmailNotifsSaving] = useState(false);
    const [browserNotifs, setBrowserNotifs] = useState(getBrowserNotificationsEnabled());
    const browserNotifsSupported = isBrowserNotificationSupported();

    // Load current email preference from backend once user is loaded.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const data = await authAPI.getCurrentUser();
                if (!cancelled) {
                    setEmailNotifs(data?.email_notifications_enabled !== false);
                }
            } catch { /* ignore — fall back to default */ }
        })();
        return () => { cancelled = true; };
    }, []);

    const handleEmailNotifsToggle = async (next) => {
        setEmailNotifsSaving(true);
        const previous = emailNotifs;
        setEmailNotifs(next); // optimistic
        try {
            await authAPI.updateNotificationPreferences(next);
        } catch (err) {
            setEmailNotifs(previous); // revert on failure
            alert(err?.message || 'Failed to update email preference.');
        } finally {
            setEmailNotifsSaving(false);
        }
    };

    const handleBrowserNotifsToggle = async (next) => {
        if (next) {
            // Turning on — request OS/browser permission first
            const result = await requestBrowserNotificationPermission();
            if (result !== 'granted') {
                alert(result === 'denied'
                    ? 'Notifications are blocked in browser settings. Enable them for this site to use this feature.'
                    : 'Notifications permission not granted.');
                return;
            }
        }
        setBrowserNotificationsEnabled(next);
        setBrowserNotifs(next);
    };

    const [showPasswordSection, setShowPasswordSection] = useState(false);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [passwordSuccess, setPasswordSuccess] = useState('');
    const [changingPassword, setChangingPassword] = useState(false);
    // 'current' = change with the current password; 'code' = reset with an emailed code
    const [passwordMode, setPasswordMode] = useState('current');
    const [codeSentTo, setCodeSentTo] = useState(''); // masked email once a code is sent
    const [resetCode, setResetCode] = useState('');

    const handleLogout = async () => {
        await logout();
    };

    const resetPasswordForm = () => {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setPasswordError('');
        setPasswordSuccess('');
        setPasswordMode('current');
        setCodeSentTo('');
        setResetCode('');
    };

    const switchPasswordMode = (mode) => {
        resetPasswordForm();
        setPasswordMode(mode);
    };

    const handleSendResetCode = async () => {
        setPasswordError('');
        setPasswordSuccess('');
        setChangingPassword(true);
        try {
            const res = await authAPI.requestMyPasswordResetCode();
            setCodeSentTo(res.email);
            setResetCode('');
            setPasswordSuccess(`We sent a 6-digit code to ${res.email}.`);
        } catch (err) {
            setPasswordError(err.message || 'Could not send the code');
        } finally {
            setChangingPassword(false);
        }
    };

    const handleResetWithCode = async () => {
        setPasswordError('');
        setPasswordSuccess('');
        if (resetCode.length !== 6) {
            setPasswordError('Enter the 6-digit code from your email.');
            return;
        }
        if (!newPassword || newPassword !== confirmPassword) {
            setPasswordError('New passwords do not match');
            return;
        }
        if (newPassword.length < 8) {
            setPasswordError('Password must be at least 8 characters');
            return;
        }
        setChangingPassword(true);
        try {
            await authAPI.confirmMyPasswordReset(resetCode, newPassword, confirmPassword);
            resetPasswordForm();
            setPasswordSuccess('Password reset successfully.');
        } catch (err) {
            setPasswordError(err.message || 'Failed to reset password');
        } finally {
            setChangingPassword(false);
        }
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
                        <EditableInfoRow
                            label="Username"
                            value={user?.username}
                            placeholder="pick a username"
                            isEditing={editingField === 'username'}
                            draft={draftValue}
                            setDraft={setDraftValue}
                            onStart={() => startEditProfile('username')}
                            onCancel={cancelEditProfile}
                            onSave={saveEditProfile}
                            saving={profileSaving}
                            error={editingField === 'username' ? profileError : ''}
                            hint="Letters, numbers, dot, underscore, hyphen. No spaces."
                            inputType="text"
                            maxLength={30}
                        />

                        <EditableInfoRow
                            label="Email"
                            value={user?.email}
                            placeholder="you@example.com"
                            isEditing={editingField === 'email'}
                            draft={draftValue}
                            setDraft={setDraftValue}
                            onStart={() => startEditProfile('email')}
                            onCancel={cancelEditProfile}
                            onSave={saveEditProfile}
                            saving={profileSaving}
                            error={editingField === 'email' ? profileError : ''}
                            inputType="email"
                            maxLength={254}
                        />

                        {profileSuccess && (
                            <div className="password-message success" style={{ marginTop: 8 }}>
                                {profileSuccess}
                            </div>
                        )}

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

                {/* Notification Preferences */}
                <div className="settings-section">
                    <h2 className="settings-section-title">Notification Preferences</h2>
                    <div className="user-info-card">
                        <div className="user-info-item">
                            <div>
                                <div className="user-info-label">Email notifications</div>
                                <div style={{ fontSize: '12px', color: '#888', marginTop: '2px' }}>
                                    Get an email when someone sends you a message.
                                </div>
                            </div>
                            <label style={{ position: 'relative', display: 'inline-block', width: '44px', height: '24px', cursor: emailNotifsSaving ? 'wait' : 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={emailNotifs}
                                    disabled={emailNotifsSaving}
                                    onChange={(e) => handleEmailNotifsToggle(e.target.checked)}
                                    style={{ opacity: 0, width: 0, height: 0 }}
                                />
                                <span style={{
                                    position: 'absolute', inset: 0,
                                    backgroundColor: emailNotifs ? '#007bff' : '#555',
                                    borderRadius: '24px',
                                    transition: 'background-color 0.2s',
                                }} />
                                <span style={{
                                    position: 'absolute',
                                    top: '3px', left: emailNotifs ? '23px' : '3px',
                                    width: '18px', height: '18px',
                                    background: '#fff',
                                    borderRadius: '50%',
                                    transition: 'left 0.2s',
                                }} />
                            </label>
                        </div>
                        <div className="user-info-item">
                            <div>
                                <div className="user-info-label">Browser notifications</div>
                                <div style={{ fontSize: '12px', color: '#888', marginTop: '2px' }}>
                                    {browserNotifsSupported
                                        ? 'Show a browser popup when a new message arrives while the app is open.'
                                        : 'Not supported in this browser.'}
                                </div>
                            </div>
                            <label style={{ position: 'relative', display: 'inline-block', width: '44px', height: '24px', cursor: browserNotifsSupported ? 'pointer' : 'not-allowed' }}>
                                <input
                                    type="checkbox"
                                    checked={browserNotifs}
                                    disabled={!browserNotifsSupported}
                                    onChange={(e) => handleBrowserNotifsToggle(e.target.checked)}
                                    style={{ opacity: 0, width: 0, height: 0 }}
                                />
                                <span style={{
                                    position: 'absolute', inset: 0,
                                    backgroundColor: browserNotifs && browserNotifsSupported ? '#007bff' : '#555',
                                    borderRadius: '24px',
                                    transition: 'background-color 0.2s',
                                    opacity: browserNotifsSupported ? 1 : 0.4,
                                }} />
                                <span style={{
                                    position: 'absolute',
                                    top: '3px', left: browserNotifs ? '23px' : '3px',
                                    width: '18px', height: '18px',
                                    background: '#fff',
                                    borderRadius: '50%',
                                    transition: 'left 0.2s',
                                }} />
                            </label>
                        </div>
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

                            {passwordMode === 'current' ? (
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
                            ) : codeSentTo ? (
                                <div className="password-input-group">
                                    <label>6-digit code</label>
                                    <div className="password-input-wrapper">
                                        <input
                                            className="password-code-input"
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="one-time-code"
                                            maxLength={6}
                                            value={resetCode}
                                            onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
                                            placeholder="000000"
                                        />
                                    </div>
                                </div>
                            ) : (
                                <p className="password-hint">
                                    We'll email a 6-digit code to your account's address. Enter it here to set a new password.
                                </p>
                            )}

                            {(passwordMode === 'current' || codeSentTo) && (
                                <>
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
                                </>
                            )}

                            {passwordMode === 'current' ? (
                                <button
                                    className="settings-button submit-password-btn"
                                    onClick={handleChangePassword}
                                    disabled={changingPassword}
                                >
                                    {changingPassword ? 'Changing...' : 'Change Password'}
                                </button>
                            ) : (
                                <button
                                    className="settings-button submit-password-btn"
                                    onClick={codeSentTo ? handleResetWithCode : handleSendResetCode}
                                    disabled={changingPassword}
                                >
                                    {changingPassword ? 'Please wait...' : codeSentTo ? 'Reset Password' : 'Send Code'}
                                </button>
                            )}

                            <div className="password-links">
                                {passwordMode === 'current' ? (
                                    <button type="button" className="password-link-btn" onClick={() => switchPasswordMode('code')}>
                                        Forgot your current password? Reset with an email code
                                    </button>
                                ) : (
                                    <>
                                        {codeSentTo && (
                                            <button type="button" className="password-link-btn" onClick={handleSendResetCode} disabled={changingPassword}>
                                                Resend code
                                            </button>
                                        )}
                                        <button type="button" className="password-link-btn" onClick={() => switchPasswordMode('current')}>
                                            Use current password instead
                                        </button>
                                    </>
                                )}
                            </div>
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

/**
 * One row inside the Account Information card. Renders either the current
 * value with an Edit button, or an input with Save / Cancel when the parent
 * has flagged this row as being edited. The parent owns the draft + saving
 * state so only one row can be in edit mode at a time.
 */
function EditableInfoRow({
    label,
    value,
    placeholder,
    isEditing,
    draft,
    setDraft,
    onStart,
    onCancel,
    onSave,
    saving,
    error,
    hint,
    inputType = 'text',
    maxLength,
}) {
    return (
        <div className="user-info-item" style={{ flexDirection: isEditing ? 'column' : undefined, alignItems: isEditing ? 'stretch' : undefined, gap: isEditing ? 8 : undefined }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8 }}>
                <span className="user-info-label">{label}</span>
                {isEditing ? (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1, marginLeft: 12, flexWrap: 'wrap' }}>
                        <input
                            type={inputType}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            placeholder={placeholder}
                            maxLength={maxLength}
                            disabled={saving}
                            autoFocus
                            style={{
                                flex: 1,
                                minWidth: 160,
                                padding: '6px 10px',
                                background: '#1e1e1e',
                                color: '#e0e0e0',
                                border: `1px solid ${error ? '#c0392b' : '#444'}`,
                                borderRadius: 6,
                                fontSize: 14,
                            }}
                        />
                        <button className="edit-bio-button" onClick={onSave} disabled={saving}>
                            {saving ? 'Saving…' : 'Save'}
                        </button>
                        <button
                            className="edit-bio-button"
                            onClick={onCancel}
                            disabled={saving}
                            style={{ background: 'transparent', color: '#999', border: '1px solid #555' }}
                        >
                            Cancel
                        </button>
                    </div>
                ) : (
                    <div className="user-info-display">
                        <span className="user-info-value" title={value || undefined} style={{ color: value ? undefined : '#666' }}>
                            {value || placeholder}
                        </span>
                        <button className="edit-bio-button" onClick={onStart}>Edit</button>
                    </div>
                )}
            </div>
            {isEditing && error && (
                <div style={{ color: '#ff6b6b', fontSize: 13, background: '#3a1a1a', padding: '6px 10px', borderRadius: 6 }}>
                    {error}
                </div>
            )}
            {isEditing && !error && hint && (
                <div style={{ color: '#888', fontSize: 12 }}>{hint}</div>
            )}
        </div>
    );
}
