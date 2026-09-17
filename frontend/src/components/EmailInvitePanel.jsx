import { useEffect, useState } from 'react';
import { agencyInvitesAPI } from '../services/api';
import { FiMail, FiTrash2, FiCheck, FiClock, FiSend, FiLoader } from 'react-icons/fi';

/**
 * Agency-facing panel for sending email-based agency-talent invites.
 * Lives inside the InviteTalent page below the existing shareable-code
 * block so both invite methods coexist.
 *
 * The list is polled from the /agency/invites/ endpoint whenever the panel
 * mounts and after any create/cancel action.
 */
export default function EmailInvitePanel() {
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');
    const [sending, setSending] = useState(false);
    const [banner, setBanner] = useState(null); // { kind: 'ok'|'err', text }
    const [invites, setInvites] = useState([]);
    const [loading, setLoading] = useState(true);

    const load = async () => {
        setLoading(true);
        try {
            const data = await agencyInvitesAPI.listInvites();
            setInvites(data.invites || []);
        } catch (err) {
            setBanner({ kind: 'err', text: err?.message || 'Could not load invites.' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const handleSend = async (e) => {
        e.preventDefault();
        const trimmedEmail = email.trim().toLowerCase();
        if (!trimmedEmail) return;
        setSending(true);
        setBanner(null);
        try {
            await agencyInvitesAPI.createInvite(trimmedEmail, message.trim());
            setEmail('');
            setMessage('');
            setBanner({ kind: 'ok', text: `Invite sent to ${trimmedEmail}.` });
            await load();
        } catch (err) {
            setBanner({ kind: 'err', text: err?.message || 'Failed to send invite.' });
        } finally {
            setSending(false);
        }
    };

    const handleCancel = async (inv) => {
        if (!window.confirm(`Cancel invite to ${inv.email}?`)) return;
        try {
            await agencyInvitesAPI.cancelInvite(inv.id);
            await load();
        } catch (err) {
            setBanner({ kind: 'err', text: err?.message || 'Could not cancel invite.' });
        }
    };

    return (
        <div style={panelStyle}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                <FiMail size={18} color="#4ea3ff" />
                <h3 style={{ margin: 0, fontSize: '15px', color: '#eaeaea', fontWeight: 700 }}>
                    Email Invitations
                </h3>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#8a8a8a', lineHeight: 1.5 }}>
                Send a personalized invitation to a specific person. Single use, expires in 7 days.
            </p>

            <form onSubmit={handleSend}>
                <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="talent@example.com"
                    disabled={sending}
                    required
                    style={inputStyle}
                />
                <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Optional short message (500 chars max)"
                    disabled={sending}
                    rows={2}
                    maxLength={500}
                    style={{ ...inputStyle, marginTop: '8px', resize: 'vertical' }}
                />
                <button
                    type="submit"
                    disabled={sending || !email.trim()}
                    style={{ ...primaryBtnStyle, marginTop: '10px' }}
                >
                    {sending ? <FiLoader className="spin" size={14} /> : <FiSend size={14} />}
                    <span>{sending ? 'Sending…' : 'Send invitation'}</span>
                </button>
            </form>

            {banner && (
                <div style={banner.kind === 'ok' ? okBanner : errBanner}>
                    {banner.text}
                </div>
            )}

            <div style={{ marginTop: '18px' }}>
                <div style={{ fontSize: '12px', color: '#8a8a8a', marginBottom: '8px', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                    Recent invitations
                </div>
                {loading ? (
                    <div style={{ color: '#666', fontSize: '13px', padding: '10px 0' }}>Loading…</div>
                ) : invites.length === 0 ? (
                    <div style={{ color: '#666', fontSize: '13px', padding: '10px 0' }}>
                        No invitations yet.
                    </div>
                ) : (
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                        {invites.map((inv) => (
                            <li key={inv.id} style={rowStyle}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontSize: '13px', color: '#eaeaea', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {inv.email}
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#8a8a8a', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <StatusChip status={inv.status} isExpired={inv.is_expired} />
                                        <span>{new Date(inv.created_at).toLocaleDateString()}</span>
                                    </div>
                                </div>
                                {inv.status === 'pending' && !inv.is_expired && (
                                    <button
                                        type="button"
                                        onClick={() => handleCancel(inv)}
                                        aria-label="Cancel invite"
                                        title="Cancel invite"
                                        style={cancelBtnStyle}
                                    >
                                        <FiTrash2 size={14} />
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } .spin { animation: spin 0.9s linear infinite; }`}</style>
        </div>
    );
}

function StatusChip({ status, isExpired }) {
    let bg = 'rgba(74, 158, 255, 0.15)';
    let color = '#74a0ff';
    let Icon = FiClock;
    let label = 'Pending';
    if (status === 'accepted') {
        bg = 'rgba(45, 175, 95, 0.15)'; color = '#7dd598'; Icon = FiCheck; label = 'Accepted';
    } else if (status === 'canceled') {
        bg = 'rgba(255, 128, 128, 0.14)'; color = '#ff8080'; Icon = FiTrash2; label = 'Canceled';
    } else if (isExpired) {
        bg = 'rgba(255, 200, 60, 0.14)'; color = '#ffc860'; Icon = FiClock; label = 'Expired';
    }
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '4px',
            background: bg, color, padding: '2px 8px', borderRadius: '10px',
            fontSize: '10px', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase',
        }}>
            <Icon size={10} />
            {label}
        </span>
    );
}

const panelStyle = {
    marginTop: '24px', padding: '16px',
    background: 'rgba(255,255,255,0.03)', borderRadius: '12px',
    border: '1px solid rgba(255,255,255,0.06)',
    boxSizing: 'border-box', width: '100%',
};
const inputStyle = {
    width: '100%',
    padding: '10px 12px', borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.12)', background: '#1e1e1e',
    color: '#eaeaea', fontFamily: 'inherit', fontSize: '13px',
    outline: 'none', boxSizing: 'border-box',
};
const primaryBtnStyle = {
    width: 'auto',
    display: 'inline-flex', alignItems: 'center', gap: '6px',
    padding: '9px 14px', borderRadius: '8px', border: 'none',
    background: '#007bff', color: '#fff',
    fontFamily: 'inherit', fontSize: '13px', fontWeight: 600,
    cursor: 'pointer',
};
const okBanner = {
    marginTop: '10px', padding: '8px 10px', borderRadius: '8px',
    background: 'rgba(45,175,95,0.14)', color: '#7dd598', fontSize: '12px',
};
const errBanner = {
    marginTop: '10px', padding: '8px 10px', borderRadius: '8px',
    background: 'rgba(240,71,71,0.14)', color: '#ff8080', fontSize: '12px',
};
const rowStyle = {
    display: 'flex', alignItems: 'center', gap: '10px',
    padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.06)',
};
const cancelBtnStyle = {
    width: 'auto', padding: '6px 8px',
    background: 'transparent', border: '1px solid rgba(255,128,128,0.35)',
    color: '#ff8080', borderRadius: '8px', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
