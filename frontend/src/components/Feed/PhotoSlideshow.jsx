import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function PhotoSlideshow({ images = [], isActive }) {
  const [index, setIndex] = useState(0);

  if (!images || images.length === 0) return null;

  const goToNext = () => setIndex((prev) => (prev + 1) % images.length);
  const goToPrev = () => setIndex((prev) => (prev - 1 + images.length) % images.length);
  const src = images[index]?.image_url || images[index]?.url || images[index];
  
  return (
    <>
      <img src={src} alt="post" className="feedVideo" />
      
      {images.length > 1 && (
        <>
          {index > 0 && (
            <button
              className="photo-nav-button photo-nav-prev"
              onClick={(e) => { e.stopPropagation(); goToPrev(); }}
              aria-label="Previous photo"
            >
              <ChevronLeft size={24} />
            </button>
          )}
          
          {index < images.length - 1 && (
            <button
              className="photo-nav-button photo-nav-next"
              onClick={(e) => { e.stopPropagation(); goToNext(); }}
              aria-label="Next photo"
            >
              <ChevronRight size={24} />
            </button>
          )}
          
          <div className="photo-indicators">
            {images.map((_, i) => (
              <span key={i} className={`photo-dot ${i === index ? 'active' : ''}`} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
