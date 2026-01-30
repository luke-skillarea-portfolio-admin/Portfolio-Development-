import { useState, useEffect } from "react";
import { postReportsAPI, messageReportsAPI } from "../../services/api";
import { FiLoader } from "react-icons/fi";
import "../../styles/AdminAnalytics.css";

const STATUS_OPTIONS = [
    { value: 'pending', label: 'Pending Review' },
    { value: 'reviewed', label: 'Reviewed' },
    { value: 'resolved', label: 'Resolved' },
    { value: 'dismissed', label: 'Dismissed' },
];

export default function CustomerSupportPanel() {
    // Post Reports state
    const [reports, setReports] = useState([]);
    const [totalCount, setTotalCount] = useState(0);
    const [pendingCount, setPendingCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [updatingId, setUpdatingId] = useState(null);

    // Message Reports state
    const [messageReports, setMessageReports] = useState([]);
    const [messageTotalCount, setMessageTotalCount] = useState(0);
    const [messagePendingCount, setMessagePendingCount] = useState(0);
    const [messageLoading, setMessageLoading] = useState(true);
    const [messageError, setMessageError] = useState(null);
    const [messageUpdatingId, setMessageUpdatingId] = useState(null);

    useEffect(() => {
        fetchReports();
        fetchMessageReports();
    }, []);

    const fetchReports = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await postReportsAPI.getAdminReports();
            setReports(data.reports || []);
            setTotalCount(data.total_count || 0);
            setPendingCount(data.pending_count || 0);
        } catch (err) {
            console.log('Could not fetch admin reports:', err.message);
            setError('Could not load reports');
        } finally {
            setLoading(false);
        }
    };

    const fetchMessageReports = async () => {
        setMessageLoading(true);
        setMessageError(null);
        try {
            const data = await messageReportsAPI.getAdminReports();
            setMessageReports(data.reports || []);
            setMessageTotalCount(data.total_count || 0);
            setMessagePendingCount(data.pending_count || 0);
        } catch (err) {
            console.log('Could not fetch message reports:', err.message);
            setMessageError('Could not load message reports');
        } finally {
            setMessageLoading(false);
        }
    };

    const handleStatusChange = async (reportId, newStatus) => {
        setUpdatingId(reportId);
        try {
            await postReportsAPI.updateReportStatus(reportId, newStatus);
            // Update local state
            setReports(prev => prev.map(report =>
                report.id === reportId
                    ? { ...report, status: newStatus, status_display: STATUS_OPTIONS.find(s => s.value === newStatus)?.label }
                    : report
            ));
            // Update counts
            const updatedReports = reports.map(report =>
                report.id === reportId ? { ...report, status: newStatus } : report
            );
            setPendingCount(updatedReports.filter(r => r.status === 'pending').length);
        } catch (err) {
            console.log('Could not update status:', err.message);
            alert('Failed to update status');
        } finally {
            setUpdatingId(null);
        }
    };

    const handleMessageStatusChange = async (reportId, newStatus) => {
        setMessageUpdatingId(reportId);
        try {
            await messageReportsAPI.updateReportStatus(reportId, newStatus);
            setMessageReports(prev => prev.map(report =>
                report.id === reportId
                    ? { ...report, status: newStatus, status_display: STATUS_OPTIONS.find(s => s.value === newStatus)?.label }
                    : report
            ));
            const updatedReports = messageReports.map(report =>
                report.id === reportId ? { ...report, status: newStatus } : report
            );
            setMessagePendingCount(updatedReports.filter(r => r.status === 'pending').length);
        } catch (err) {
            console.log('Could not update message report status:', err.message);
            alert('Failed to update status');
        } finally {
            setMessageUpdatingId(null);
        }
    };

    const formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    };

    const getStatusColor = (status) => {
        switch (status) {
            case 'pending': return '#eab308';
            case 'reviewed': return '#3b82f6';
            case 'resolved': return '#22c55e';
            case 'dismissed': return '#6b7280';
            default: return '#eab308';
        }
    };

    return (
        <div className="customer-support-container">
            <div className="customer-support-header">
                <h2>Admin Customer Support Panel</h2>
            </div>

            {/* Post Report Count */}
            <div className="report-count-section">
                <div className="report-count-card">
                    <div className="report-count-label">Post Report Count</div>
                    <div className="report-count-value">
                        {loading ? "..." : totalCount}
                    </div>
                    {!loading && pendingCount > 0 && (
                        <div className="report-count-pending">
                            {pendingCount} pending
                        </div>
                    )}
                </div>
            </div>

            {/* Post Reports List */}
            <div className="reports-list">
                {loading ? (
                    <div className="no-reports">
                        <FiLoader className="spin" size={24} />
                        <span style={{ marginLeft: '8px' }}>Loading reports...</span>
                    </div>
                ) : error ? (
                    <div className="no-reports">
                        {error}
                        <button
                            onClick={fetchReports}
                            style={{
                                marginLeft: '12px',
                                padding: '6px 12px',
                                background: '#22c55e',
                                border: 'none',
                                borderRadius: '4px',
                                color: 'black',
                                cursor: 'pointer'
                            }}
                        >
                            Retry
                        </button>
                    </div>
                ) : reports.length === 0 ? (
                    <div className="no-reports">No post reports found</div>
                ) : (
                    reports.map((report) => (
                        <div key={report.id} className="report-item">
                            <div className="report-reporter">
                                <span className="reporter-name">{report.reporter_username}</span>
                                <span className="reported-separator">→</span>
                                <span className="reported-name">
                                    {report.video_title || `Video #${report.video}`}
                                </span>
                            </div>
                            <div className="report-video-owner">
                                by @{report.video_owner_username}
                            </div>
                            <div className="report-note">
                                {report.reason_display}{report.note ? `: ${report.note}` : ''}
                            </div>
                            <div className="report-footer">
                                <div className="report-date">
                                    {formatDate(report.created_at)}
                                </div>
                                <div className="report-status-dropdown">
                                    <select
                                        value={report.status}
                                        onChange={(e) => handleStatusChange(report.id, e.target.value)}
                                        disabled={updatingId === report.id}
                                        style={{
                                            background: '#2a2a2a',
                                            border: `1px solid ${getStatusColor(report.status)}`,
                                            borderRadius: '6px',
                                            color: getStatusColor(report.status),
                                            padding: '6px 10px',
                                            fontSize: '12px',
                                            cursor: updatingId === report.id ? 'wait' : 'pointer',
                                            outline: 'none',
                                        }}
                                    >
                                        {STATUS_OPTIONS.map(option => (
                                            <option key={option.value} value={option.value}>
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>

            {/* Message Report Count */}
            <div className="report-count-section" style={{ marginTop: '32px' }}>
                <div className="report-count-card">
                    <div className="report-count-label">Message Report Count</div>
                    <div className="report-count-value">
                        {messageLoading ? "..." : messageTotalCount}
                    </div>
                    {!messageLoading && messagePendingCount > 0 && (
                        <div className="report-count-pending">
                            {messagePendingCount} pending
                        </div>
                    )}
                </div>
            </div>

            {/* Message Reports List */}
            <div className="reports-list">
                {messageLoading ? (
                    <div className="no-reports">
                        <FiLoader className="spin" size={24} />
                        <span style={{ marginLeft: '8px' }}>Loading message reports...</span>
                    </div>
                ) : messageError ? (
                    <div className="no-reports">
                        {messageError}
                        <button
                            onClick={fetchMessageReports}
                            style={{
                                marginLeft: '12px',
                                padding: '6px 12px',
                                background: '#22c55e',
                                border: 'none',
                                borderRadius: '4px',
                                color: 'black',
                                cursor: 'pointer'
                            }}
                        >
                            Retry
                        </button>
                    </div>
                ) : messageReports.length === 0 ? (
                    <div className="no-reports">No message reports found</div>
                ) : (
                    messageReports.map((report) => (
                        <div key={report.id} className="report-item">
                            <div className="report-reporter">
                                <span className="reporter-name">{report.reporter_username}</span>
                                <span className="reported-separator">→</span>
                                <span className="reported-name">@{report.reported_username}</span>
                            </div>
                            <div className="report-message-type">
                                {report.message_type === 'dm' ? 'Direct Message' : 'Group Message'}
                            </div>
                            <div className="report-message-content">
                                "{report.message_content}"
                            </div>
                            <div className="report-note">
                                {report.reason_display}{report.note ? `: ${report.note}` : ''}
                            </div>
                            <div className="report-footer">
                                <div className="report-date">
                                    {formatDate(report.created_at)}
                                </div>
                                <div className="report-status-dropdown">
                                    <select
                                        value={report.status}
                                        onChange={(e) => handleMessageStatusChange(report.id, e.target.value)}
                                        disabled={messageUpdatingId === report.id}
                                        style={{
                                            background: '#2a2a2a',
                                            border: `1px solid ${getStatusColor(report.status)}`,
                                            borderRadius: '6px',
                                            color: getStatusColor(report.status),
                                            padding: '6px 10px',
                                            fontSize: '12px',
                                            cursor: messageUpdatingId === report.id ? 'wait' : 'pointer',
                                            outline: 'none',
                                        }}
                                    >
                                        {STATUS_OPTIONS.map(option => (
                                            <option key={option.value} value={option.value}>
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
