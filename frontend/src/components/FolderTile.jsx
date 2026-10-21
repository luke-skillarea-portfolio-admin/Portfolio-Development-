import { useId, useRef } from "react";
import { FiMoreVertical } from "react-icons/fi";
import { folderItemCount, folderLeafName } from "../utils/folders";
import ViewCount from "./ViewCount";

const LONG_PRESS_MS = 500;

export function BlueFolderIcon({ size = 64 }) {
    const gradientId = useId();
    return (
        <svg width={size} height={Math.round(size * 0.78)} viewBox="0 0 64 50" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 12C4 9.79086 5.79086 8 8 8H26L30 14H56C58.2091 14 60 15.7909 60 18V42C60 44.2091 58.2091 46 56 46H8C5.79086 46 4 44.2091 4 42V12Z" fill={`url(#${gradientId})`} stroke="#5aa7ff" strokeWidth="1.2" />
            <defs>
                <linearGradient id={gradientId} x1="32" y1="8" x2="32" y2="46" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#6ec4ff" />
                    <stop offset="1" stopColor="#2f86ff" />
                </linearGradient>
            </defs>
        </svg>
    );
}

/**
 * Finder-style folder tile (preview thumbs or folder icon, name, item count).
 * Passing `onOptions` enables the three-dots button, right-click and
 * long-press to open the folder's options. `views` (optional) shows the
 * folder's view count to its owner.
 */
export default function FolderTile({ folder, onOpen, onOptions, views = null }) {
    const longPressTimer = useRef(null);
    const longPressed = useRef(false);
    const previews = folder.preview_images || [];
    const name = folderLeafName(folder);

    const startLongPress = () => {
        if (!onOptions) return;
        longPressed.current = false;
        longPressTimer.current = setTimeout(() => {
            longPressed.current = true;
            onOptions(folder);
        }, LONG_PRESS_MS);
    };
    const cancelLongPress = () => clearTimeout(longPressTimer.current);

    const handleClick = () => {
        // A long-press already opened the options; don't also open the folder.
        if (longPressed.current) {
            longPressed.current = false;
            return;
        }
        onOpen(folder);
    };

    const openOptions = (e) => {
        e.preventDefault();
        e.stopPropagation();
        onOptions(folder);
    };

    return (
        <button
            type="button"
            className="folder-tile"
            onClick={handleClick}
            onContextMenu={onOptions ? openOptions : undefined}
            onMouseDown={startLongPress}
            onMouseUp={cancelLongPress}
            onMouseLeave={cancelLongPress}
            onTouchStart={startLongPress}
            onTouchEnd={cancelLongPress}
        >
            <div className="folder-tile__preview">
                {previews.length === 0 ? (
                    <div className="folder-tile__icon">
                        <BlueFolderIcon size={64} />
                    </div>
                ) : (
                    <div className="folder-tile__thumbs">
                        {previews.slice(0, 3).map((url, i) => (
                            <div key={i} className="folder-tile__thumb">
                                <img src={url} alt="" loading="lazy" onError={(e) => { e.target.style.display = 'none'; }} />
                            </div>
                        ))}
                    </div>
                )}
            </div>
            <div className="folder-tile__label">{name}</div>
            <div className="folder-tile__count">
                {folderItemCount(folder)}
                <ViewCount views={views} />
            </div>
            {onOptions && (
                <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Folder options for ${name}`}
                    className="folder-tile__options"
                    onClick={openOptions}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openOptions(e); }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                >
                    <FiMoreVertical size={16} />
                </span>
            )}
        </button>
    );
}
