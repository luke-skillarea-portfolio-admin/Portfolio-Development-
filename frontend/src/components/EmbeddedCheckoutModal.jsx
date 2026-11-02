import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";

/**
 * Popup hosting a Stripe Embedded Checkout instance. Closes only from the X or
 * Escape, so a stray tap outside can't throw away typed card details.
 */
export default function EmbeddedCheckoutModal({ checkout, onClose }) {
    const containerRef = useRef(null);

    useEffect(() => {
        checkout.mount(containerRef.current);
        return () => checkout.unmount();
    }, [checkout]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    return createPortal(
        <div className="checkoutModalOverlay">
            <div className="checkoutModal" role="dialog" aria-modal="true" aria-label="Complete your subscription">
                <div className="checkoutModal__header">
                    <h2>Complete your subscription</h2>
                    <button type="button" className="checkoutModal__close" onClick={onClose} aria-label="Close">
                        <FiX size={18} />
                    </button>
                </div>
                <div className="checkoutModal__body" ref={containerRef} />
            </div>
        </div>,
        document.body,
    );
}
