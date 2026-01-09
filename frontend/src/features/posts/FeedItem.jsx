import { useEffect, useRef, useState } from "react";
import { AiOutlineStar, AiOutlineMessage } from "react-icons/ai";
import { FiShare } from "react-icons/fi";

import "../../styles/FeedItem.css";

export default function FeedItem({ post, isActive }) {
    const videoRef = useRef(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        if (isActive) {
            video.play().catch(() => {});
        } else {
            video.pause();
        }
    }, [isActive]);


    if (!post) return null;

    return (
        <section className="feedItem">
            {/* VIDEO */}
            <div className="feedMedia">
                <video
                    ref={videoRef}
                    className="feedMediaEl"
                    src={post.videoSrc}
                    muted
                    loop
                    playsInline
                    preload="auto"
                    onLoadedMetadata={() => {
                        setReady(true);
                    }}

                />
            </div>

            {/* OVERLAYS */}
            <div className="feedOverlay">
                {/* Creator */}
                <div className="creatorTag">
                    <div className="creatorName">{post.creatorName}</div>
                    <div className="creatorGenre">{post.creatorGenre}</div>
                </div>

                {/* Right-side actions */}
                <div className="rightActions">
                    <Action icon={AiOutlineStar} label="Favorite" />
                    <Action icon={AiOutlineMessage} label="Chat" />
                    <Action icon={FiShare} label="Share" />
                </div>

                {/* Media info */}
                <div className="description">
                    <div className="mediaTitle">{post.mediaTitle}</div>
                    <div className="mediaHandle">
                        @{post.creatorName.toLowerCase()}
                    </div>
                    {post.mediaDesc && (
                        <div className="mediaDesc">{post.mediaDesc}</div>
                    )}
                </div>
            </div>
        </section>
    );
}

function Action({ icon: Icon, label }) {
    return (
        <button className="actionButton">
            <Icon size={26} />
            <span>{label}</span>
        </button>
    );
}
