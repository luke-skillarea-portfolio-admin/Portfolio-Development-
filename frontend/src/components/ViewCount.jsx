import { FiEye } from "react-icons/fi";

const compact = new Intl.NumberFormat(undefined, { notation: "compact" });

/**
 * Eye icon + view count, shown to the owner on their posts and folders.
 * Renders nothing when `views` is null (no analytics for this viewer).
 * `overlay` pins it to the bottom-left corner of a thumbnail.
 */
export default function ViewCount({ views, overlay = false }) {
    if (views == null) return null;
    return (
        <span
            className={`view-count${overlay ? " view-count--overlay" : ""}`}
            title={`${views} view${views === 1 ? "" : "s"}`}
        >
            <FiEye size={12} aria-hidden="true" />
            {compact.format(views)}
        </span>
    );
}
