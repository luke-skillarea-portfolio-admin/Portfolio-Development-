import { useEffect, useState } from "react";
import { FiArrowLeft, FiFolder } from "react-icons/fi";
import BottomNav from "../components/layout/BottomNav";
import PhotoSlideshow from "../components/Feed/PhotoSlideshow";
import AccountTypeBadge from "../components/AccountTypeBadge";
import ShareButton from "../components/ShareButton";
import AppLink, { MentionText } from "../components/AppLink";
import { postsAPI, viewsAPI } from "../services/api";
import { postPath, postPreviewImage, profilePath } from "../utils/links";
import "../styles/UserProfile.css";
import "../styles/SharedPost.css";

/**
 * A single post opened from a shareable link (/p/<video|photo>/<id>).
 * Works logged out: public posts are shown, actions prompt a login.
 * Mounted with a key per post, so each post starts from a fresh state.
 */
export default function SharedPost({ postType, postId, currentUser, onBack, onNavigate, onRequireLogin }) {
    const [result, setResult] = useState({ status: 'loading', post: null });
    const post = result.post;

    useEffect(() => {
        let cancelled = false;
        postsAPI.getPost(postType, postId)
            .then((data) => { if (!cancelled) setResult({ status: 'ready', post: data.post }); })
            .catch(() => { if (!cancelled) setResult({ status: 'missing', post: null }); });
        return () => { cancelled = true; };
    }, [postType, postId]);

    const isOwnPost = !!currentUser && post?.user === currentUser.id;
    useEffect(() => {
        if (post && currentUser && !isOwnPost) viewsAPI.recordPostView(postType, postId);
    }, [post, currentUser, isOwnPost, postType, postId]);

    const username = post?.user_username;
    const folderPath = post?.subfolder_name || post?.folder_path;

    return (
        <div className="appShell">
            <div className="user-profile-page shared-post-page">
                <div className="profile-top-bar">
                    <button type="button" className="back-button" onClick={onBack} aria-label="Back">
                        <FiArrowLeft size={20} />
                    </button>
                    <span className="profile-title">Post</span>
                    {post ? (
                        <ShareButton path={postPath(postType, postId)} title={`Post by @${username} on Portf4olio`} image={postPreviewImage(post)} label="Share post" />
                    ) : (
                        <div style={{ width: 36 }} />
                    )}
                </div>

                {result.status === 'loading' && <p className="shared-post__status">Loading post…</p>}

                {result.status === 'missing' && (
                    <div className="shared-post__status">
                        <h2>This post isn't available</h2>
                        <p>The link may be broken, or the post may have been removed or made private.</p>
                    </div>
                )}

                {post && (
                    <article className="shared-post">
                        <header className="shared-post__author">
                            <AppLink to={profilePath(username)} className="shared-post__username">@{username}</AppLink>
                            <AccountTypeBadge type={post.user_account_type} />
                        </header>

                        <div className="shared-post__media">
                            {postType === 'video' ? (
                                <video src={post.stream_url || post.video_url} controls autoPlay muted loop playsInline />
                            ) : (
                                <PhotoSlideshow images={post.images || []} isActive />
                            )}
                        </div>

                        {folderPath && (
                            <p className="shared-post__folder">
                                <FiFolder size={13} /> {folderPath}
                            </p>
                        )}
                        {post.description && (
                            <p className="shared-post__caption"><MentionText text={post.description} /></p>
                        )}
                        <time className="shared-post__date" dateTime={post.created_at}>
                            {new Date(post.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}
                        </time>
                    </article>
                )}

                {!currentUser && result.status !== 'loading' && (
                    <div className="shared-post__cta">
                        <span>Log in to see more and connect with creators.</span>
                        <button type="button" onClick={onRequireLogin}>Log in</button>
                    </div>
                )}
            </div>
            <BottomNav onNavigate={onNavigate} />
        </div>
    );
}
