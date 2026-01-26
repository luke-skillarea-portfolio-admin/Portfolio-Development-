import React, { useEffect, useMemo, useRef, useState } from 'react';
import { videosAPI } from '../../services/api';
import { Volume2, VolumeX } from 'lucide-react';

const VideoFeed = ({ refreshKey = 0 }) => {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [tapIndicator, setTapIndicator] = useState(null); // 'play' | 'pause' | null

  const pageRefs = useRef([]);
  const videoRefs = useRef([]);
  const activeIndexRef = useRef(0);
  const indicatorTimerRef = useRef(null);
  const pausedStateRef = useRef(false);

  const hasVideos = useMemo(() => Array.isArray(videos) && videos.length > 0, [videos]);

  useEffect(() => {
    const fetchVideos = async () => {
      setLoading(true);
      try {
        const data = await videosAPI.getFeedVideos();
        setVideos(data.videos || []);
        setError('');
        setActiveIndex(0);
        activeIndexRef.current = 0;
        pausedStateRef.current = false;
        setPausedByUser(false);
      } catch (e) {
        setError(e?.message || 'Failed to load videos');
      }
      setLoading(false);
    };
    fetchVideos();
  }, [refreshKey]);

  // Keep refs arrays sized correctly
  useEffect(() => {
    pageRefs.current = pageRefs.current.slice(0, videos.length);
    videoRefs.current = videoRefs.current.slice(0, videos.length);
  }, [videos.length]);

  // Observe which page is in view and mark it active
  useEffect(() => {
    if (!hasVideos) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => (b.intersectionRatio || 0) - (a.intersectionRatio || 0));
        if (!visible.length) return;

        const idx = Number(visible[0].target.getAttribute('data-index'));
        if (!Number.isNaN(idx) && idx !== activeIndexRef.current) {
          activeIndexRef.current = idx;
          pausedStateRef.current = false;
          // New video in view: allow autoplay and reset pause UI
          setPausedByUser(false);
          setActiveIndex(idx);
        }
      },
      {
        threshold: [0.55, 0.65, 0.75],
      }
    );

    pageRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [hasVideos, videos]);

  // Autoplay the active video, pause the rest
  useEffect(() => {
    if (!hasVideos) return;

    videoRefs.current.forEach((vid, idx) => {
      if (!vid) return;
      if (idx !== activeIndex) {
        try {
          vid.pause();
        } catch {
          // ignore
        }
      }
    });

    const active = videoRefs.current[activeIndex];
    if (!active) return;

    // If user paused manually, don't auto-resume until they tap again
    if (pausedByUser) return;

    const playPromise = active.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay might be blocked if not muted; keep it muted by default
      });
    }
  }, [activeIndex, hasVideos, pausedByUser]);

  // Sync muted state across videos
  useEffect(() => {
    videoRefs.current.forEach((vid) => {
      if (vid) vid.muted = muted;
    });
  }, [muted]);

  const togglePause = () => {
    const active = videoRefs.current[activeIndex];
    if (!active) return;

    if (indicatorTimerRef.current) {
      window.clearTimeout(indicatorTimerRef.current);
      indicatorTimerRef.current = null;
    }

    const currentlyPaused = pausedStateRef.current;

    if (currentlyPaused) {
      setPausedByUser(false);
      setTapIndicator('play');
      pausedStateRef.current = false;
      const p = active.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
      setPausedByUser(true);
      setTapIndicator('pause');
      pausedStateRef.current = true;
      try {
        active.pause();
      } catch {
        // ignore
      }
    }

    indicatorTimerRef.current = window.setTimeout(() => {
      setTapIndicator(null);
      indicatorTimerRef.current = null;
    }, 900);
  };

  useEffect(() => {
    return () => {
      if (indicatorTimerRef.current) {
        window.clearTimeout(indicatorTimerRef.current);
        indicatorTimerRef.current = null;
      }
    };
  }, []);

  if (loading) return <div style={{ color: 'white', padding: 16 }}>Loading videos...</div>;
  if (error) return <div style={{ color: 'red', padding: 16 }}>{error}</div>;
  if (!videos.length) return <div style={{ color: 'white', padding: 16 }}>No videos found.</div>;

  return (
    <div className="feedScroll">
      {videos.map((video, idx) => (
        <div
          key={video.id}
          className="feedPage"
          ref={(el) => (pageRefs.current[idx] = el)}
          data-index={idx}
          onClick={togglePause}
          role="button"
          tabIndex={0}
        >
          <video
            className="feedVideo"
            src={video.stream_url || video.video_url}
            ref={(el) => (videoRefs.current[idx] = el)}
            autoPlay={idx === 0}
            muted={muted}
            playsInline
            loop
            preload="metadata"
            onPlay={() => {
              if (idx !== activeIndexRef.current) return;
              pausedStateRef.current = false;
            }}
            onPause={() => {
              if (idx !== activeIndexRef.current) return;
              pausedStateRef.current = true;
            }}
          />

          {idx === activeIndex && tapIndicator ? (
            <div className="feedTapIndicator" aria-hidden="true">
              <div className="feedTapIndicatorInner">
                {tapIndicator === 'pause' ? (
                  <span className="feedTapIcon">❚❚</span>
                ) : (
                  <span className="feedTapIcon">▶</span>
                )}
              </div>
            </div>
          ) : null}

          {idx === activeIndex ? (
            <div className="feedControls" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="feedIconButton"
                aria-label={muted ? 'Unmute' : 'Mute'}
                onClick={() => setMuted((m) => !m)}
              >
                {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
            </div>
          ) : null}

          <div className="feedMeta">
            {video.title ? <div className="feedTitle">{video.title}</div> : null}
            {video.description ? <div className="feedDesc">{video.description}</div> : null}
            <div className="feedSub">@{video.user_username || video.username || video.user}</div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default VideoFeed;
