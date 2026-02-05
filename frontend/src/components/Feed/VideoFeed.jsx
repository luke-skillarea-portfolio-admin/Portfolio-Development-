import React, { useEffect, useMemo, useRef, useState } from 'react';
import { postsAPI, postReportsAPI, favoritesAPI, photosAPI, videosAPI, adminPostsAPI } from '../../services/api';
import { Volume2, VolumeX, Flag, X, Share, Star, Download, Check, Link, Trash2, AlertOctagon } from 'lucide-react';
import '../../styles/Feed.css';
import PhotoSlideshow from './PhotoSlideshow';
import { useAuth } from '../../hooks/useAuth';

const REPORT_REASONS = [
  { id: "spam", label: "Spam or misleading" },
  { id: "harassment", label: "Harassment or bullying" },
  { id: "inappropriate", label: "Inappropriate content" },
  { id: "violence", label: "Violence or dangerous acts" },
  { id: "copyright", label: "Copyright violation" },
  { id: "other", label: "Other" },
];

const VideoFeed = ({ refreshKey = 0, scrollToVideoId, onScrollToVideoComplete, onProfileClick, onFolderClick }) => {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [tapIndicator, setTapIndicator] = useState(null);
  
  // Tracks a list of ID numbers for posts that are "Open"
  const [expandedPosts, setExpandedPosts] = useState([]);

  // A helper function to toggle a specific post ID on/off
  const togglePost = (id) => {
    if (expandedPosts.includes(id)) {
      // If open, close it (remove ID from list)
      setExpandedPosts(expandedPosts.filter(postId => postId !== id));
    } else {
      // If closed, open it (add ID to list)
      setExpandedPosts([...expandedPosts, id]);
    }
  };

  // Long press & modal state
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [selectedPost, setSelectedPost] = useState(null); // can be video or photo post
  const [selectedReason, setSelectedReason] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Action feedback state
  const [actionFeedback, setActionFeedback] = useState(null); // { type: 'favorite' | 'share' | 'download', message: string }

  // Admin suspend state
  const [showSuspendModal, setShowSuspendModal] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [isSuspending, setIsSuspending] = useState(false);

  const pageRefs = useRef([]);
  const videoRefs = useRef([]);
  const activeIndexRef = useRef(0);
  const indicatorTimerRef = useRef(null);
  const pausedStateRef = useRef(false);
  const longPressTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);
  const { user } = useAuth();

  const hasPosts = useMemo(() => Array.isArray(posts) && posts.length > 0, [posts]);

  useEffect(() => {
    const fetchPosts = async () => {
      setLoading(true);
      try {
        const data = await postsAPI.getFeed();
        setPosts(data.posts || []);
        setError('');
        setActiveIndex(0);
        activeIndexRef.current = 0;
        pausedStateRef.current = false;
        setPausedByUser(false);
      } catch (e) {
        setError(e?.message || 'Failed to load feed');
      }
      setLoading(false);
    };
    fetchPosts();
  }, [refreshKey]);

  // Scroll to specific video when scrollToVideoId is provided
  useEffect(() => {
    if (!scrollToVideoId || !hasPosts || loading) return;

    const videoIndex = posts.findIndex(v => v.id === scrollToVideoId);
    if (videoIndex !== -1 && pageRefs.current[videoIndex]) {
      // Scroll to the video
      pageRefs.current[videoIndex].scrollIntoView({ behavior: 'instant' });
      
      // Update active index
      setActiveIndex(videoIndex);
      activeIndexRef.current = videoIndex;
      
      // Clear the scrollToVideoId
      if (onScrollToVideoComplete) {
        onScrollToVideoComplete();
      }
    }
  }, [scrollToVideoId, hasPosts, loading, posts, onScrollToVideoComplete]);

  useEffect(() => {
    pageRefs.current = pageRefs.current.slice(0, posts.length);
    videoRefs.current = videoRefs.current.slice(0, posts.length);
  }, [posts.length]);

  useEffect(() => {
    if (!hasPosts) return;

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
          setPausedByUser(false);
          setActiveIndex(idx);
        }
      },
      { threshold: [0.55, 0.65, 0.75] }
    );

    pageRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [hasPosts, posts]);

  useEffect(() => {
    if (!hasPosts) return;

    videoRefs.current.forEach((vid, idx) => {
      if (!vid) return;
      if (idx !== activeIndex) {
        try { vid.pause(); } catch {}
      }
    });

    const active = videoRefs.current[activeIndex];
    if (!active) return;
    if (pausedByUser) return;

    const playPromise = active.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
  }, [activeIndex, hasPosts, pausedByUser]);

  useEffect(() => {
    videoRefs.current.forEach((vid) => {
      if (vid) vid.muted = muted;
    });
  }, [muted]);

  // Long press handlers
  const handlePressStart = (post, e) => {
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      setSelectedPost(post);
      setShowOptionsModal(true);
      // Pause video when modal opens
      const active = videoRefs.current[activeIndex];
      if (active) {
        try { active.pause(); } catch {}
      }
    }, 500); // 500ms for long press
  };

  const handlePressEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleClick = (e) => {
    // If long press was triggered, don't toggle pause
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    // If read more was triggered, don't toggle pause
    if (e.target.classList.contains('readMoreBtn')) {
      return;
    }
    togglePause();
  };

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
      try { active.pause(); } catch {}
    }

    indicatorTimerRef.current = window.setTimeout(() => {
      setTapIndicator(null);
      indicatorTimerRef.current = null;
    }, 900);
  };

  // Modal handlers
  const closeOptionsModal = () => {
    setShowOptionsModal(false);
    setSelectedPost(null);
    // Resume video
    const active = videoRefs.current[activeIndex];
    if (active && !pausedByUser) {
      const p = active.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  };

  const openReportModal = () => {
    setShowOptionsModal(false);
    setShowReportModal(true);
    setSelectedReason('');
    setReportNote('');
    setReportSubmitted(false);
  };

  const closeReportModal = () => {
    setShowReportModal(false);
    setSelectedPost(null);
    setSelectedReason('');
    setReportNote('');
    setReportSubmitted(false);
    // Resume video
    const active = videoRefs.current[activeIndex];
    if (active && !pausedByUser) {
      const p = active.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  };

  const handleSubmitReport = async () => {
    if (!selectedReason || !selectedPost || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const postType = selectedPost.type === 'video' ? 'video' : 'photo';
      await postReportsAPI.submitReport(
        selectedPost.id,
        postType,
        selectedReason,
        reportNote || null
      );
      setReportSubmitted(true);
      setTimeout(() => {
        closeReportModal();
      }, 2000);
    } catch (error) {
      console.error('Failed to submit report:', error.message);
      alert('Failed to submit report. Please try again.');
    }
    setIsSubmitting(false);
  };

  // Action handlers
  const showFeedback = (type, message) => {
    setActionFeedback({ type, message });
    setTimeout(() => setActionFeedback(null), 2000);
  };

  const handleFavorite = async () => {
    if (!selectedPost) return;
    closeOptionsModal();
    
    try {
      const result = await favoritesAPI.toggleFavorite(selectedPost.id);
      showFeedback('favorite', result.favorited ? 'Added to favorites' : 'Removed from favorites');
    } catch (error) {
      console.error('Failed to toggle favorite:', error.message);
      showFeedback('favorite', 'Failed to update favorites');
    }
  };

  const handleShare = () => {
    if (!selectedPost) return;
    closeOptionsModal();
    
    // Create shareable link
    const shareUrl = `${window.location.origin}/video/${selectedPost.id}`;
    
    // Copy to clipboard
    navigator.clipboard.writeText(shareUrl).then(() => {
      showFeedback('share', 'Link copied to clipboard!');
    }).catch(() => {
      showFeedback('share', 'Failed to copy link');
    });
  };

  const handleDownload = async () => {
    if (!selectedPost) return;
    closeOptionsModal();
    
    showFeedback('download', 'Preparing download...');
    
    try {
      // Get the download URL from backend (includes watermark processing)
      const downloadUrl = videosAPI.getDownloadUrl(selectedPost.id);
      
      const response = await fetch(downloadUrl, {
        method: 'GET',
        credentials: 'include', // Use session cookies for auth
      });
      
      if (!response.ok) {
        let errorMsg = 'Download failed';
        try {
          const error = await response.json();
          errorMsg = error.error || errorMsg;
        } catch (e) {}
        throw new Error(errorMsg);
      }
      
      // Get the blob and download
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `skillarea_${selectedPost.id}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      showFeedback('download', 'Download complete!');
    } catch (error) {
      console.error('Failed to download:', error);
      showFeedback('download', error.message || 'Failed to download video');
    }
  };

  const canDeleteSelectedPost = () => {
    if (!selectedPost || !user) return false;
    // Prefer user id if present
    if (selectedPost.user && user.id) return selectedPost.user === user.id;
    if (selectedPost.user_username && user.username) return selectedPost.user_username === user.username;
    return false;
  };

  const handleDeletePost = async () => {
    if (!selectedPost) return;
    const confirmDelete = window.confirm('Delete this post? This cannot be undone.');
    if (!confirmDelete) return;
    try {
      if (selectedPost.type === 'video') {
        await videosAPI.deleteVideo(selectedPost.id);
        setPosts((prev) => prev.filter((p) => !(p.type === 'video' && p.id === selectedPost.id)));
      } else if (selectedPost.type === 'photo') {
        await photosAPI.deletePost(selectedPost.id);
        setPosts((prev) => prev.filter((p) => !(p.type === 'photo' && p.id === selectedPost.id)));
      }
      closeOptionsModal();
      showFeedback('favorite', 'Post deleted');
    } catch (err) {
      console.error('Failed to delete post:', err);
      alert(err.message || 'Failed to delete post');
    }
  };

  // Admin suspend functions
  const openSuspendModal = () => {
    setShowSuspendModal(true);
    setSuspendReason('');
    setShowOptionsModal(false);
  };

  const closeSuspendModal = () => {
    setShowSuspendModal(false);
    setSuspendReason('');
  };

  const handleSuspendPost = async () => {
    if (!selectedPost) return;
    setIsSuspending(true);
    try {
      const postType = selectedPost.type === 'video' ? 'video' : 'photo';
      await adminPostsAPI.suspendPost(postType, selectedPost.id, suspendReason);
      closeSuspendModal();
      showFeedback('favorite', 'Post suspended. User notified.');
      // Remove from feed view (it's still in DB but suspended)
      setPosts((prev) => prev.filter((p) => !(p.type === selectedPost.type && p.id === selectedPost.id)));
    } catch (err) {
      console.error('Failed to suspend post:', err);
      alert(err.message || 'Failed to suspend post');
    } finally {
      setIsSuspending(false);
    }
  };

  const isAdmin = user?.account_type === 'admin';

  useEffect(() => {
    return () => {
      if (indicatorTimerRef.current) {
        window.clearTimeout(indicatorTimerRef.current);
      }
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  if (loading) return <div style={{ color: 'white', padding: 16 }}>Loading feed...</div>;
  if (error) return <div style={{ color: 'red', padding: 16 }}>{error}</div>;
  if (!posts.length) return <div style={{ color: 'white', padding: 16 }}>No posts found.</div>;

  return (
    <>
      <div className="feedScroll">
        {posts.map((post, idx) => (
          <div
            key={`${post.type}-${post.id}`}
            className="feedPage"
            ref={(el) => (pageRefs.current[idx] = el)}
            data-index={idx}
            onMouseDown={(e) => handlePressStart(post, e)}
            onMouseUp={handlePressEnd}
            onMouseLeave={handlePressEnd}
            onTouchStart={(e) => handlePressStart(post, e)}
            onTouchEnd={handlePressEnd}
            onClick={handleClick}
            role="button"
            tabIndex={0}
          >
            {post.type === 'video' ? (
              <video
                className="feedVideo"
                src={post.stream_url || post.video_url}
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
            ) : (
              <PhotoSlideshow images={post.images || []} isActive={idx === activeIndex} />
            )}

            {post.type === 'video' && idx === activeIndex && tapIndicator ? (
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

            {post.type === 'video' && idx === activeIndex ? (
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
              {/* Username clickable to profile */}
              <div
                className="feedSub feedSubClickable"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onProfileClick) {
                    onProfileClick(post.user_username || post.username || post.user);
                  }
                }}
              >
                @{post.user_username || post.username || post.user}
              </div>

              {/* Folder path information - clickable */}
              {(post.subfolder_name || post.folder_path) && (
                <div 
                  className="feedFolder feedFolderClickable"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onFolderClick) {
                      const folderInfo = {
                        id: post.subfolder || post.folder,
                        name: post.subfolder_name || post.folder_name,
                        type: post.subfolder ? 'subfolder' : 'folder',
                        user: post.user_username || post.username || post.user,
                        path: post.folder_path
                      };
                      onFolderClick(folderInfo);
                    }
                  }}
                >
                  📁 {post.subfolder_name || post.folder_path}
                </div>
              )}

              {/* Description with Read More / Show Less functionality */}
              {(() => {
                const fullText = post.description || "";
                const descLength = fullText.length;
                const LIMIT = 60;
                const isExpanded = expandedPosts.includes(post.id);
                const textDisplay = (isExpanded || descLength <= LIMIT)
                  ? fullText
                  : fullText.substring(0, LIMIT) + "...";

                return (
                  <div 
                    key={post.id}
                    className={`feedDesc ${isExpanded ? "expanded" : ""}`}
                    >
                    {textDisplay}
                    {descLength > LIMIT && (
                      <button
                        className="readMoreBtn"
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePost(post.id);
                        }}
                      >
                        {isExpanded ? "Show Less" : "Read More"}
                      </button>
                    )}
                  </div>
                );
              })()}

            </div>
          </div>
        ))}
      </div>

      {/* Action Feedback Toast */}
      {actionFeedback && (
        <div className="action-feedback-toast">
          {actionFeedback.type === 'favorite' && <Star size={18} />}
          {actionFeedback.type === 'share' && <Link size={18} />}
          {actionFeedback.type === 'download' && <Download size={18} />}
          <span>{actionFeedback.message}</span>
        </div>
      )}

      {/* Options Modal */}
      {showOptionsModal && selectedPost && (
        <div className="video-modal-overlay" onClick={closeOptionsModal}>
          <div className="video-options-modal" onClick={(e) => e.stopPropagation()}>
            <div className="video-options-header">
              <span>@{selectedPost.user_username || selectedPost.username}</span>
              <button className="modal-close-x" onClick={closeOptionsModal}>
                <X size={20} />
              </button>
            </div>
            <div className="video-options-list">
              <button className="video-option-btn" onClick={() => {
                if (selectedPost?.type !== 'video') return showFeedback('favorite', 'Favorites available for videos');
                handleFavorite();
              }}>
                <Star size={20} />
                <span>Favorite</span>
              </button>
              <button className="video-option-btn" onClick={handleShare}>
                <Share size={20} />
                <span>Share</span>
              </button>
              <button className="video-option-btn" onClick={() => {
                if (selectedPost?.type !== 'video') return showFeedback('download', 'Download available for videos');
                handleDownload();
              }}>
                <Download size={20} />
                <span>Download</span>
              </button>
              <button className="video-option-btn report-option" onClick={openReportModal}>
                <Flag size={20} />
                <span>Report Post</span>
              </button>
              {canDeleteSelectedPost() && (
                <button className="video-option-btn report-option" onClick={handleDeletePost}>
                  <Trash2 size={20} />
                  <span>Delete Post</span>
                </button>
              )}
              {isAdmin && (
                <button className="video-option-btn report-option" onClick={openSuspendModal}>
                  <AlertOctagon size={20} />
                  <span>Suspend Post</span>
                </button>
              )}
            </div>
            <button className="video-options-cancel" onClick={closeOptionsModal}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {showReportModal && selectedPost && (
        <div className="video-modal-overlay" onClick={closeReportModal}>
          <div className="video-report-modal" onClick={(e) => e.stopPropagation()}>
            {reportSubmitted ? (
              <div className="report-success">
                <div className="success-icon">✓</div>
                <h3>Report Submitted</h3>
                <p>Thank you for helping keep SkillArea safe.</p>
              </div>
            ) : (
              <>
                <div className="report-modal-header">
                  <h2>Report Post</h2>
                  <button className="modal-close-x" onClick={closeReportModal}>
                    <X size={20} />
                  </button>
                </div>

                <div className="report-modal-body">
                  <p className="report-modal-desc">
                    Why are you reporting this post?
                  </p>
                  <div className="report-video-info">
                    <span>Post by @{selectedPost.user_username || selectedPost.username}</span>
                    {selectedPost.title && <span> · {selectedPost.title}</span>}
                  </div>

                  <div className="report-reasons">
                    {REPORT_REASONS.map((reason) => (
                      <label key={reason.id} className="report-reason-item">
                        <input
                          type="radio"
                          name="reportReason"
                          value={reason.id}
                          checked={selectedReason === reason.id}
                          onChange={(e) => setSelectedReason(e.target.value)}
                        />
                        <span className="reason-label">{reason.label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="report-note-section">
                    <label htmlFor="reportNote">Additional details (optional)</label>
                    <textarea
                      id="reportNote"
                      value={reportNote}
                      onChange={(e) => setReportNote(e.target.value)}
                      placeholder="Provide more context..."
                      rows={3}
                    />
                  </div>
                </div>

                <div className="report-modal-footer">
                  <button className="report-cancel-btn" onClick={closeReportModal} disabled={isSubmitting}>
                    Cancel
                  </button>
                  <button
                    className="report-submit-btn"
                    onClick={handleSubmitReport}
                    disabled={!selectedReason || isSubmitting}
                  >
                    {isSubmitting ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Admin Suspend Modal */}
      {showSuspendModal && selectedPost && (
        <div className="video-modal-overlay" onClick={closeSuspendModal}>
          <div className="video-report-modal" onClick={(e) => e.stopPropagation()}>
            <div className="report-modal-header">
              <h2>Suspend Post</h2>
              <button className="modal-close-x" onClick={closeSuspendModal}>
                <X size={20} />
              </button>
            </div>

            <div className="report-modal-body">
              <div className="report-video-info" style={{ marginBottom: '16px' }}>
                <span>Post by @{selectedPost.user_username || selectedPost.username}</span>
                {selectedPost.title && <span> · {selectedPost.title}</span>}
              </div>

              <div className="report-note-section">
                <label htmlFor="suspendReason">
                  Suspension Reason
                  <span style={{ color: 'rgba(255,255,255,0.5)', fontWeight: 'normal', marginLeft: '8px' }}>
                    (will be sent to the user)
                  </span>
                </label>
                <textarea
                  id="suspendReason"
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Enter the reason for suspending this post..."
                  rows={4}
                />
              </div>
            </div>

            <div className="report-modal-footer">
              <button className="report-cancel-btn" onClick={closeSuspendModal} disabled={isSuspending}>
                Cancel
              </button>
              <button
                className="report-submit-btn"
                onClick={handleSuspendPost}
                disabled={isSuspending}
                style={{ background: '#dc2626' }}
              >
                {isSuspending ? 'Suspending...' : 'Suspend Post'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default VideoFeed;
