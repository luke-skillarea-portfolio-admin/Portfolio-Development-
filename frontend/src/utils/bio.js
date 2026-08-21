import DOMPurify from 'dompurify';

// Mirror of backend `BIO_ALLOWED_TAGS` — kept intentionally identical so what
// we render matches what the server accepts.
export const BIO_ALLOWED_TAGS = ['b', 'strong', 'i', 'em', 'u', 'br'];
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
