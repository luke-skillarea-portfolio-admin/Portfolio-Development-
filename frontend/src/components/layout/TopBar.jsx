import "../../styles/TopBar.css";
import { FiSettings } from "react-icons/fi";

export default function TopBar({ onAdminClick, showAdminButton = false }) {
    return (
        <header className="topBar">
            <div className="searchBar">
                <input
                    type="text"
                    placeholder="Begin Search"
                    aria-label="Search"
                />
            </div>
            {showAdminButton && (
                <button className="adminButton" onClick={onAdminClick} title="Admin Dashboard">
                    <FiSettings size={20} />
                </button>
            )}
        </header>
    );
}
