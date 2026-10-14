import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FiCheck, FiCopy, FiMail, FiMessageCircle, FiMoreHorizontal, FiX } from "react-icons/fi";
import { FaFacebookF, FaLinkedinIn, FaRedditAlien, FaTelegramPlane, FaWhatsapp } from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";
import { absoluteUrl } from "../utils/links";
import "../styles/ShareSheet.css";

const enc = encodeURIComponent;

// Each platform's public share URL, rendered as a plain link. `inApp`
// targets (mail/sms) open the device's own app instead of a new tab.
const PLATFORMS = [
    { key: 'whatsapp', label: 'WhatsApp', Icon: FaWhatsapp, color: '#25D366', href: (url, text) => `https://wa.me/?text=${enc(`${text} ${url}`)}` },
    { key: 'facebook', label: 'Facebook', Icon: FaFacebookF, color: '#1877F2', href: (url) => `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
    { key: 'x', label: 'X', Icon: FaXTwitter, color: '#000000', href: (url, text) => `https://twitter.com/intent/tweet?url=${enc(url)}&text=${enc(text)}` },
    { key: 'telegram', label: 'Telegram', Icon: FaTelegramPlane, color: '#229ED9', href: (url, text) => `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}` },
    { key: 'linkedin', label: 'LinkedIn', Icon: FaLinkedinIn, color: '#0A66C2', href: (url) => `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
    { key: 'reddit', label: 'Reddit', Icon: FaRedditAlien, color: '#FF4500', href: (url, text) => `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(text)}` },
    { key: 'email', label: 'Email', Icon: FiMail, color: '#5f6b7a', inApp: true, href: (url, text) => `mailto:?subject=${enc(text)}&body=${enc(`${text}\n${url}`)}` },
    { key: 'sms', label: 'Messages', Icon: FiMessageCircle, color: '#34C759', inApp: true, touchOnly: true, href: (url, text) => `sms:?&body=${enc(`${text} ${url}`)}` },
];

const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches;

/**
 * Instagram/Facebook-style share sheet for an in-app path: copy the link or
 * send it straight to a platform. Bottom sheet on phones, dialog on desktop.
 */
export default function ShareSheet({ path, title, image, onClose }) {
    const url = absoluteUrl(path);
    const [copied, setCopied] = useState(false);
    const [touch] = useState(isTouchDevice);
    const canNativeShare = touch && !!navigator.share;
    const platforms = PLATFORMS.filter((p) => !p.touchOnly || touch);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2000);
        return () => clearTimeout(timer);
    }, [copied]);

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
        } catch {
            // Clipboard blocked (e.g. insecure context): select the field so the user can copy it.
            document.getElementById('share-sheet-link')?.select();
        }
    };

    const nativeShare = async () => {
        try {
            await navigator.share({ title, url });
            onClose();
        } catch {
            // Dismissed by the user — keep the sheet open.
        }
    };

    return createPortal(
        <div className="share-sheet-overlay" onClick={onClose}>
            <div
                className="share-sheet"
                role="dialog"
                aria-modal="true"
                aria-label="Share"
                onClick={(e) => e.stopPropagation()}
            >
                <header className="share-sheet__header">
                    <h2>Share</h2>
                    <button type="button" className="share-sheet__close" onClick={onClose} aria-label="Close">
                        <FiX size={20} />
                    </button>
                </header>

                <div className="share-sheet__preview">
                    {image && <img src={image} alt="" />}
                    <span>{title}</span>
                </div>

                <div className="share-sheet__link">
                    <input id="share-sheet-link" type="text" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link" />
                    <button type="button" onClick={copyLink} className={copied ? 'is-copied' : ''}>
                        {copied ? <FiCheck size={16} /> : <FiCopy size={16} />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                </div>

                <div className="share-sheet__targets">
                    {platforms.map((platform) => (
                        <a
                            key={platform.key}
                            className="share-sheet__target"
                            href={platform.href(url, title)}
                            {...(platform.inApp ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
                        >
                            <span className="share-sheet__icon" style={{ background: platform.color }}>
                                <platform.Icon size={20} />
                            </span>
                            <span>{platform.label}</span>
                        </a>
                    ))}
                    {canNativeShare && (
                        <button type="button" className="share-sheet__target" onClick={nativeShare}>
                            <span className="share-sheet__icon share-sheet__icon--more"><FiMoreHorizontal size={20} /></span>
                            <span>More</span>
                        </button>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}
