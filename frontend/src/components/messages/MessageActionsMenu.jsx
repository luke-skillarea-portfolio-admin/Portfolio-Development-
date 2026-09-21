import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Reply, Copy, Flag, Trash2 } from 'lucide-react';

/**
 * Small anchored popover shown when the user clicks the three-dots icon on
 * a chat message. Fixed-position, rendered via a portal so the
 * `backdrop-filter: blur` on the conversation header and other stacking-
 * context ancestors don't clip it.
 *
 * The menu positions itself relative to the anchor's viewport rect and flips
 * up/down or left/right so it always stays fully on-screen. Click-away and
 * Escape both close it.
 *
 * Props:
 *   anchorRect  : DOMRect  — bounding rect of the three-dots icon
 *   isOwnMessage: boolean  — controls the last item (Delete vs Report)
 *   canCopy     : boolean  — hide Copy for attachment-only messages
 *   onReply     : () => void
 *   onCopy      : () => void
 *   onReport    : () => void
 *   onDelete    : () => void
 *   onClose     : () => void
 */
export default function MessageActionsMenu({
    anchorRect,
    isOwnMessage,
    canCopy,
    onReply,
    onCopy,
    onReport,
    onDelete,
    onClose,
}) {
    const [pos, setPos] = useState(null);
    const menuRef = useRef(null);

    // Position after the menu is in the DOM so we can measure its size.
    useLayoutEffect(() => {
        if (!anchorRect || !menuRef.current) return;
        const menu = menuRef.current.getBoundingClientRect();
        const margin = 8;
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        // Vertical: prefer below the anchor; flip above if it would overflow.
        let top = anchorRect.bottom + margin;
        if (top + menu.height > vh - margin) {
            top = Math.max(margin, anchorRect.top - menu.height - margin);
        }

        // Horizontal: right-align the menu to the anchor's right edge; if
        // that pushes off-screen, left-align instead.
        let left = anchorRect.right - menu.width;
        if (left < margin) left = margin;
        if (left + menu.width > vw - margin) left = vw - menu.width - margin;

        setPos({ top, left });
    }, [anchorRect]);

    // Close on click-away or Escape.
    useEffect(() => {
        const onDown = (e) => {
            if (!menuRef.current) return;
            if (!menuRef.current.contains(e.target)) onClose?.();
        };
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('touchstart', onDown, { passive: true });
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('touchstart', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [onClose]);

    return createPortal(
        <div
            ref={menuRef}
            role="menu"
            aria-label="Message actions"
            style={{
                position: 'fixed',
                top: pos ? pos.top : -9999,
                left: pos ? pos.left : -9999,
                zIndex: 10000,
                minWidth: '180px',
                background: '#1f1f1f',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '12px',
                padding: '6px',
                boxShadow: '0 12px 40px rgba(0,0,0,0.55)',
                fontFamily: 'inherit',
                color: '#eaeaea',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                visibility: pos ? 'visible' : 'hidden',   // hide until measured
            }}
        >
            <MenuItem icon={<Reply size={16} />} label="Reply" onClick={() => { onClose?.(); onReply?.(); }} />
            <MenuItem
                icon={<Copy size={16} />}
                label="Copy"
                disabled={!canCopy}
                onClick={() => { onClose?.(); if (canCopy) onCopy?.(); }}
            />
            {isOwnMessage ? (
                <MenuItem icon={<Trash2 size={16} />} label="Delete" danger onClick={() => { onClose?.(); onDelete?.(); }} />
            ) : (
                <MenuItem icon={<Flag size={16} />} label="Report" danger onClick={() => { onClose?.(); onReport?.(); }} />
            )}
        </div>,
        document.body,
    );
}

function MenuItem({ icon, label, onClick, danger, disabled }) {
    return (
        <button
            type="button"
            role="menuitem"
            onClick={onClick}
            disabled={disabled}
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                background: 'transparent',
                border: 'none',
                color: disabled ? '#666' : danger ? '#ff8080' : '#eaeaea',
                fontFamily: 'inherit',
                fontSize: '14px',
                fontWeight: 500,
                cursor: disabled ? 'not-allowed' : 'pointer',
                borderRadius: '8px',
                textAlign: 'left',
                width: '100%',
                transition: 'background 0.12s',
            }}
            onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
        >
            {icon}
            <span>{label}</span>
        </button>
    );
}
