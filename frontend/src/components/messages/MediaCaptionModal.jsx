import { useEffect, useMemo, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Send } from 'lucide-react';

/**
 * WhatsApp-style media caption editor.
 *
 * When the user picks multiple media files, we open this full-screen modal
 * instead of the inline single-file preview. Each item gets its own caption
 * input; on send, the parent receives `[{ file, caption }]` and dispatches
 * one message per item.
 *
 * Props:
 *   files      : File[]                    — media the user just picked
 *   onCancel   : () => void                — user closed without sending
 *   onSend     : (items) => Promise<void>  — user clicked Send N; items is
 *                                            [{ file, caption }] in the same
 *                                            order the user picked them.
 */
export default function MediaCaptionModal({ files, onCancel, onSend }) {
    // Build items once. Preview URLs are revoked in the cleanup effect.
    const initial = useMemo(
        () => files.map((file) => ({
            file,
            caption: '',
            previewUrl: URL.createObjectURL(file),
            kind: kindOf(file),
        })),
        [files]
    );
    const [items, setItems] = useState(initial);
    const [active, setActive] = useState(0);
    const [sending, setSending] = useState(false);
    const captionRef = useRef(null);

    useEffect(() => {
        return () => {
            initial.forEach((it) => URL.revokeObjectURL(it.previewUrl));
        };
    }, [initial]);

    // Auto-focus the caption input when the active item changes.
    useEffect(() => {
        captionRef.current?.focus();
    }, [active]);

    const goPrev = () => setActive((i) => Math.max(0, i - 1));
    const goNext = () => setActive((i) => Math.min(items.length - 1, i + 1));

    const removeActive = () => {
        if (items.length <= 1) {
            onCancel();
            return;
        }
        setItems((prev) => {
            const next = prev.filter((_, i) => i !== active);
            return next;
        });
        setActive((i) => Math.max(0, Math.min(i, items.length - 2)));
    };

    const updateCaption = (value) => {
        setItems((prev) => prev.map((it, i) => (i === active ? { ...it, caption: value } : it)));
    };

    const handleSend = async () => {
        if (sending) return;
        setSending(true);
        try {
            await onSend(items.map(({ file, caption }) => ({ file, caption: caption.trim() })));
        } finally {
            setSending(false);
        }
    };

    const current = items[active];

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Add captions to your media"
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 10000,
                background: 'rgba(10, 10, 10, 0.94)',
                display: 'flex',
                flexDirection: 'column',
                color: '#eaeaea',
                fontFamily: 'inherit',
            }}
        >
            {/* Top bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <button
                    type="button"
                    onClick={onCancel}
                    aria-label="Cancel"
                    disabled={sending}
                    style={btnGhost}
                >
                    <X size={22} />
                </button>
                <div style={{ fontSize: '14px', color: '#aaa' }}>
                    {active + 1} / {items.length}
                </div>
                <button
                    type="button"
                    onClick={removeActive}
                    disabled={sending}
                    aria-label="Remove this media"
                    style={{ ...btnGhost, color: '#ff8080', fontSize: '13px', padding: '6px 10px' }}
                >
                    Remove
                </button>
            </div>

            {/* Preview area */}
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden', minHeight: 0 }}>
                {items.length > 1 && active > 0 && (
                    <button type="button" onClick={goPrev} aria-label="Previous" style={{ ...arrowBtn, left: '12px' }}>
                        <ChevronLeft size={22} />
                    </button>
                )}

                <div style={{ maxWidth: '100%', maxHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px' }}>
                    {current.kind === 'video' && (
                        <video src={current.previewUrl} controls playsInline style={mediaStyle} />
                    )}
                    {current.kind === 'audio' && (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', color: '#ccc' }}>
                            <div style={{ fontSize: '48px' }}>🎵</div>
                            <div style={{ fontSize: '13px' }}>{current.file.name}</div>
                            <audio src={current.previewUrl} controls style={{ width: '280px' }} />
                        </div>
                    )}
                    {current.kind === 'image' && (
                        <img src={current.previewUrl} alt="preview" style={mediaStyle} />
                    )}
                </div>

                {items.length > 1 && active < items.length - 1 && (
                    <button type="button" onClick={goNext} aria-label="Next" style={{ ...arrowBtn, right: '12px' }}>
                        <ChevronRight size={22} />
                    </button>
                )}
            </div>

            {/* Thumbnail strip */}
            {items.length > 1 && (
                <div style={{ display: 'flex', gap: '6px', padding: '10px 12px', overflowX: 'auto', borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.35)' }}>
                    {items.map((it, i) => (
                        <button
                            key={i}
                            type="button"
                            onClick={() => setActive(i)}
                            aria-label={`Go to media ${i + 1}`}
                            style={{
                                flex: '0 0 auto',
                                width: '52px',
                                height: '52px',
                                borderRadius: '8px',
                                overflow: 'hidden',
                                background: '#222',
                                border: i === active ? '2px solid #4ea3ff' : '2px solid transparent',
                                cursor: 'pointer',
                                padding: 0,
                            }}
                        >
                            {it.kind === 'video' ? (
                                <video src={it.previewUrl} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : it.kind === 'audio' ? (
                                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px' }}>🎵</div>
                            ) : (
                                <img src={it.previewUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            )}
                        </button>
                    ))}
                </div>
            )}

            {/* Caption row + Send */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px', padding: '12px', borderTop: '1px solid rgba(255,255,255,0.06)', background: '#131313' }}>
                <textarea
                    ref={captionRef}
                    value={current.caption}
                    onChange={(e) => updateCaption(e.target.value)}
                    placeholder="Add a caption (optional)…"
                    rows={1}
                    maxLength={2000}
                    disabled={sending}
                    style={{
                        flex: 1,
                        minHeight: '42px',
                        maxHeight: '120px',
                        padding: '10px 14px',
                        borderRadius: '20px',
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
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        background: sending ? '#3a5a8a' : '#007bff',
                        color: '#fff',
                        border: 'none',
                        cursor: sending ? 'not-allowed' : 'pointer',
                        flexShrink: 0,
                        fontFamily: 'inherit',
                        fontWeight: 700,
                        fontSize: '13px',
                    }}
                >
                    {sending ? '…' : <Send size={20} />}
                </button>
            </div>
        </div>
    );
}

function kindOf(file) {
    const t = (file?.type || '').toLowerCase();
    if (t.startsWith('image/')) return 'image';
    if (t.startsWith('video/')) return 'video';
    if (t.startsWith('audio/')) return 'audio';
    return 'image';
}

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
};

const arrowBtn = {
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)',
    width: '42px',
    height: '42px',
    borderRadius: '50%',
    background: 'rgba(0, 0, 0, 0.55)',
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
    maxHeight: 'calc(100vh - 260px)',
    objectFit: 'contain',
    borderRadius: '8px',
    background: '#000',
};
