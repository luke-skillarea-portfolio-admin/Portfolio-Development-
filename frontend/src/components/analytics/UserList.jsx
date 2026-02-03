import BottomNav from "../layout/BottomNav";
import "../../styles/AdminAnalytics.css";

export default function UserList({ users, userType, onBack }) {
    const formatDate = (dateString) => {
        if (!dateString) return "N/A";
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

    const getNoLabel = () => {
        switch (userType) {
            case "user":
                return "User No";
            case "talent":
                return "Talent No";
            case "agency":
                return "Agency No";
            default:
                return "No";
        }
    };

    const renderHeader = () => {
        if (userType === "user") {
            return (
                <div className="user-list-header user-list-header-users">
                    <div className="user-list-header-item">{getNoLabel()}</div>
                    <div className="user-list-header-item">Username</div>
                    <div className="user-list-header-item">Join Date</div>
                    <div className="user-list-header-item">MR</div>
                </div>
            );
        } else if (userType === "talent") {
            return (
                <div className="user-list-header user-list-header-talents">
                    <div className="user-list-header-item">{getNoLabel()}</div>
                    <div className="user-list-header-item">Username</div>
                    <div className="user-list-header-item">Join Date</div>
                    <div className="user-list-header-item">Talent Date</div>
                    <div className="user-list-header-item">MR</div>
                    <div className="user-list-header-item">PR</div>
                    <div className="user-list-header-item">PS</div>
                </div>
            );
        } else if (userType === "agency") {
            return (
                <div className="user-list-header user-list-header-agencies">
                    <div className="user-list-header-item">{getNoLabel()}</div>
                    <div className="user-list-header-item">Username</div>
                    <div className="user-list-header-item">Join Date</div>
                    <div className="user-list-header-item">Agency Date</div>
                    <div className="user-list-header-item">MR</div>
                    <div className="user-list-header-item">PR</div>
                    <div className="user-list-header-item">PS</div>
                </div>
            );
        }
    };

    const renderRow = (user, index) => {
        if (userType === "user") {
            return (
                <div key={user.id} className="user-list-item user-list-item-users">
                    <div className="user-list-cell">{index + 1}</div>
                    <div className="user-list-cell user-list-username">{user.username}</div>
                    <div className="user-list-cell">{formatDate(user.join_date)}</div>
                    <div className="user-list-cell">{user.message_reports || 0}</div>
                </div>
            );
        } else if (userType === "talent") {
            return (
                <div key={user.id} className="user-list-item user-list-item-talents">
                    <div className="user-list-cell">{index + 1}</div>
                    <div className="user-list-cell user-list-username">{user.username}</div>
                    <div className="user-list-cell">{formatDate(user.join_date)}</div>
                    <div className="user-list-cell">{formatDate(user.talent_date)}</div>
                    <div className="user-list-cell">{user.message_reports || 0}</div>
                    <div className="user-list-cell">{user.post_reports || 0}</div>
                    <div className="user-list-cell">{user.post_suspends || 0}</div>
                </div>
            );
        } else if (userType === "agency") {
            return (
                <div key={user.id} className="user-list-item user-list-item-agencies">
                    <div className="user-list-cell">{index + 1}</div>
                    <div className="user-list-cell user-list-username">{user.username}</div>
                    <div className="user-list-cell">{formatDate(user.join_date)}</div>
                    <div className="user-list-cell">{formatDate(user.agency_date)}</div>
                    <div className="user-list-cell">{user.message_reports || 0}</div>
                    <div className="user-list-cell">{user.post_reports || 0}</div>
                    <div className="user-list-cell">{user.post_suspends || 0}</div>
                </div>
            );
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
                        {renderHeader()}

                        <div className="user-list">
                            {users.length === 0 ? (
                                <div className="no-users">No {getTitle().toLowerCase()} found</div>
                            ) : (
                                users.map((user, index) => renderRow(user, index))
                            )}
                        </div>
                    </div>
                </main>
                <BottomNav />
            </div>
        </div>
    );
}
