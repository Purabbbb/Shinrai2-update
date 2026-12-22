import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { CAMPUS_GALLERY_ITEMS } from '../../campusImages';

export function LandingGallery() {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (activeIndex === null) return;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveIndex(null);
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => (prev === null ? null : (prev + 1) % CAMPUS_GALLERY_ITEMS.length));
      } else if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) =>
          prev === null ? null : (prev - 1 + CAMPUS_GALLERY_ITEMS.length) % CAMPUS_GALLERY_ITEMS.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      lastTriggerRef.current?.focus();
    };
  }, [activeIndex]);

  const activeItem = activeIndex !== null ? CAMPUS_GALLERY_ITEMS[activeIndex] : null;

  return (
    <section id="campus" className="lp-section" style={{ paddingTop: 0 }} aria-labelledby="lp-campus-heading">
      <div className="lp-container">
        <div className="lp-section-head">
          <h2 id="lp-campus-heading" className="lp-h2">
            Built around <em>Manav Rachna&apos;s</em> campus
          </h2>
          <p className="lp-lead">
            Every academic block, lab wing, library floor, hostel and mess facility connects to the same tracking system.
          </p>
        </div>

        <div className="lp-gallery-mosaic">
          {CAMPUS_GALLERY_ITEMS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`lp-gallery-tile${idx === 0 ? ' is-lead' : ''}`}
              onClick={(e) => {
                lastTriggerRef.current = e.currentTarget;
                setActiveIndex(idx);
              }}
              aria-label={`View ${item.caption}`}
            >
              <img
                src={item.src}
                width={item.width}
                height={item.height}
                alt={item.alt}
                loading="lazy"
                decoding="async"
                style={{
                  backgroundImage: `url("${item.blurDataUrl}")`,
                  backgroundSize: 'cover',
                }}
              />
              <span className="lp-gallery-caption">{item.caption}</span>
            </button>
          ))}
        </div>
      </div>

      {activeItem && (
        <div
          className="lp-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.caption}
          onClick={() => setActiveIndex(null)}
        >
          <div className="lp-lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="lp-lightbox-media">
              <img src={activeItem.src} alt={activeItem.alt} width={activeItem.width} height={activeItem.height} />
            </div>
            <div className="lp-lightbox-bar">
              <div>
                <div style={{ fontWeight: 600, color: '#0F2447' }}>{activeItem.caption}</div>
                <div style={{ fontSize: 14, color: '#64748B' }}>{activeItem.credit}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="lp-btn-icon"
                  aria-label="Previous campus location"
                  onClick={() =>
                    setActiveIndex((prev) =>
                      prev === null ? 0 : (prev - 1 + CAMPUS_GALLERY_ITEMS.length) % CAMPUS_GALLERY_ITEMS.length
                    )
                  }
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="lp-btn-icon"
                  aria-label="Next campus location"
                  onClick={() =>
                    setActiveIndex((prev) => (prev === null ? 0 : (prev + 1) % CAMPUS_GALLERY_ITEMS.length))
                  }
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <button
                  ref={closeBtnRef}
                  type="button"
                  className="lp-btn-icon"
                  aria-label="Close gallery preview"
                  onClick={() => setActiveIndex(null)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
