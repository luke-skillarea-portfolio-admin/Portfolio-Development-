import BottomNav from "../layout/BottomNav";
import "../../styles/AdminAnalytics.css";

export default function UserList({ users, userType, onBack }) {
    const formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    };

    const getTitle = () => {
        switch (userType) {
            case "user":
                return "Users";
            case "talent":
                return "Talents";
            case "agency":
                return "Agencies";
            default:
                return "Users";
        }
    };

    return (
        <div className="appShell">
            <div className="admin-analytics-page">
                <div className="admin-top-bar">
                    <button className="back-to-feed-button" onClick={onBack}>
                        ← Back to Analytics
                    </button>
                </div>

                <main className="admin-analytics-content">
                    <div className="analytics-header">
                        <h1>{getTitle()}</h1>
                        <p className="analytics-subtitle">List of all {getTitle().toLowerCase()}</p>
                    </div>

                    <div className="user-list-container">
                        <div className="user-list-header">
                            <div className="user-list-header-item">Username</div>
                            <div className="user-list-header-item">Date Joined</div>
                        </div>

                        <div className="user-list">
                            {users.length === 0 ? (
                                <div className="no-users">No {getTitle().toLowerCase()} found</div>
                            ) : (
                                users.map((user) => (
                                    <div key={user.id} className="user-list-item">
                                        <div className="user-list-username">{user.username}</div>
                                        <div className="user-list-date">{formatDate(user.dateJoined)}</div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </main>
                <BottomNav />
            </div>
        </div>
    );
}
