import { useEffect, useRef, useState } from "react";

export default function FeedItem({ post }) {
    const videoRef = useRef(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!ready) return;
                if (entry.isIntersecting) {
                    video.play().catch(() => {});
                } else {
                    video.pause();
                }
            },
            {
                threshold: 0.25,
                rootMargin: "0px 0px -20% 0px",
            }
        );

        observer.observe(video);
        return () => observer.disconnect();
    }, [ready]);

    if (!post) return null;

    return (
        <section
            style={{
                height: "100%",
                width: "100%",
                position: "relative",
                background: "black",
                overflow: "hidden",
            }}
        >
            {/* VIDEO */}
            <video
                ref={videoRef}
                src={post.videoSrc}
                muted
                loop
                playsInline
                preload="auto"
                onLoadedMetadata={() => {
                    setReady(true);
                    videoRef.current?.play().catch(() => {});
                }}
                style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                }}
            />

            {/* ───────── OVERLAYS ───────── */}

            {/* Creator strip (top-left) */}
            <div
                style={{
                    position: "absolute",
                    top: 12,
                    left: 12,
                    background: "rgba(0,0,0,0.4)",
                    padding: "8px 12px",
                    borderRadius: 12,
                    color: "white",
                    backdropFilter: "blur(6px)",
                }}
            >
                <div style={{ fontWeight: 600 }}>{post.creatorName}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                    {post.creatorGenre}
                </div>
            </div>

            {/* Right-side actions */}
            <div
                style={{
                    position: "absolute",
                    right: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "rgba(255,255,255,0.01)",
                    borderRadius: 24,
                    padding: "12px 8px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 16,
                    alignItems: "center",
                }}
            >
                <Action label="Favorite" />
                <Action label="Chat" />
                <Action label="Share" />
            </div>

            {/* Media info (bottom-left) */}
            <div
                style={{
                    position: "absolute",
                    left: 12,
                    bottom: 20,
                    right: 90, // prevents overlap with action pill
                    color: "white",
                }}
            >
                <div style={{ fontWeight: 600 }}>{post.mediaTitle}</div>
                <div style={{ fontSize: 13, opacity: 0.8 }}>
                    @{post.creatorName.toLowerCase()}
                </div>
                {post.mediaDesc && (
                    <div
                        style={{
                            marginTop: 6,
                            fontSize: 13,
                            opacity: 0.85,
                        }}
                    >
                        {post.mediaDesc}
                    </div>
                )}
            </div>
        </section>
    );
}

function Action({ label }) {
    return (
        <div
            style={{
                fontSize: 12,
                textAlign: "center",
                cursor: "pointer",
            }}
        >
            <div
                style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: "#eee",
                    marginBottom: 4,
                }}
            />
            {label}
        </div>
    );
}
