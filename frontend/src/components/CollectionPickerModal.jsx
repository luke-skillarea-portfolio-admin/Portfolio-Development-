import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiX, FiPlus, FiCheck, FiStar, FiLoader } from 'react-icons/fi';
import { savedAPI } from '../services/api';

/**
 * Instagram-style "Save to collection" picker.
 *
 * Loads the caller's collections and pre-selects the ones the post is already
 * in. Users toggle checkboxes and click Save; the default "All Saved"
 * collection is always implicitly included by the backend so the post never
 * disappears just because someone unchecks everything. Includes an inline
 * "Create new collection" input.
 *
 * Props:
 *   postType   : 'video' | 'photo'
 *   postId     : number
 *   onClose    : () => void
 *   onSaved    : ({ isSaved, collectionIds }) => void  — parent updates its
 *                                                        badge / bookmark state
 */
export default function CollectionPickerModal({ postType, postId, onClose, onSaved }) {
    const [collections, setCollections] = useState([]);
    const [selected, setSelected] = useState(new Set());
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [showCreate, setShowCreate] = useState(false);
    const [newName, setNewName] = useState('');
    const [creating, setCreating] = useState(false);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            try {
                const [collRes, checkRes] = await Promise.all([
                    savedAPI.listCollections(),
                    savedAPI.checkSaved(postType, postId).catch(() => ({ collection_ids: [] })),
                ]);
                if (cancelled) return;
                setCollections(collRes.collections || []);
                setSelected(new Set(checkRes.collection_ids || []));
            } catch (err) {
                if (!cancelled) setError(err?.message || 'Could not load your collections.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [postType, postId]);

    const toggle = (id, isDefault) => {
        if (isDefault) return; // default always included — non-toggleable
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const handleCreate = async (e) => {
        e?.preventDefault?.();
        const name = newName.trim();
        if (!name) return;
        setCreating(true);
        try {
            const res = await savedAPI.createCollection(name);
            setCollections((prev) => [res.collection, ...prev.filter((c) => c.id !== res.collection.id)]);
            setSelected((prev) => new Set([...prev, res.collection.id]));
            setNewName('');
            setShowCreate(false);
        } catch (err) {
            alert(err?.message || 'Failed to create collection.');
        } finally {
            setCreating(false);
        }
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await savedAPI.setCollectionsForPost(postType, postId, Array.from(selected));
            onSaved?.({ isSaved: true, collectionIds: res.collection_ids || [] });
            onClose();
        } catch (err) {
            setError(err?.message || 'Failed to save.');
        } finally {
            setSaving(false);
        }
    };

    return createPortal(
        <div style={overlayStyle} onClick={onClose} role="dialog" aria-modal="true" aria-label="Save to collection">
            <div style={cardStyle} onClick={(e) => e.stopPropagation()}>
                <div style={headerStyle}>
                    <div style={{ fontSize: '16px', fontWeight: 700 }}>Save to collection</div>
                    <button type="button" onClick={onClose} aria-label="Close" style={ghostIconBtn}>
                        <FiX size={18} />
                    </button>
                </div>

                {error && <div style={errStyle}>{error}</div>}

                <div style={{ padding: '4px 4px 12px' }}>
                    {loading ? (
                        <div style={{ display: 'flex', justifyContent: 'center', padding: '30px 0', color: '#888' }}>
                            <FiLoader className="spin" size={22} />
                        </div>
                    ) : collections.length === 0 ? (
                        <div style={{ padding: '20px 12px', color: '#888', textAlign: 'center', fontSize: '13px' }}>
                            You don't have any collections yet.
                        </div>
                    ) : (
                        <ul style={listStyle}>
                            {collections.map((c) => {
                                const isChecked = c.is_default || selected.has(c.id);
                                return (
                                    <li key={c.id} style={{ listStyle: 'none' }}>
                                        <button
                                            type="button"
                                            onClick={() => toggle(c.id, c.is_default)}
                                            disabled={c.is_default}
                                            style={{
                                                ...rowBtn,
                                                cursor: c.is_default ? 'default' : 'pointer',
                                            }}
                                        >
                                            <span style={{
                                                width: '22px',
                                                height: '22px',
                                                borderRadius: '6px',
                                                background: isChecked ? '#007bff' : 'transparent',
                                                border: isChecked ? '1px solid #007bff' : '1px solid rgba(255,255,255,0.2)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                flexShrink: 0,
                                            }}>
                                                {isChecked && <FiCheck size={13} color="#fff" />}
                                            </span>
                                            <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {c.is_default && <FiStar size={11} color="#ffd060" />}
                                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                    {c.name}
                                                </span>
                                            </span>
                                            <span style={{ color: '#8a8a8a', fontSize: '12px', flexShrink: 0 }}>
                                                {c.count}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                <div style={dividerStyle} />

                {showCreate ? (
                    <form onSubmit={handleCreate} style={{ display: 'flex', gap: '8px', padding: '10px 14px' }}>
                        <input
                            autoFocus
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="Collection name"
                            maxLength={100}
                            disabled={creating}
                            style={inputStyle}
                        />
                        <button type="submit" disabled={creating || !newName.trim()} style={primaryBtn}>
                            {creating ? '…' : 'Create'}
                        </button>
                        <button type="button" onClick={() => { setShowCreate(false); setNewName(''); }} disabled={creating} style={ghostBtn}>
                            Cancel
                        </button>
                    </form>
                ) : (
                    <button type="button" onClick={() => setShowCreate(true)} style={createRowBtn}>
                        <FiPlus size={16} />
                        <span>New collection</span>
                    </button>
                )}

                <div style={footerStyle}>
                    <button type="button" onClick={onClose} disabled={saving} style={ghostBtn}>Cancel</button>
                    <button type="button" onClick={handleSave} disabled={saving || loading} style={primaryBtn}>
                        {saving ? 'Saving…' : 'Save'}
                    </button>
                </div>
            </div>
            <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } .spin { animation: spin 0.9s linear infinite; }`}</style>
        </div>,
        document.body,
    );
}

const overlayStyle = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 10000, padding: '16px', fontFamily: 'inherit',
};
const cardStyle = {
    background: '#1e1e1e', color: '#eaeaea',
    borderRadius: '14px', width: '100%', maxWidth: '420px',
    maxHeight: '85vh', display: 'flex', flexDirection: 'column',
    border: '1px solid rgba(255,255,255,0.08)',
    boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
};
const headerStyle = {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)',
    flexShrink: 0,
};
const errStyle = {
    margin: '10px 14px 0', padding: '8px 12px', borderRadius: '8px',
    background: 'rgba(240,71,71,0.14)', color: '#ff8080', fontSize: '13px',
};
const listStyle = {
    listStyle: 'none', margin: 0, padding: '4px 4px 0',
    maxHeight: '38vh', overflowY: 'auto',
};
const rowBtn = {
    display: 'flex', alignItems: 'center', gap: '12px',
    width: '100%', padding: '10px 12px',
    background: 'transparent', border: 'none', color: '#eaeaea',
    fontFamily: 'inherit', fontSize: '14px', textAlign: 'left',
    borderRadius: '8px', cursor: 'pointer',
};
const dividerStyle = {
    height: '1px', background: 'rgba(255,255,255,0.06)', margin: '0 14px',
};
const createRowBtn = {
    display: 'flex', alignItems: 'center', gap: '8px',
    width: '100%', padding: '12px 14px',
    background: 'transparent', border: 'none', color: '#74a0ff',
    fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, cursor: 'pointer',
};
const footerStyle = {
    display: 'flex', gap: '10px', justifyContent: 'flex-end',
    padding: '12px 14px', borderTop: '1px solid rgba(255,255,255,0.06)',
    flexShrink: 0,
};
const primaryBtn = {
    width: 'auto', padding: '9px 16px', borderRadius: '8px', border: 'none',
    background: '#007bff', color: '#fff', fontFamily: 'inherit', fontWeight: 600,
    fontSize: '14px', cursor: 'pointer',
};
const ghostBtn = {
    width: 'auto', padding: '9px 14px', borderRadius: '8px',
    border: '1px solid #444', background: 'transparent', color: '#ddd',
    fontFamily: 'inherit', fontWeight: 600, fontSize: '14px', cursor: 'pointer',
};
const ghostIconBtn = {
    width: 'auto', padding: '4px', background: 'transparent', border: 'none',
    color: '#aaa', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
const inputStyle = {
    flex: 1, width: '100%',
    padding: '9px 12px', borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.12)', background: '#2a2a2a',
    color: '#eaeaea', fontFamily: 'inherit', fontSize: '14px',
    outline: 'none', boxSizing: 'border-box',
};
