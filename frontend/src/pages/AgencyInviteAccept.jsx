import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { agencyInvitesAPI } from '../services/api';
import { FiCheckCircle, FiAlertTriangle, FiLoader, FiUser, FiMail, FiLock } from 'react-icons/fi';

/**
 * Landing page for the email-based agency-talent invite link.
 *
 * Flow the invitee sees:
 *   1. Loading -> verifying the token in the URL.
 *   2. Failure card (token missing / not found / expired / already used).
 *   3. Already logged in with the invited email -> single "Accept" button.
 *   4. Already logged in with a DIFFERENT email -> sign out & switch.
 *   5. Not logged in AND the invited email already has an account
 *      -> "Log in and join" form (password only).
 *   6. Not logged in AND the invited email is brand new
 *      -> "Create your account and join" form (username + password).
 *
 * The last two paths hit the new /agency-invites/complete/ endpoint
 * so the recipient never bounces to the regular auth screen.
 */
export default function AgencyInviteAccept({ onDone, onNavigateToAuth }) {
    const { user, checkAuth, logout } = useAuth();
    const [token] = useState(() => localStorage.getItem('pendingAgencyInviteToken') || '');
    const [invite, setInvite] = useState(null);
    const [loading, setLoading] = useState(true);
    const [verifyError, setVerifyError] = useState('');

    // Form state (used by paths 5 and 6)
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');

    // Path 3 state (already-logged-in accept)
    const [accepting, setAccepting] = useState(false);
    const [acceptError, setAcceptError] = useState('');
    const [accepted, setAccepted] = useState(false);

    // Suggest a username from the invited email local-part (invitee can edit).
    useEffect(() => {
        if (invite?.invited_email && !invite.has_existing_account && !username) {
            const local = invite.invited_email.split('@')[0].replace(/[^a-zA-Z0-9_.]/g, '').slice(0, 20);
            if (local) setUsername(local);
        }
    }, [invite]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!token) {
            setVerifyError('This link is missing an invitation token. Ask your agency for a new invite.');
            setLoading(false);
            return;
        }
        (async () => {
            try {
                const data = await agencyInvitesAPI.verifyToken(token);
                setInvite(data);
            } catch (err) {
                setVerifyError(err?.message || 'Could not verify this invitation.');
            } finally {
                setLoading(false);
            }
        })();
    }, [token]);

    const dead = useMemo(() => {
        if (!invite) return null;
        if (invite.status !== 'pending') {
            return invite.status === 'accepted'
                ? 'This invite has already been accepted.'
                : 'The agency canceled this invite. Ask them for a new one.';
        }
        if (invite.is_expired) return 'This invitation has expired. Ask your agency to send a new one.';
        return null;
    }, [invite]);

    const handleAlreadyLoggedInAccept = async () => {
        setAccepting(true);
        setAcceptError('');
        try {
            await agencyInvitesAPI.acceptToken(token);
            setAccepted(true);
            await checkAuth();
            localStorage.removeItem('pendingAgencyInviteToken');
        } catch (err) {
            setAcceptError(err?.message || 'Failed to accept the invitation.');
        } finally {
            setAccepting(false);
        }
    };

    const handleSwitchAccount = async () => {
        try { await logout(); } catch { /* ignore */ }
        // Keep token in localStorage so the user lands back here after switching.
    };

    const handleCompleteSubmit = async (e) => {
        e.preventDefault();
        if (!password) { setFormError('Please enter a password.'); return; }
        if (!invite.has_existing_account && !username.trim()) {
            setFormError('Please pick a username.');
            return;
        }
        setSubmitting(true);
        setFormError('');
        try {
            await agencyInvitesAPI.complete({
                token,
                password,
                username: invite.has_existing_account ? undefined : username.trim(),
            });
            setAccepted(true);
            await checkAuth();
            localStorage.removeItem('pendingAgencyInviteToken');
        } catch (err) {
            setFormError(err?.message || 'Failed to complete the invitation.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div style={pageStyle}>
            <div style={cardStyle}>
                {loading ? (
                    <div style={centerRow}>
                        <FiLoader className="spin" size={22} />
                        <span style={{ marginLeft: 10 }}>Checking your invitation…</span>
                    </div>
                ) : verifyError ? (
                    <Message
                        icon={<FiAlertTriangle size={40} color="#ff8080" />}
                        title="We can't open this invite"
                        text={verifyError}
                        actionLabel="Return home"
                        onAction={onDone}
                    />
                ) : accepted ? (
                    <Message
                        icon={<FiCheckCircle size={40} color="#7dd598" />}
                        title="Welcome to the agency"
                        text={`You are now an agency talent under @${invite?.agency_username}. You can start posting right away.`}
                        actionLabel="Go to app"
                        onAction={onDone}
                    />
                ) : dead ? (
                    <Message
                        icon={<FiAlertTriangle size={40} color="#ffc860" />}
                        title="This invitation is no longer valid"
                        text={dead}
                        actionLabel="Return home"
                        onAction={onDone}
                    />
                ) : user && (user.email || '').toLowerCase() === invite.invited_email.toLowerCase() ? (
                    // Path 3: already logged in as the invited email
                    <Message
                        icon={<FiCheckCircle size={40} color="#7dd598" />}
                        title={`Join @${invite.agency_username}`}
                        text={`Accepting will make your account an agency talent under @${invite.agency_username}.`}
                        actionLabel={accepting ? 'Accepting…' : 'Accept invitation'}
                        onAction={handleAlreadyLoggedInAccept}
                        actionDisabled={accepting}
                        secondaryLabel="Cancel"
                        onSecondary={onDone}
                        below={acceptError && (
                            <div style={errorRowStyle}>{acceptError}</div>
                        )}
                    />
                ) : user ? (
                    // Path 4: logged in as a different email — sign out & come back
                    <Message
                        icon={<FiMail size={40} color="#ffc860" />}
                        title={`Log in with ${invite.invited_email}`}
                        text={`You're currently signed in as ${user.email}. This invite was sent to ${invite.invited_email}. Sign out to continue.`}
                        actionLabel="Sign out & switch"
                        onAction={handleSwitchAccount}
                        secondaryLabel="Cancel"
                        onSecondary={onDone}
                    />
                ) : (
                    // Paths 5 & 6: not logged in — pick the right form based on
                    // whether the invited email already has an account.
                    <>
                        <div style={{ textAlign: 'center', marginBottom: 20 }}>
                            <FiUser size={40} color="#4ea3ff" />
                            <h2 style={{ margin: '14px 0 6px', fontSize: 20, fontWeight: 700 }}>
                                Join @{invite.agency_username}
                            </h2>
                            <p style={{ margin: 0, fontSize: 14, color: '#b0b0b0' }}>
                                {invite.has_existing_account
                                    ? `Sign in with your password for ${invite.invited_email} to join the agency.`
                                    : `Set a password to create your account and join the agency.`}
                            </p>
                        </div>
                        <form onSubmit={handleCompleteSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div style={fieldRow}>
                                <FiMail size={16} color="#8a8a8a" />
                                <input value={invite.invited_email} readOnly disabled style={{ ...inputStyle, background: '#151515', color: '#888', cursor: 'not-allowed' }} />
                            </div>
                            {!invite.has_existing_account && (
                                <div style={fieldRow}>
                                    <FiUser size={16} color="#8a8a8a" />
                                    <input
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value)}
                                        placeholder="Choose a username"
                                        maxLength={30}
                                        disabled={submitting}
                                        style={inputStyle}
                                    />
                                </div>
                            )}
                            <div style={fieldRow}>
                                <FiLock size={16} color="#8a8a8a" />
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder={invite.has_existing_account ? 'Your password' : 'Pick a password (min 8 chars)'}
                                    disabled={submitting}
                                    style={inputStyle}
                                />
                            </div>
                            {formError && <div style={errorRowStyle}>{formError}</div>}
                            <button type="submit" disabled={submitting} style={{ ...primaryBtnStyle, marginTop: 8 }}>
                                {submitting
                                    ? 'Joining…'
                                    : invite.has_existing_account
                                        ? 'Sign in & join agency'
                                        : 'Create account & join agency'}
                            </button>
                            {onNavigateToAuth && !invite.has_existing_account && (
                                <button type="button" onClick={onNavigateToAuth} style={{ ...linkBtn }}>
                                    Already have an account? Log in first
                                </button>
                            )}
                        </form>
                    </>
                )}
            </div>
            <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } .spin { animation: spin 0.9s linear infinite; }`}</style>
        </div>
    );
}

function Message({ icon, title, text, actionLabel, onAction, actionDisabled, secondaryLabel, onSecondary, below }) {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '10px 0' }}>
            <div style={{ marginBottom: 16 }}>{icon}</div>
            <h2 style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 700, color: '#eaeaea' }}>{title}</h2>
            <p style={{ margin: '0 0 22px', fontSize: 14, color: '#b0b0b0', lineHeight: 1.5 }}>{text}</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                {secondaryLabel && (
                    <button type="button" onClick={onSecondary} style={ghostBtnStyle}>{secondaryLabel}</button>
                )}
                <button type="button" onClick={onAction} disabled={actionDisabled} style={primaryBtnStyle}>{actionLabel}</button>
            </div>
            {below}
        </div>
    );
}

const pageStyle = {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    background: '#0d0d0d',
    color: '#eaeaea',
    fontFamily: 'inherit',
};
const cardStyle = {
    background: '#1a1a1a',
    borderRadius: '14px',
    padding: '32px 24px',
    maxWidth: '440px',
    width: '100%',
    border: '1px solid rgba(255,255,255,0.06)',
    boxShadow: '0 12px 48px rgba(0,0,0,0.5)',
    boxSizing: 'border-box',
};
const centerRow = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#aaa',
    fontSize: 14,
    padding: '20px 0',
};
const fieldRow = {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '10px 12px',
    borderRadius: '10px',
    background: '#1e1e1e',
    border: '1px solid rgba(255,255,255,0.08)',
};
const inputStyle = {
    flex: 1,
    background: 'transparent',
    border: 'none',
    color: '#eaeaea',
    fontFamily: 'inherit',
    fontSize: '14px',
    outline: 'none',
    width: '100%',
    padding: 0,
};
const primaryBtnStyle = {
    width: '100%',
    padding: '12px 20px',
    borderRadius: '10px',
    border: 'none',
    background: '#007bff',
    color: '#fff',
    fontFamily: 'inherit',
    fontSize: '15px',
    fontWeight: 700,
    cursor: 'pointer',
};
const ghostBtnStyle = {
    width: 'auto',
    padding: '10px 18px',
    borderRadius: '10px',
    border: '1px solid #444',
    background: 'transparent',
    color: '#ddd',
    fontFamily: 'inherit',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
};
const linkBtn = {
    width: '100%',
    padding: '10px',
    background: 'transparent',
    border: 'none',
    color: '#4ea3ff',
    fontFamily: 'inherit',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    textAlign: 'center',
};
const errorRowStyle = {
    padding: '10px 12px',
    background: 'rgba(240,71,71,0.12)',
    color: '#ff8080',
    borderRadius: '8px',
    fontSize: '13px',
};
