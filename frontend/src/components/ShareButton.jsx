import { useState } from "react";
import { FiShare2 } from "react-icons/fi";
import ShareSheet from "./ShareSheet";
import "../styles/Links.css";

/**
 * Icon button that opens the share sheet for an in-app path
 * (e.g. profilePath(username) or postPath(type, id)).
 */
export default function ShareButton({ path, title, image, label = 'Share', className = 'share-btn', iconSize = 18 }) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                className={className}
                onClick={(e) => { e.stopPropagation(); setOpen(true); }}
                aria-label={label}
                title={label}
            >
                <FiShare2 size={iconSize} />
            </button>
            {open && <ShareSheet path={path} title={title} image={image} onClose={() => setOpen(false)} />}
        </>
    );
}
