// Shareable links: /@username for profiles, /p/<video|photo>/<id> for posts.
// App.jsx maps these paths to pages and keeps the address bar in sync.

export const POST_TYPES = ['video', 'photo'];

export const profilePath = (username) => `/@${encodeURIComponent(username)}`;

export const postPath = (postType, postId) => `/p/${postType}/${postId}`;

export const absoluteUrl = (path) => `${window.location.origin}${path}`;

/** Thumbnail for a post's share preview: its first image (videos have none). */
export function postPreviewImage(post) {
    const first = post?.images?.[0];
    return first && first.media_type !== 'video' ? first.image_url : undefined;
}

/** Parse a pathname into a route, or null when it isn't a profile/post link. */
export function parseRoutePath(pathname) {
    const profile = pathname.match(/^\/@([^/]+)\/?$/);
    if (profile) {
        try {
            return { page: 'profile', username: decodeURIComponent(profile[1]) };
        } catch {
            return null; // malformed %-escape
        }
    }
    const post = pathname.match(/^\/p\/(video|photo)\/(\d+)\/?$/);
    if (post) return { page: 'post', postType: post[1], postId: Number(post[2]) };
    return null;
}

/**
 * Navigate to an in-app path without a page reload. App.jsx listens for
 * `popstate` and opens the matching page, so links work from any component.
 */
export function navigateTo(path) {
    if (window.location.pathname === path) return;
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
}

// @mentions: Instagram-style handles — letters, digits, "_", "." and "-",
// not starting/ending with "." or "-", and not preceded by a word character
// (so emails like a@b.com are not treated as mentions).
const MENTION_RE = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?)/g;

/** Split text into plain strings and { username } mention parts. */
export function splitMentions(text) {
    const parts = [];
    let last = 0;
    for (const match of String(text).matchAll(MENTION_RE)) {
        const start = match.index + match[1].length;
        if (start > last) parts.push(text.slice(last, start));
        parts.push({ username: match[2] });
        last = start + 1 + match[2].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
}

/**
 * Turn @mentions inside already-sanitized HTML into profile links. Works on
 * text nodes only, so tags and attributes are never touched; the anchors are
 * built here from validated usernames.
 */
export function linkifyMentionsHtml(html) {
    if (!html || !html.includes('@')) return html;
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstChild;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    textNodes.forEach((node) => {
        const parts = splitMentions(node.textContent);
        if (!parts.some((p) => typeof p !== 'string')) return;
        const fragment = doc.createDocumentFragment();
        parts.forEach((part) => {
            if (typeof part === 'string') {
                fragment.append(part);
            } else {
                const a = doc.createElement('a');
                a.className = 'mention-link';
                a.href = profilePath(part.username);
                a.textContent = `@${part.username}`;
                fragment.append(a);
            }
        });
        node.replaceWith(fragment);
    });
    return root.innerHTML;
}
