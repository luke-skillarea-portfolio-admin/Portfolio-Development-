import React, { useEffect, useRef, useState } from 'react';

// Simple full-screen slideshow that auto-advances
export default function PhotoSlideshow({ images = [], isActive }) {
  const [index, setIndex] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!isActive) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    if (images.length <= 1) return;
    timerRef.current = setInterval(() => {
      setIndex((prev) => (prev + 1) % images.length);
    }, 2000);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isActive, images.length]);

  // Start at first image; if images prop changes, user can continue slideshow

  if (!images || images.length === 0) return null;

  const src = images[index]?.image_url || images[index]?.url || images[index];
  return (
    <>
      {/* Use feedVideo class to avoid stretching; it uses object-fit: contain */}
      <img src={src} alt="post" className="feedVideo" />
      {Array.isArray(images) && images.length > 1 ? (
        <div style={{ position: 'absolute', bottom: 100, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 6, zIndex: 6 }}>
          {images.map((_, i) => (
            <span key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i === index ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.35)' }} />
          ))}
        </div>
      ) : null}
    </>
  );
}
