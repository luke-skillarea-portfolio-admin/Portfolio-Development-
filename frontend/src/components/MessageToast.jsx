import { useEffect, useState } from 'react';
import { FiMessageSquare, FiX } from 'react-icons/fi';

/**
 * Global in-app toast for new messages. Listens for the `new-message-toast`
 * custom event on window and shows a card in the top-right corner. Auto-
 * dismisses after 5 seconds. Click the card body to trigger onNavigate; click
 * the X to dismiss. Shows regardless of tab focus — the browser-notification
 * popup only fires when the tab is hidden, so this fills the gap.
 *
 * Event payload: { title?: string, body?: string, onClick?: () => void }
 */
export default function MessageToast() {
    const [toast, setToast] = useState(null);

    useEffect(() => {
        const handler = (e) => {
            const detail = e.detail || {};
            setToast({
                id: Date.now(),
                title: detail.title || 'New message',
                body: detail.body || 'You have a new message',
                onClick: detail.onClick,
            });
        };
        window.addEventListener('new-message-toast', handler);
        return () => window.removeEventListener('new-message-toast', handler);
    }, []);

    useEffect(() => {
        if (!toast) return;
        const timeout = setTimeout(() => setToast(null), 5000);
        return () => clearTimeout(timeout);
    }, [toast]);

    if (!toast) return null;

    return (
        <div
            role="status"
            aria-live="polite"
            onClick={() => {
                if (toast.onClick) toast.onClick();
                setToast(null);
            }}
            style={{
                position: 'fixed',
                top: '20px',
                right: '20px',
                zIndex: 10000,
                background: '#1f1f1f',
                color: '#eaeaea',
                borderRadius: '12px',
                padding: '14px 16px',
                minWidth: '280px',
                maxWidth: '360px',
                boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                border: '1px solid rgba(0,123,255,0.35)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                cursor: 'pointer',
                animation: 'msgToastIn 0.25s ease-out',
            }}
        >
            <style>{`
                @keyframes msgToastIn {
                    from { opacity: 0; transform: translateY(-8px); }
                    to   { opacity: 1; transform: translateY(0); }
                }
            `}</style>
            <div
                style={{
                    width: '36px', height: '36px', borderRadius: '50%',
                    background: 'rgba(0,123,255,0.18)', color: '#4ea3ff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0,
                }}
            >
                <FiMessageSquare size={18} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '2px' }}>
                    {toast.title}
                </div>
                <div style={{ fontSize: '13px', color: '#c9c9c9', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {toast.body}
                </div>
            </div>
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setToast(null); }}
                aria-label="Dismiss"
                style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#888',
                    cursor: 'pointer',
                    padding: '2px',
                    display: 'flex',
                    alignItems: 'center',
                }}
            >
                <FiX size={16} />
            </button>
        </div>
    );
}
