import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Image as ImageIcon, Pause, Play, X } from 'lucide-react';
import type { ArchPlanShowcaseManifest } from '../types/showcase';

interface Props {
  manifest: ArchPlanShowcaseManifest;
  onExploreDetails: () => void;
}

export const OverviewSection: React.FC<Props> = ({ manifest, onExploreDetails }) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [autoplay, setAutoplay] = useState(true);
  const [galleryOpen, setGalleryOpen] = useState(false);

  const slides = manifest.slides;
  const activeSlide = slides[slideIdx] ?? slides[0];

  useEffect(() => {
    if (!autoplay || galleryOpen || slides.length <= 1) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [autoplay, galleryOpen, slides.length]);

  return (
    <section className="relative h-full w-full flex-shrink-0 overflow-hidden bg-[#181714] select-none">
      {/* Crossfade Hero Slideshow Image */}
      {slides.map((s, idx) => (
        <img
          key={s.id}
          src={s.imageUrl}
          alt={s.label}
          className={`absolute inset-0 h-full w-full object-cover transition-all duration-1000 ${
            idx === slideIdx ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.03] pointer-events-none'
          }`}
        />
      ))}

      {/* Cinematic Gradient Vignettes matching mockup */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#12110E]/90 via-[#12110E]/20 to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#12110E]/75 via-[#12110E]/25 to-transparent" />

      {/* Top-right Slideshow Controls */}
      <div className="absolute top-6 right-8 z-20 flex items-center gap-2">
        <div className="hidden md:flex items-center gap-2 rounded-full border border-white/25 bg-black/45 px-3.5 py-1.5 text-[11px] tracking-widest text-white/90 backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-[#C7AD84]" />
          <span>{activeSlide.label.toUpperCase()}</span>
        </div>
        <button
          onClick={() => setAutoplay((v) => !v)}
          title={autoplay ? 'Pause Slideshow' : 'Play Slideshow'}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-black/45 text-white/90 backdrop-blur-md transition hover:bg-white/20"
        >
          {autoplay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-black/45 text-white/90 backdrop-blur-md transition hover:bg-white/20"
          aria-label="Previous slide"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-black/45 text-white/90 backdrop-blur-md transition hover:bg-white/20"
          aria-label="Next slide"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom Left Content Overlay matching mockup _43bc17dc.jpg */}
      <div className="relative z-10 flex h-full flex-col justify-end p-6 sm:p-10 lg:p-14">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="mb-2 text-xs font-medium tracking-[0.22em] text-[#E5DEC9]">01 / OVERVIEW</p>
            <h1 className="font-serif-display text-3xl leading-[1.03] font-semibold tracking-wide text-white sm:text-5xl">
              {manifest.property.title}
            </h1>
            <p className="mt-2 text-base font-light text-white/90 sm:text-lg">{manifest.property.subtitle}</p>

            {/* Key Architectural Metric Pills */}
            <div className="mt-4 flex flex-wrap gap-2">
              {[
                manifest.property.bedrooms,
                manifest.property.bathrooms,
                `${manifest.property.totalAreaSqm} m²`,
                manifest.property.highlightPill,
              ].map((pill) => (
                <span
                  key={pill}
                  className="rounded border border-white/30 bg-black/40 px-2.5 py-1 text-[11px] font-medium tracking-wider text-white/95 backdrop-blur-sm"
                >
                  {pill}
                </span>
              ))}
            </div>

            <p className="mt-4 text-xs leading-relaxed text-white/80 sm:text-sm">{manifest.property.tagline}</p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={onExploreDetails}
                className="inline-flex items-center gap-2 rounded border border-white/40 bg-white/10 px-5 py-2.5 text-xs font-medium tracking-[0.14em] text-white backdrop-blur-md transition hover:border-[#C7AD84] hover:bg-[#8C7758]"
              >
                <span>EXPLORE VILLA DETAILS</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <span className="hidden text-xs text-white/60 sm:inline">Slide {slideIdx + 1} of {slides.length}</span>
            </div>
          </div>

          {/* Center bottom scroll hint & Right Gallery Trigger */}
          <div className="flex flex-wrap items-end justify-between gap-4 lg:flex-col lg:items-end">
            <div className="hidden xl:flex items-center gap-2 rounded-full border border-white/25 bg-black/40 px-4 py-1.5 text-[11px] tracking-[0.16em] text-white/85 backdrop-blur-md">
              <span>SCROLL HORIZONTALLY TO EXPLORE →</span>
            </div>

            <div className="flex flex-col items-end gap-2.5">
              <span className="rounded border border-white/25 bg-black/45 px-3 py-1 text-[10px] tracking-[0.16em] text-white/90 backdrop-blur-sm">
                {manifest.property.stylePill}
              </span>
              <button
                onClick={() => setGalleryOpen(true)}
                className="inline-flex items-center gap-2 rounded border border-white/35 bg-black/55 px-4 py-2 text-xs font-medium tracking-[0.14em] text-white backdrop-blur-md transition hover:bg-[#8C7758]"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>VIEW GALLERY ({slides.length} PHOTOS)</span>
              </button>

              {/* Compact Thumbnail Strip */}
              <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/45 p-1.5 backdrop-blur-md">
                {slides.map((s, i) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSlideIdx(i);
                      setAutoplay(false);
                    }}
                    className={`h-8 w-12 overflow-hidden rounded border transition ${
                      i === slideIdx ? 'border-[#D4B98E] ring-1 ring-[#D4B98E]' : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={s.imageUrl} alt={s.label} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox Gallery Modal */}
      {galleryOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#12110E]/95 p-6 text-white backdrop-blur-lg">
          <div className="flex items-center justify-between border-b border-white/15 pb-4">
            <div>
              <p className="text-[11px] tracking-[0.2em] text-[#C7AD84]">ARCHITECTURAL PHOTOGRAPHY ARCHIVE</p>
              <h2 className="font-serif-display text-2xl font-medium">{activeSlide.label}</h2>
            </div>
            <button
              onClick={() => setGalleryOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="relative my-4 flex-1 overflow-hidden rounded-lg border border-white/15 bg-black/50">
            <img src={activeSlide.imageUrl} alt={activeSlide.label} className="h-full w-full object-contain" />
            <button
              onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
              className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full border border-white/25 bg-black/60 p-3 hover:bg-[#8C7758]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
              className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full border border-white/25 bg-black/60 p-3 hover:bg-[#8C7758]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <p className="mb-3 text-center text-xs text-white/75">{activeSlide.caption}</p>
          <div className="flex justify-center gap-2 overflow-x-auto pb-1">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                onClick={() => setSlideIdx(idx)}
                className={`h-14 w-24 flex-shrink-0 overflow-hidden rounded border transition ${
                  idx === slideIdx ? 'border-[#D4B98E] scale-105' : 'border-white/20 opacity-60 hover:opacity-100'
                }`}
              >
                <img src={s.imageUrl} alt={s.label} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
