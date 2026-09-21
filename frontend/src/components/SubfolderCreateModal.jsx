import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiFolder, FiGlobe, FiLock, FiEyeOff, FiX, FiLoader } from 'react-icons/fi';

/**
 * Themed popup for creating a subfolder inside an already-selected parent.
 *
 * The parent is implicit (passed via `parentFolder` prop), so all the user
 * has to do is pick a name and privacy — no confusing parent dropdown.
 *
 * Props:
 *   open          : boolean
 *   parentFolder  : { id, name } — parent folder the new subfolder lives under
 *   onCreate      : async ({ name, privacy }) => void  — awaited so we can show progress
 *   onClose       : () => void
 *
 * Portalized to document.body so ancestor stacking contexts (backdrop-filter
 * on the profile page) can't clip it.
 */
export default function SubfolderCreateModal({ open, parentFolder, onCreate, onClose }) {
    const [name, setName] = useState('');
    const [privacy, setPrivacy] = useState('public');
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState('');

    // Reset form each time the modal is opened.
    useEffect(() => {
        if (open) {
            setName('');
            setPrivacy('public');
            setError('');
            setCreating(false);
        }
    }, [open]);

    // Escape closes the modal (unless we're mid-request).
    useEffect(() => {
        if (!open) return;
        const onKey = (e) => { if (e.key === 'Escape' && !creating) onClose?.(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, creating, onClose]);

    if (!open) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
            setError('Please enter a name.');
            return;
        }
        setCreating(true);
        setError('');
        try {
            await onCreate({ name: trimmed, privacy });
            onClose?.();
        } catch (err) {
            setError(err?.message || 'Failed to create subfolder.');
        } finally {
            setCreating(false);
        }
    };

    return createPortal(
        <div style={overlayStyle} onClick={() => !creating && onClose?.()} role="dialog" aria-modal="true">
            <form style={cardStyle} onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
                <div style={headerStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <FiFolder size={20} color="#74a0ff" />
                        <div style={{ minWidth: 0 }}>
                            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#eaeaea' }}>
                                {parentFolder?.name ? 'New subfolder' : 'New folder'}
                            </h3>
                            {parentFolder?.name && (
                                <div style={{ fontSize: '12px', color: '#8a8a8a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    inside <strong style={{ color: '#c0c0c0' }}>{parentFolder.name}</strong>
                                </div>
                            )}
                        </div>
                    </div>
                    <button type="button" onClick={() => !creating && onClose?.()} aria-label="Close" style={ghostIconBtn}>
                        <FiX size={18} />
                    </button>
                </div>

                <label style={labelStyle}>Name</label>
                <input
                    autoFocus
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Recent shoots"
                    maxLength={255}
                    disabled={creating}
                    style={inputStyle}
                />

                <label style={labelStyle}>Privacy</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <PrivacyOption
                        value="public" active={privacy === 'public'} onClick={() => setPrivacy('public')}
                        icon={<FiGlobe size={16} />} title="Public" desc="Visible to everyone"
                        disabled={creating}
                    />
                    <PrivacyOption
                        value="private" active={privacy === 'private'} onClick={() => setPrivacy('private')}
                        icon={<FiLock size={16} />} title="Private" desc="Only visible with permission"
                        disabled={creating}
                    />
                    <PrivacyOption
                        value="hidden" active={privacy === 'hidden'} onClick={() => setPrivacy('hidden')}
                        icon={<FiEyeOff size={16} />} title="Hidden" desc="Unlisted, accessible via link"
                        disabled={creating}
                    />
                </div>

                {error && (
                    <div style={errStyle}>{error}</div>
                )}

                <div style={footerStyle}>
                    <button type="button" onClick={() => !creating && onClose?.()} disabled={creating} style={ghostBtn}>
                        Cancel
                    </button>
                    <button type="submit" disabled={creating || !name.trim()} style={primaryBtn}>
                        {creating
                            ? (<><FiLoader className="spin" size={14} /> Creating…</>)
                            : (parentFolder?.name ? 'Create subfolder' : 'Create folder')}
                    </button>
                </div>
            </form>
            <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } .spin { animation: spin 0.9s linear infinite; }`}</style>
        </div>,
        document.body,
    );
}

function PrivacyOption({ active, onClick, icon, title, desc, disabled }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                background: active ? 'rgba(74, 158, 255, 0.14)' : 'rgba(255,255,255,0.03)',
                border: `1px solid ${active ? 'rgba(74, 158, 255, 0.45)' : 'rgba(255,255,255,0.08)'}`,
                color: '#eaeaea',
                fontFamily: 'inherit',
                fontSize: '13px',
                cursor: disabled ? 'not-allowed' : 'pointer',
                textAlign: 'left',
                transition: 'background 0.15s, border-color 0.15s',
            }}
        >
            <span style={{ color: active ? '#74a0ff' : '#8a8a8a', display: 'inline-flex' }}>{icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{title}</div>
                <div style={{ fontSize: '11px', color: '#8a8a8a' }}>{desc}</div>
            </div>
        </button>
    );
}

const overlayStyle = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 10000, padding: '16px', fontFamily: 'inherit',
};
const cardStyle = {
    background: '#1a1a1a',
    borderRadius: '14px',
    padding: '20px',
    maxWidth: '400px',
    width: '100%',
    border: '1px solid rgba(255,255,255,0.08)',
    boxShadow: '0 12px 40px rgba(0,0,0,0.55)',
    color: '#eaeaea',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    boxSizing: 'border-box',
};
const headerStyle = {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    gap: '10px',
    paddingBottom: '10px', borderBottom: '1px solid rgba(255,255,255,0.06)',
};
const labelStyle = {
    display: 'block', fontSize: '12px', fontWeight: 600,
    color: '#b0b0b0', marginTop: '6px', marginBottom: '4px',
};
const inputStyle = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.12)',
    background: '#1e1e1e',
    color: '#eaeaea',
    fontFamily: 'inherit',
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
};
const errStyle = {
    marginTop: '4px',
    padding: '8px 10px',
    borderRadius: '8px',
    background: 'rgba(240,71,71,0.14)',
    color: '#ff8080',
    fontSize: '12px',
};
const footerStyle = {
    display: 'flex', gap: '8px', justifyContent: 'flex-end',
    marginTop: '10px', paddingTop: '10px',
    borderTop: '1px solid rgba(255,255,255,0.06)',
};
const primaryBtn = {
    width: 'auto',
    display: 'inline-flex', alignItems: 'center', gap: '6px',
    padding: '9px 16px', borderRadius: '8px', border: 'none',
    background: '#007bff', color: '#fff',
    fontFamily: 'inherit', fontSize: '13px', fontWeight: 600,
    cursor: 'pointer',
};
const ghostBtn = {
    width: 'auto',
    padding: '9px 14px', borderRadius: '8px',
    border: '1px solid #444', background: 'transparent', color: '#ddd',
    fontFamily: 'inherit', fontSize: '13px', fontWeight: 600,
    cursor: 'pointer',
};
const ghostIconBtn = {
    width: 'auto', padding: '6px', background: 'transparent', border: 'none',
    color: '#aaa', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
