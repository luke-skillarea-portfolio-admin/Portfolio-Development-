import "../../styles/BottomNav.css";
import {useNavigate} from "react-router-dom";
import { BOTTOM_NAV_DEFAULT,
          BOTTOM_NAV_PROFILE
       } from "../../constants/navigation";


export default function BottomNav({ variant = "default" }) {
    const items =
        variant === "profile"
            ? BOTTOM_NAV_PROFILE
            : BOTTOM_NAV_DEFAULT;

    const  navigate  = useNavigate();

    function handleNav(key) {
        if (key === "post") {
            navigate("/profile", {
                state: { openUploader: true }
            });
            return;
        }

        if (key === "profile") navigate("/profile");
        if (key === "settings") navigate("/profile");
      //  if (key === "messages") navigate("/messages");
        if (key === "feed") navigate("/");
    }
    return (
        <nav className="bottomNav">
            {items.map((item) => {
                const Icon = item.icon;
                const isActive =
                    variant === "profile" && item.key === "settings";

                return (
                    <button
                        key={item.key}
                        className={`bottomNavItem ${isActive ? "active" : ""}`}
                        aria-label={item.label}
                        onClick={() => handleNav(item.key)}
                    >
                        <Icon size={22} strokeWidth={1.75} />
                        <span>{item.label}</span>
                    </button>
                );
            })}
        </nav>
    );
}
