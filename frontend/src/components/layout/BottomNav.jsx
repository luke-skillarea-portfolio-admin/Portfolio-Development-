import "../../styles/BottomNav.css";
import { BOTTOM_NAV_ITEMS } from "../../constants/navigation";

export default function BottomNav() {
    return (
        <nav className="bottomNav">
            {BOTTOM_NAV_ITEMS.map((item) => {
                const Icon = item.icon;

                return (
                    <button
                        key={item.key}
                        className="bottomNavItem"
                        aria-label={item.label}
                    >
                        <Icon size={22} strokeWidth={1.75} />
                        <span>{item.label}</span>
                    </button>
                );
            })}
        </nav>
    );
}
