import { useEffect } from 'react';
import { FiCheck, FiAlertTriangle, FiX } from 'react-icons/fi';
import '../styles/ConfirmDialog.css';

/**
 * Themed single-button notice dialog. Same look-and-feel as ConfirmDialog
 * but for one-way notifications (info/success/error) with a single "OK" button.
 *
 * Props:
 *   open     — boolean; renders nothing when false
 *   kind     — 'ok' | 'err' (icon + accent color). Default 'ok'.
 *   title    — short header
 *   message  — body text
 *   okLabel  — button label (default "OK")
 *   onClose  — called when user dismisses (button, X, overlay, Enter, Escape)
 */
export default function NoticeDialog({
  open,
  kind = 'ok',
  title,
  message,
  okLabel = 'OK',
  onClose,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isErr = kind === 'err';
  const iconStyle = isErr
    ? { background: 'rgba(240, 71, 71, 0.12)', color: '#ff8080' }
    : { background: 'rgba(45, 175, 95, 0.15)', color: '#7dd598' };
  const Icon = isErr ? FiAlertTriangle : FiCheck;

  return (
    <div className="confirm-dialog__overlay" role="presentation" onClick={onClose}>
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="notice-dialog-title"
        aria-describedby="notice-dialog-body"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          type="button"
          className="confirm-dialog__close"
          aria-label="Close"
          onClick={onClose}
        >
          <FiX size={18} />
        </div>

        <div className="confirm-dialog__icon" style={iconStyle} aria-hidden="true">
          <Icon size={28} />
        </div>

        {title && <h2 id="notice-dialog-title" className="confirm-dialog__title">{title}</h2>}
        <p id="notice-dialog-body" className="confirm-dialog__message">{message}</p>

        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="confirm-dialog__btn confirm-dialog__btn--primary"
            onClick={onClose}
            autoFocus
          >
            {okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
