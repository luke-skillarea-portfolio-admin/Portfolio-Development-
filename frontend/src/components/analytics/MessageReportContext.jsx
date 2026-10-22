import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiLoader, FiX, FiPaperclip } from "react-icons/fi";
import { messageReportsAPI } from "../../services/api";
import "../../styles/AdminAnalytics.css";

const formatTime = (value) =>
    new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Read-only popup for admins: a reported message highlighted among the
 * messages just before and after it in its conversation.
 */
export default function MessageReportContext({ reportId, onClose }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const reportedRef = useRef(null);

    useEffect(() => {
        let cancelled = false;
        messageReportsAPI.getAdminReportContext(reportId)
            .then((res) => { if (!cancelled) setData(res); })
            .catch((err) => { if (!cancelled) setError(err?.message || "Could not load the conversation."); });
        return () => { cancelled = true; };
    }, [reportId]);

    // Bring the reported message into view once the thread renders.
    useEffect(() => {
        reportedRef.current?.scrollIntoView({ block: "center" });
    }, [data]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const report = data?.report;

    return createPortal(
        <div className="suspend-modal-overlay" onClick={onClose}>
            <div className="suspend-modal msg-context" role="dialog" aria-modal="true" aria-label="Reported message" onClick={(e) => e.stopPropagation()}>
                <div className="suspend-modal-header">
                    <h3>Reported message</h3>
                    <button className="suspend-modal-close" onClick={onClose} aria-label="Close">
                        <FiX size={20} />
                    </button>
                </div>
                <div className="msg-context__body">
                    {error ? (
                        <p className="msg-context__note">{error}</p>
                    ) : !data ? (
                        <p className="msg-context__note"><FiLoader className="spin" size={16} /> Loading conversation…</p>
                    ) : (
                        <>
                            <p className="msg-context__where">
                                {data.where || "This message has been deleted."}
                            </p>
                            <p className="msg-context__note">
                                @{report.reporter_username} reported @{report.reported_username}: {report.reason_display}
                                {report.note ? ` — "${report.note}"` : ""}
                            </p>
                            {data.messages.length === 0 ? (
                                <div className="msg-context__msg msg-context__msg--reported">
                                    <div className="msg-context__text">{report.message_content}</div>
                                </div>
                            ) : (
                                <div className="msg-context__thread">
                                    {data.has_earlier && <div className="msg-context__more">Earlier messages not shown</div>}
                                    {data.messages.map((m) => (
                                        <div
                                            key={m.id}
                                            ref={m.is_reported ? reportedRef : undefined}
                                            className={`msg-context__msg${m.is_reported ? " msg-context__msg--reported" : ""}`}
                                        >
                                            <div className="msg-context__meta">
                                                <strong>@{m.sender_username || "deleted user"}</strong>
                                                <span>{formatTime(m.created_at)}</span>
                                                {m.is_reported && <span className="msg-context__flag">Reported</span>}
                                            </div>
                                            {m.content && <div className="msg-context__text">{m.content}</div>}
                                            {m.attachment_url && (
                                                <a className="msg-context__attachment" href={m.attachment_url} target="_blank" rel="noopener noreferrer">
                                                    <FiPaperclip size={13} /> {m.attachment_type || "attachment"}
                                                </a>
                                            )}
                                        </div>
                                    ))}
                                    {data.has_later && <div className="msg-context__more">Later messages not shown</div>}
                                </div>
                            )}
                            <p className="msg-context__readonly">Read-only view for moderation.</p>
                        </>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}
