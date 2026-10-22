const LABELS = { pending: "Pending approval", declined: "Declined" };

/**
 * Pill on an agency talent's own post while it waits for (or was refused)
 * agency approval. Approved posts — everything else — render nothing.
 */
export default function ApprovalBadge({ status }) {
    const label = LABELS[status];
    if (!label) return null;
    return <span className={`approval-badge approval-badge--${status}`}>{label}</span>;
}
