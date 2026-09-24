import DOMPurify from 'dompurify';

// Mirror of backend `BIO_ALLOWED_TAGS` — kept intentionally identical so what
// we render matches what the server accepts.
export const BIO_ALLOWED_TAGS = ['b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'ul', 'ol', 'li'];
export const BIO_MAX_LENGTH = 2000;

/**
 * Sanitize a bio string for safe rendering. Removes any tag or attribute not in
 * the allowlist. Belt-and-braces: the backend already sanitized on save.
 */
export function sanitizeBioHtml(raw) {
  return DOMPurify.sanitize(String(raw || ''), {
    ALLOWED_TAGS: BIO_ALLOWED_TAGS,
    ALLOWED_ATTR: [],
  });
}

/**
 * Rough plain-text length of a bio HTML string. Used to decide whether the
 * "Read more" toggle needs to render at all — cheap to compute and only needs
 * to be a good enough signal, not exact.
 */
export function bioPlainTextLength(html) {
  if (!html) return 0;
  return String(html).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim().length;
}
