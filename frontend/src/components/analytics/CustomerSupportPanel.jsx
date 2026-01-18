import "../../styles/AdminAnalytics.css";

export default function CustomerSupportPanel({ reports, profileReportCount }) {
    const formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    };

    return (
        <div className="customer-support-container">
            <div className="customer-support-header">
                <h2>Admin Customer Support Panel</h2>
            </div>

            {/* Profile Report Count */}
            <div className="report-count-section">
                <div className="report-count-card">
                    <div className="report-count-label">Profile Report Count</div>
                    <div className="report-count-value">{profileReportCount}</div>
                </div>
            </div>

            {/* Reports List */}
            <div className="reports-list">
                {reports.length === 0 ? (
                    <div className="no-reports">No reports found</div>
                ) : (
                    reports.map((report) => (
                        <div key={report.id} className="report-item">
                            <div className="report-reporter">
                                <span className="reporter-name">{report.reporter}</span>
                                <span className="reported-separator">→</span>
                                <span className="reported-name">{report.reported}</span>
                            </div>
                            <div className="report-note">
                                {report.note || "—"}
                            </div>
                            <div className="report-date">
                                {formatDate(report.date)}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
