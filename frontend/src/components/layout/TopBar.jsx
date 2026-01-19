import "../../styles/TopBar.css";
import { FiMenu } from "react-icons/fi";

export default function TopBar({ showAdminButton = false, onMenuClick }) {
    return (
        <header className="topBar">
            <div className="searchBar">
                <input
                    type="text"
                    placeholder="Search"
                    aria-label="Search"
                />
            </div>
            {showAdminButton && (
                <button 
                    className="menuButton" 
                    onClick={onMenuClick} 
                    title="Menu"
                >
                    <FiMenu size={20} />
                </button>
            )}
        </header>
    );
}
