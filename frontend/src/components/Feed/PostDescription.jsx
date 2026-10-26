import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { MentionText } from '../AppLink';

/**
 * One-line post caption. Shows "See more" only when the caption doesn't fit,
 * which opens the full text in a DescriptionSheet.
 */
export function PostDescription({ text, onSeeMore }) {
  const textRef = useRef(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return undefined;
    // Newlines collapse into the single line, so they count as "more" too.
    const measure = () => setOverflows(el.scrollWidth > el.clientWidth || text.includes('\n'));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  if (!text) return null;
  return (
    <div className="feedDesc">
      <span ref={textRef} className="feedDesc__text">
        <MentionText text={text} />
      </span>
      {overflows && (
        <button
          type="button"
          className="seeMoreBtn"
          onClick={(e) => {
            e.stopPropagation();
            onSeeMore();
          }}
        >
          See more
        </button>
      )}
    </div>
  );
}

/** Bottom sheet with a frosted-glass background showing a post's full caption. */
export function DescriptionSheet({ username, text, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="descSheetOverlay" onClick={onClose}>
      <div
        className="descSheet"
        role="dialog"
        aria-modal="true"
        aria-label="Post description"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="descSheet__handle" aria-hidden="true" />
        <div className="descSheet__header">
          <span className="descSheet__user">@{username}</span>
          <button type="button" className="descSheet__close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="descSheet__body">
          <MentionText text={text} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
