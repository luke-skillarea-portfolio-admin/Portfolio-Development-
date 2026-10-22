import { useCallback, useEffect, useState } from "react";
import { FiCheck, FiClock, FiX } from "react-icons/fi";
import { agencyAPI } from "../services/api";

/**
 * Agency profile: its talents' posts waiting for approval, with Approve /
 * Decline. Hidden while there is nothing to review.
 */
export default function PendingApprovals({ onReviewed }) {
    const [posts, setPosts] = useState([]);
    const [busyKey, setBusyKey] = useState(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            const data = await agencyAPI.getPendingPosts();
            setPosts(data?.posts || []);
        } catch (err) {
            setError(err?.message || "Failed to load posts awaiting approval.");
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const review = async (post, decision) => {
        const key = `${post.type}-${post.id}`;
        setBusyKey(key);
        setError("");
        try {
            await agencyAPI.reviewPost(post.type, post.id, decision);
            setPosts((prev) => prev.filter((p) => `${p.type}-${p.id}` !== key));
            onReviewed?.();
        } catch (err) {
            setError(err?.message || "Could not save your decision. Please try again.");
            load();
        } finally {
            setBusyKey(null);
        }
    };

    if (posts.length === 0 && !error) return null;

    return (
        <section className="pending-approvals">
            <h3 className="pending-approvals__title">
                <FiClock size={18} />
                <span>Posts awaiting approval</span>
                <span className="pending-approvals__count">{posts.length}</span>
            </h3>
            {error && <p className="pending-approvals__error" role="alert">{error}</p>}
            <div className="pending-approvals__list">
                {posts.map((post) => {
                    const key = `${post.type}-${post.id}`;
                    const first = post.images?.[0];
                    const src = post.type === "video" ? (post.stream_url || post.video_url) : (first?.image_url || first?.stream_url);
                    const isVideo = post.type === "video" || first?.media_type === "video";
                    const busy = busyKey === key;
                    return (
                        <div key={key} className="pending-approvals__item">
                            <div className="pending-approvals__thumb">
                                {isVideo ? <video src={src} muted playsInline preload="metadata" /> : <img src={src} alt="" loading="lazy" />}
                            </div>
                            <div className="pending-approvals__info">
                                <div className="pending-approvals__user">@{post.user_username}</div>
                                {post.subfolder_name && <div className="pending-approvals__meta">{post.subfolder_name}</div>}
                                {post.description && <div className="pending-approvals__desc">{post.description}</div>}
                                <div className="pending-approvals__actions">
                                    <button type="button" className="pending-approvals__btn pending-approvals__btn--approve" disabled={busy} onClick={() => review(post, "approve")}>
                                        <FiCheck size={15} /> Approve
                                    </button>
                                    <button type="button" className="pending-approvals__btn pending-approvals__btn--decline" disabled={busy} onClick={() => review(post, "decline")}>
                                        <FiX size={15} /> Decline
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
