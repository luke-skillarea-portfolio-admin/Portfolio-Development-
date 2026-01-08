import "../../styles/TopBar.css";

export default function TopBar() {
    return (
        <header className="topBar">
            <div className="searchBar">
                <input
                    type="text"
                    placeholder="Begin Search"
                    aria-label="Search"
                />
            </div>
        </header>
    );
}
