import { useLayoutEffect, useRef, useState } from 'react';
import { sanitizeBioHtml, bioPlainTextLength } from '../utils/bio';

/**
 * Renders a sanitized bio with formatting (bold/italic/underline, lists,
 * paragraphs, line breaks) preserved. Long bios collapse to `maxLines` lines
 * with a "Read more" toggle; short bios render as-is with no toggle.
 *
 * We measure whether truncation is actually needed after the first paint by
 * comparing scrollHeight to clientHeight — that way single-line short bios
 * never show a useless "Read more" button.
 */
export default function BioDisplay({ html, maxLines = 4, className = '', style = {} }) {
  const contentRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const clean = sanitizeBioHtml(html || '');

  // Skip the DOM measurement pass entirely for obviously-short bios. Saves
  // one layout hit and avoids a flicker on profiles that will never truncate.
  const likelyShort = bioPlainTextLength(clean) < 160;

  useLayoutEffect(() => {
    if (likelyShort || !contentRef.current) {
      setOverflowing(false);
      return;
    }
    const el = contentRef.current;
    // A small slop margin (2px) avoids sub-pixel rounding flipping this on
    // and off between renders.
    setOverflowing(el.scrollHeight - el.clientHeight > 2);
  }, [clean, maxLines, likelyShort]);

  if (!clean) return null;

  const collapsedStyle = !expanded
    ? {
        display: '-webkit-box',
        WebkitLineClamp: maxLines,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }
    : {};

  return (
    <div className={className} style={style}>
      <div
        ref={contentRef}
        className="bio-rendered"
        style={collapsedStyle}
        dangerouslySetInnerHTML={{ __html: clean }}
      />
      {(overflowing || expanded) && !likelyShort && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setExpanded(v => !v); }}
          style={{
            marginTop: 6,
            padding: 0,
            background: 'transparent',
            border: 'none',
            color: '#4aa4ff',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {expanded ? 'Read less' : 'Read more'}
        </button>
      )}
    </div>
  );
}
