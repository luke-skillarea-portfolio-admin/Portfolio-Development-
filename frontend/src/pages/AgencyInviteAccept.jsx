import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { agencyInvitesAPI } from '../services/api';
import { FiCheckCircle, FiAlertTriangle, FiLoader, FiUser, FiMail } from 'react-icons/fi';

/**
 * Landing page for the email-based agency-talent invite link.
 *
 * Flow:
 *   1. Read token from localStorage (App.jsx puts it there on /agency-invite).
 *   2. Verify against the backend (public endpoint) — get agency name +
 *      invited email + expiry state.
 *   3. If not logged in, tell the visitor to log in / sign up with the
 *      invited email and bounce them to the auth page.
 *   4. If logged in with the RIGHT email, show an Accept button that promotes
 *      the account to agency_talent under the inviting agency.
 *   5. If logged in with a DIFFERENT email, tell them and offer sign out.
 */
export default function AgencyInviteAccept({ onDone, onNavigateToAuth }) {
    const { user, checkAuth, logout } = useAuth();
    const [token] = useState(() => localStorage.getItem('pendingAgencyInviteToken') || '');
    const [invite, setInvite] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [accepting, setAccepting] = useState(false);
    const [accepted, setAccepted] = useState(false);

    useEffect(() => {
        if (!token) {
            setError('This link is missing an invitation token. Ask your agency for a new invite.');
            setLoading(false);
            return;
        }
        (async () => {
            try {
                const data = await agencyInvitesAPI.verifyToken(token);
                setInvite(data);
            } catch (err) {
                setError(err?.message || 'Could not verify this invitation.');
            } finally {
                setLoading(false);
            }
        })();
    }, [token]);

    const handleAccept = async () => {
        setAccepting(true);
        setError('');
        try {
            await agencyInvitesAPI.acceptToken(token);
            setAccepted(true);
            await checkAuth();
            localStorage.removeItem('pendingAgencyInviteToken');
        } catch (err) {
            setError(err?.message || 'Failed to accept the invitation.');
        } finally {
            setAccepting(false);
        }
    };

    const handleGoToAuth = () => {
        // Keep the token in localStorage so we return here after login.
        if (onNavigateToAuth) onNavigateToAuth();
    };

    const handleSignOutSwitch = async () => {
        try { await logout(); } catch { /* ignore */ }
        if (onNavigateToAuth) onNavigateToAuth();
    };

    return (
        <div style={pageStyle}>
            <div style={cardStyle}>
                {loading ? (
                    <div style={centerRow}>
                        <FiLoader className="spin" size={22} />
                        <span style={{ marginLeft: 10 }}>Checking your invitation…</span>
                    </div>
                ) : error ? (
                    <Message
                        icon={<FiAlertTriangle size={40} color="#ff8080" />}
                        title="We can't accept this invite"
                        text={error}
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
                ) : invite?.status !== 'pending' ? (
                    <Message
                        icon={<FiAlertTriangle size={40} color="#ffc860" />}
                        title="This invitation is no longer valid"
                        text={
                            invite?.status === 'accepted'
                                ? 'This invite has already been accepted.'
                                : invite?.status === 'canceled'
                                    ? 'The agency canceled this invite. Ask them for a new one.'
                                    : 'This invite is not currently active.'
                        }
                        actionLabel="Return home"
                        onAction={onDone}
                    />
                ) : invite.is_expired ? (
                    <Message
                        icon={<FiAlertTriangle size={40} color="#ffc860" />}
                        title="Invitation expired"
                        text={`This invitation from @${invite.agency_username} has expired. Ask them to send a new one.`}
                        actionLabel="Return home"
                        onAction={onDone}
                    />
                ) : !user ? (
                    <Message
                        icon={<FiUser size={40} color="#4ea3ff" />}
                        title={`@${invite.agency_username} invited you`}
                        text={`Log in or sign up with ${invite.invited_email} to accept.`}
                        actionLabel="Log in / Sign up"
                        onAction={handleGoToAuth}
                    />
                ) : (user.email || '').toLowerCase() !== invite.invited_email.toLowerCase() ? (
                    <>
                        <Message
                            icon={<FiMail size={40} color="#ffc860" />}
                            title={`Log in with ${invite.invited_email}`}
                            text={`You're currently signed in as ${user.email}. This invite was sent to ${invite.invited_email}. Sign out and log back in with that email to accept.`}
                            actionLabel="Sign out & switch"
                            onAction={handleSignOutSwitch}
                            secondaryLabel="Cancel"
                            onSecondary={onDone}
                        />
                    </>
                ) : (
                    <Message
                        icon={<FiCheckCircle size={40} color="#7dd598" />}
                        title={`Join @${invite.agency_username}`}
                        text={`Accepting will make your account an agency talent under @${invite.agency_username}. You can leave later if you change your mind.`}
                        actionLabel={accepting ? 'Accepting…' : 'Accept invitation'}
                        onAction={handleAccept}
                        actionDisabled={accepting}
                        secondaryLabel="Cancel"
                        onSecondary={onDone}
                    />
                )}
                {error && !loading && !accepted && (
                    <div style={{ marginTop: 12, color: '#ff8080', fontSize: 13, textAlign: 'center' }}>
                        {error}
                    </div>
                )}
            </div>
            <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } .spin { animation: spin 0.9s linear infinite; }`}</style>
        </div>
    );
}

function Message({ icon, title, text, actionLabel, onAction, actionDisabled, secondaryLabel, onSecondary }) {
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
    padding: '32px 28px',
    maxWidth: '440px',
    width: '100%',
    border: '1px solid rgba(255,255,255,0.06)',
    boxShadow: '0 12px 48px rgba(0,0,0,0.5)',
};
const centerRow = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#aaa',
    fontSize: 14,
    padding: '20px 0',
};
const primaryBtnStyle = {
    width: 'auto',
    padding: '10px 20px',
    borderRadius: '10px',
    border: 'none',
    background: '#007bff',
    color: '#fff',
    fontFamily: 'inherit',
    fontSize: '14px',
    fontWeight: 600,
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
