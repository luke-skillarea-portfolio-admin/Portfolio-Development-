import "../../styles/TopBar.css";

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
                    ⬛
                </button>
            )}
        </header>
    );
}
