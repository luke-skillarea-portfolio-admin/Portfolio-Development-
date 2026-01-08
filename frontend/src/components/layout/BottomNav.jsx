import "../../styles/BottomNav.css";
import { BOTTOM_NAV_ITEMS } from "../../constants/navigation";

export default function BottomNav() {
    return (
        <nav className="bottomNav">
            {BOTTOM_NAV_ITEMS.map((item) => (
                <button
                    key={item.key}
                    className="bottomNavItem"
                    aria-label={item.label}
                >
                    {item.icon ? item.icon : item.label}
                </button>
            ))}
        </nav>
    );
}
