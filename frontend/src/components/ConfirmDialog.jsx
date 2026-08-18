import { useEffect } from 'react';
import { FiAlertTriangle, FiX } from 'react-icons/fi';
import '../styles/ConfirmDialog.css';

/**
 * Themed confirmation dialog for destructive actions.
 *
 * Props:
 *   open           — boolean; renders nothing when false
 *   title          — short header (e.g. "Delete folder?")
 *   message        — body text; describe the action + consequences
 *   details        — optional secondary block, e.g. "3 videos and 2 photos will be permanently deleted."
 *   confirmLabel   — text for the destructive button (default "Delete")
 *   cancelLabel    — text for the safe button (default "Cancel")
 *   danger         — style the confirm button as destructive (default true)
 *   busy           — while true, buttons are disabled and confirm shows "Working…"
 *   onConfirm      — async; awaited so the dialog can show progress
 *   onCancel       — synchronous close
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  details,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel?.();
      if (e.key === 'Enter' && !busy) onConfirm?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onConfirm, onCancel]);

  if (!open) return null;

  return (
    <div className="confirm-dialog__overlay" role="presentation" onClick={busy ? undefined : onCancel}>
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-body"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="confirm-dialog__close"
          aria-label="Close"
          onClick={onCancel}
          disabled={busy}
        >
          <FiX size={18} />
        </button>

        <div className="confirm-dialog__icon" aria-hidden="true">
          <FiAlertTriangle size={28} />
        </div>

        <h2 id="confirm-dialog-title" className="confirm-dialog__title">{title}</h2>
        <p id="confirm-dialog-body" className="confirm-dialog__message">{message}</p>
        {details && <div className="confirm-dialog__details">{details}</div>}

        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="confirm-dialog__btn confirm-dialog__btn--ghost"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`confirm-dialog__btn ${danger ? 'confirm-dialog__btn--danger' : 'confirm-dialog__btn--primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
