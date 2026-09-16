import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Send, Loader2 } from 'lucide-react';

/**
 * WhatsApp-style media caption editor.
 *
 * When the user picks multiple media files, we open this full-screen modal
 * so each item gets its own optional caption. On send, the parent receives
 * `[{ file, caption }]` in the picked order and dispatches one message per
 * item.
 *
 * Props:
 *   files      : File[]                    — media the user just picked
 *   onCancel   : () => void                — user closed without sending
 *   onSend     : (items) => Promise<void>  — user clicked Send; the returned
 *                                            promise gates the "Sending…" UI.
 */
export default function MediaCaptionModal({ files, onCancel, onSend }) {
    // Lazy init so URL.createObjectURL is only called once per mount.
    const [items, setItems] = useState(() =>
        files.map((file) => ({
            file,
            caption: '',
            previewUrl: URL.createObjectURL(file),
            kind: kindOf(file),
        }))
    );
    const [active, setActive] = useState(0);
    const [sending, setSending] = useState(false);
    const captionRef = useRef(null);

    // Clean up all created object URLs on unmount, no matter which state we
    // exited from. Uses a ref so the cleanup sees the latest items array.
    const itemsRef = useRef(items);
    itemsRef.current = items;
    useEffect(() => () => {
        itemsRef.current.forEach((it) => {
            try { URL.revokeObjectURL(it.previewUrl); } catch { /* noop */ }
        });
    }, []);

    // Auto-focus the caption input when the active item changes.
    useEffect(() => {
        captionRef.current?.focus();
    }, [active]);

    if (!items.length) {
        // Nothing left after removals — just close.
        onCancel?.();
        return null;
    }

    const goPrev = () => setActive((i) => Math.max(0, i - 1));
    const goNext = () => setActive((i) => Math.min(items.length - 1, i + 1));

    const removeActive = () => {
        if (items.length <= 1) {
            onCancel?.();
            return;
        }
        setItems((prev) => {
            const removed = prev[active];
            if (removed) {
                try { URL.revokeObjectURL(removed.previewUrl); } catch { /* noop */ }
            }
            return prev.filter((_, i) => i !== active);
        });
        // Clamp active to the new max index (length - 2 after we remove one).
        setActive((i) => Math.max(0, Math.min(i, items.length - 2)));
    };

    const updateCaption = (value) => {
        setItems((prev) => prev.map((it, i) => (i === active ? { ...it, caption: value } : it)));
    };

    const handleSend = async () => {
        if (sending || !items.length) return;
        setSending(true);
        try {
            await onSend(items.map(({ file, caption }) => ({ file, caption: caption.trim() })));
        } finally {
            setSending(false);
        }
    };

    const current = items[active];

    // Render into a portal at document.body so ancestor `backdrop-filter` /
    // `transform` styles can't create a containing block that traps our
    // `position: fixed` overlay (which was leaking the composer + header
    // through the modal).
    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Add captions"
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 10000,
                background: 'rgba(10, 10, 10, 0.96)',
                display: 'flex',
                flexDirection: 'column',
                color: '#eaeaea',
                fontFamily: 'inherit',
            }}
        >
            {/* Top bar */}
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)',
                flexShrink: 0,
            }}>
                <button type="button" onClick={onCancel} aria-label="Cancel" disabled={sending} style={btnGhost}>
                    <X size={22} />
                </button>
                <div style={{ fontSize: '14px', color: '#aaa', fontWeight: 500 }}>
                    {active + 1} of {items.length}
                </div>
                <button
                    type="button"
                    onClick={removeActive}
                    disabled={sending}
                    aria-label="Remove this media"
                    style={{ ...btnGhost, color: '#ff8080', fontSize: '13px', padding: '6px 10px', fontWeight: 600 }}
                >
                    Remove
                </button>
            </div>

            {/* Preview area */}
            <div style={{
                flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
                position: 'relative', overflow: 'hidden', minHeight: 0,
            }}>
                {items.length > 1 && active > 0 && (
                    <button type="button" onClick={goPrev} aria-label="Previous" disabled={sending} style={{ ...arrowBtn, left: '12px' }}>
                        <ChevronLeft size={22} />
                    </button>
                )}

                <div style={{
                    maxWidth: '100%', maxHeight: '100%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    padding: '8px',
                }}>
                    {current.kind === 'video' && (
                        <video key={current.previewUrl} src={current.previewUrl} controls playsInline style={mediaStyle} />
                    )}
                    {current.kind === 'audio' && (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', color: '#ccc' }}>
                            <div style={{ fontSize: '56px' }}>🎵</div>
                            <div style={{ fontSize: '13px', maxWidth: '280px', textAlign: 'center', wordBreak: 'break-word' }}>
                                {current.file.name}
                            </div>
                            <audio key={current.previewUrl} src={current.previewUrl} controls style={{ width: '280px' }} />
                        </div>
                    )}
                    {current.kind === 'image' && (
                        <img key={current.previewUrl} src={current.previewUrl} alt="preview" style={mediaStyle} />
                    )}
                </div>

                {items.length > 1 && active < items.length - 1 && (
                    <button type="button" onClick={goNext} aria-label="Next" disabled={sending} style={{ ...arrowBtn, right: '12px' }}>
                        <ChevronRight size={22} />
                    </button>
                )}
            </div>

            {/* Thumbnail strip */}
            {items.length > 1 && (
                <div style={{
                    display: 'flex', gap: '6px', padding: '10px 12px', overflowX: 'auto',
                    borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.35)',
                    flexShrink: 0,
                }}>
                    {items.map((it, i) => (
                        <button
                            key={it.previewUrl}
                            type="button"
                            onClick={() => setActive(i)}
                            disabled={sending}
                            aria-label={`Go to media ${i + 1}`}
                            style={{
                                flex: '0 0 auto',
                                width: '52px',
                                minWidth: '52px',    // beat global button rule
                                height: '52px',
                                borderRadius: '8px',
                                overflow: 'hidden',
                                background: '#222',
                                border: i === active ? '2px solid #4ea3ff' : '2px solid transparent',
                                cursor: sending ? 'default' : 'pointer',
                                padding: 0,
                                position: 'relative',
                                display: 'block',    // beat global button flex
                            }}
                        >
                            {it.kind === 'video' ? (
                                <video src={it.previewUrl} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : it.kind === 'audio' ? (
                                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px' }}>🎵</div>
                            ) : (
                                <img src={it.previewUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            )}
                            {it.caption?.trim() && (
                                <span
                                    aria-hidden="true"
                                    style={{
                                        position: 'absolute', bottom: '2px', right: '2px',
                                        background: '#4ea3ff', color: '#fff',
                                        width: '10px', height: '10px', borderRadius: '50%',
                                        fontSize: '8px',
                                    }}
                                />
                            )}
                        </button>
                    ))}
                </div>
            )}

            {/* Caption + Send */}
            <div style={{
                display: 'flex', alignItems: 'flex-end', gap: '10px',
                padding: '12px', borderTop: '1px solid rgba(255,255,255,0.06)', background: '#131313',
                flexShrink: 0,
                width: '100%',
                boxSizing: 'border-box',
            }}>
                <textarea
                    ref={captionRef}
                    value={current.caption}
                    onChange={(e) => updateCaption(e.target.value)}
                    placeholder="Add a caption for this media (optional)…"
                    rows={1}
                    maxLength={2000}
                    disabled={sending}
                    style={{
                        flex: 1,
                        minHeight: '44px',
                        maxHeight: '120px',
                        padding: '10px 14px',
                        borderRadius: '22px',
                        border: '1px solid rgba(255,255,255,0.08)',
                        background: '#1e1e1e',
                        color: '#eaeaea',
                        fontFamily: 'inherit',
                        fontSize: '14px',
                        resize: 'none',
                        outline: 'none',
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSend();
                        }
                    }}
                />
                <button
                    type="button"
                    onClick={handleSend}
                    disabled={sending}
                    aria-label={`Send ${items.length} media`}
                    title={`Send ${items.length} media`}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        width: 'auto',        // beat global `button { width: 100% }`
                        minWidth: '72px',
                        height: '48px',
                        padding: '0 18px',
                        borderRadius: '24px',
                        background: sending ? '#3a5a8a' : '#007bff',
                        color: '#fff',
                        border: 'none',
                        cursor: sending ? 'not-allowed' : 'pointer',
                        flexShrink: 0,
                        fontFamily: 'inherit',
                        fontWeight: 700,
                        fontSize: '14px',
                    }}
                >
                    {sending ? (
                        <>
                            <Loader2 size={18} style={{ animation: 'msgSpin 0.8s linear infinite' }} />
                            <span>Sending…</span>
                        </>
                    ) : (
                        <>
                            <Send size={18} />
                            <span>{items.length}</span>
                        </>
                    )}
                </button>
            </div>

            <style>{`
                @keyframes msgSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
            `}</style>
        </div>,
        document.body,
    );
}

function kindOf(file) {
    const t = (file?.type || '').toLowerCase();
    if (t.startsWith('image/')) return 'image';
    if (t.startsWith('video/')) return 'video';
    if (t.startsWith('audio/')) return 'audio';
    return 'image';
}

// NOTE: Auth.css sets a global `button { width: 100% }`, so every custom
// button here must explicitly set width:auto (or a fixed width) to prevent
// stretching across the flex row.
const btnGhost = {
    background: 'transparent',
    border: 'none',
    color: '#eaeaea',
    cursor: 'pointer',
    padding: '6px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: 'inherit',
    width: 'auto',
};

const arrowBtn = {
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)',
    width: '42px',
    height: '42px',
    borderRadius: '50%',
    background: 'rgba(0, 0, 0, 0.6)',
    color: '#fff',
    border: 'none',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
};

const mediaStyle = {
    maxWidth: '100%',
    maxHeight: 'calc(100vh - 280px)',
    objectFit: 'contain',
    borderRadius: '8px',
    background: '#000',
};
