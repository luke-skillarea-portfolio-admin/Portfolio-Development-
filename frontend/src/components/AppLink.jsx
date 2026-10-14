import { navigateTo, profilePath, splitMentions } from "../utils/links";
import "../styles/Links.css";

/**
 * A real <a href> (copyable, opens in a new tab with Ctrl/Cmd-click) that
 * navigates inside the app on a plain click.
 */
export default function AppLink({ to, className, children, ...rest }) {
    const handleClick = (e) => {
        // Keep parent handlers (e.g. a caption's tap-to-expand) from firing.
        e.stopPropagation();
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigateTo(to);
    };
    return (
        <a href={to} className={className} onClick={handleClick} {...rest}>
            {children}
        </a>
    );
}

/** Link to a user's profile that keeps the surrounding text styling. */
export function ProfileLink({ username, className = '', children, ...rest }) {
    if (!username) return children;
    return (
        <AppLink to={profilePath(username)} className={`profile-link ${className}`.trim()} {...rest}>
            {children}
        </AppLink>
    );
}

/** Plain text with every @username rendered as a link to that profile. */
export function MentionText({ text }) {
    if (!text) return null;
    return (
        <>
            {splitMentions(text).map((part, i) => (
                typeof part === 'string' ? part : (
                    <AppLink key={i} to={profilePath(part.username)} className="mention-link">
                        @{part.username}
                    </AppLink>
                )
            ))}
        </>
    );
}
