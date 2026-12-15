import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Eye, Layers, Maximize2, Minimize2, Minus, Plus, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ArchPlanShowcaseManifest, ElevationView } from '../types/showcase';

interface Props {
  manifest: ArchPlanShowcaseManifest;
}

const ElevationOrthoCard: React.FC<{
  view: ElevationView;
  showCallouts: boolean;
  isSingle?: boolean;
  onInspect: (img: string, title: string, subtitle?: string) => void;
  onFullscreen: (img: string, title: string, subtitle?: string) => void;
}> = ({ view, showCallouts, isSingle = false, onInspect, onFullscreen }) => {
  const src = view.imageUrl ?? '/assets/villa/ortho-south.jpg';
  return (
    <div className={`relative rounded-lg border border-[#DED7C8] bg-white p-3 shadow-xs ${isSingle ? 'mx-auto w-full max-w-[760px]' : ''}`}>
      <div className="relative mx-auto flex items-center justify-center overflow-hidden rounded-md border border-[#E5DFD2] bg-[#EDE9E0]">
        <img
          src={src}
          alt={view.title}
          onClick={() => onInspect(src, view.title, view.subtitle)}
          className={`w-full ${isSingle ? 'max-h-[410px]' : 'max-h-[250px]'} object-contain cursor-zoom-in transition hover:opacity-95`}
        />

        {/* Datum Elevation Scale Overlay (Right Axis) */}
        {showCallouts && (
          <div className="pointer-events-none absolute inset-y-0 right-2 flex flex-col justify-between py-6 text-right font-mono-tech text-[9.5px] font-semibold">
            <span className="rounded bg-black/75 px-2 py-0.5 text-[#F5EAD6] backdrop-blur-xs">
              {view.datumPeak}
            </span>
            <span className="rounded bg-black/75 px-2 py-0.5 text-[#E2E8F0] backdrop-blur-xs">
              {view.datumFirst}
            </span>
            <span className="rounded bg-black/75 px-2 py-0.5 text-[#CBD5E1] backdrop-blur-xs">
              {view.datumGround}
            </span>
          </div>
        )}

        {/* Interactive Architectural Material & Structure Callout Pins */}
        {showCallouts &&
          view.callouts.map((c) => (
            <div
              key={c.label}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${c.anchorX}%`, top: `${c.anchorY}%` }}
            >
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-white bg-[#8C7758] shadow-md" />
                <span className="hidden sm:inline-block whitespace-nowrap rounded border border-white/25 bg-black/78 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm backdrop-blur-xs">
                  {c.label}
                </span>
              </div>
            </div>
          ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDE8DC] pt-2 text-xs">
        <div>
          <span className="font-semibold tracking-[0.14em] text-[#1C1B18]">{view.title}</span>
          <span className="ml-2 text-[11px] text-[#6F6A5F]">{view.subtitle}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onInspect(src, view.title, view.subtitle)}
            className="inline-flex items-center gap-1 rounded border border-[#DED7C8] px-2 py-0.5 text-[10px] font-medium text-[#5A554B] hover:border-[#8C7758] hover:text-[#1C1B18]"
          >
            <Layers className="h-3 w-3" /> INSPECT
          </button>
          <button
            type="button"
            onClick={() => onFullscreen(src, view.title, view.subtitle)}
            className="inline-flex items-center gap-1 rounded border border-[#DED7C8] px-2 py-0.5 text-[10px] font-medium text-[#5A554B] hover:border-[#8C7758] hover:text-[#1C1B18]"
          >
            <Maximize2 className="h-3 w-3" /> FULLSCREEN
          </button>
        </div>
      </div>
    </div>
  );
};

export const ElevationsSection: React.FC<Props> = ({ manifest }) => {
  const [filter, setFilter] = useState<'all' | 'south' | 'north' | 'west' | 'east' | 'isometric'>('all');
  const [showCallouts, setShowCallouts] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [lightbox, setLightbox] = useState<{ src: string; title: string; subtitle?: string; requestNativeFs?: boolean } | null>(null);
  const [modalZoom, setModalZoom] = useState(1);
  const [isNativeFs, setIsNativeFs] = useState(false);
  const lightboxRef = useRef<HTMLDivElement | null>(null);

  const openInspectModal = (src: string, title: string, subtitle?: string) => {
    setModalZoom(1);
    setLightbox({ src, title, subtitle, requestNativeFs: false });
  };

  const openFullscreenModal = (src: string, title: string, subtitle?: string) => {
    setModalZoom(1);
    setLightbox({ src, title, subtitle, requestNativeFs: true });
  };

  const closeLightbox = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setLightbox(null);
    setModalZoom(1);
  };

  // Trigger native Fullscreen cleanly when requested via FULLSCREEN button, plus ESC key to close!
  useEffect(() => {
    if (!lightbox) return;
    if (lightbox.requestNativeFs && lightboxRef.current && lightboxRef.current.requestFullscreen) {
      lightboxRef.current.requestFullscreen().catch(() => {
        // Fallback: portal full-viewport modal is already covering 100vw x 100vh!
      });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
    };
    const onFsChange = () => setIsNativeFs(Boolean(document.fullscreenElement));
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [lightbox]);

  const toggleNativeFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (lightboxRef.current?.requestFullscreen) {
      lightboxRef.current.requestFullscreen().catch(() => {});
    }
  };

  const visibleElevations =
    filter === 'all'
      ? manifest.elevations
      : filter === 'isometric'
        ? []
        : manifest.elevations.filter((e) => e.id === filter);

  const isoSheets = manifest.isometricSheets ?? [];

  return (
    <section className="drafting-grid relative flex h-full w-full flex-shrink-0 flex-col justify-between overflow-y-auto p-5 lg:overflow-hidden lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-[0.14em] text-[#1C1B18] sm:text-xl">
            03 / ARCHITECTURAL ELEVATIONS &amp; ISOMETRICS
          </h2>
          <p className="text-xs text-[#6F6A5F]">
            Scale 1:100 &nbsp;|&nbsp; Full-Resolution Orthographic Elevations &amp; 3D Isometric Model Sheets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'ALL 4 ORTHOS' },
            { id: 'south', label: 'SOUTH (POOL)' },
            { id: 'north', label: 'NORTH (STREET)' },
            { id: 'west', label: 'WEST' },
            { id: 'east', label: 'EAST' },
            { id: 'isometric', label: `ISOMETRIC SHEETS (${isoSheets.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`rounded border px-2.5 py-1.5 text-[10.5px] font-medium tracking-wider transition ${
                filter === tab.id
                  ? 'border-[#8C7758] bg-[#8C7758] text-white'
                  : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {filter !== 'isometric' && (
            <button
              onClick={() => setShowCallouts((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
                showCallouts
                  ? 'border-[#8C7758] bg-[#8C7758]/10 text-[#1C1B18]'
                  : 'border-[#DED7C8] bg-white text-[#6F6A5F]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>CALLOUTS [{showCallouts ? 'ON' : 'OFF'}]</span>
            </button>
          )}
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded border border-[#DED7C8] bg-white px-3 py-1.5 text-[11px] font-medium tracking-wider text-[#1C1B18] hover:border-[#8C7758]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Main Sheet Viewport */}
      <div className="relative my-3 flex-1 overflow-y-auto pr-1">
        <div className="sticky top-2 float-right z-10 flex items-center gap-1 rounded border border-[#DED7C8] bg-white/95 p-1 shadow-xs">
          <button onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))} className="rounded p-1 hover:bg-[#EDE8DC]">
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.1).toFixed(2))))} className="rounded p-1 hover:bg-[#EDE8DC]">
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setZoom(1)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] hover:bg-[#EDE8DC]">
            <Maximize2 className="h-3 w-3" />
            <span>FIT</span>
          </button>
        </div>

        <div className="transition-transform origin-top" style={{ transform: `scale(${zoom})` }}>
          {filter === 'isometric' ? (
            <div className="mx-auto grid max-w-[1160px] grid-cols-1 gap-4 xl:grid-cols-2">
              {isoSheets.map((sheet) => (
                <div key={sheet.id} className="rounded-lg border border-[#DED7C8] bg-white p-3 shadow-xs">
                  <img
                    src={sheet.imageUrl}
                    alt={sheet.title}
                    onClick={() => openInspectModal(sheet.imageUrl, sheet.title, sheet.subtitle)}
                    className="mx-auto max-h-[260px] w-full rounded border border-[#E5DFD2] object-contain cursor-zoom-in bg-[#F7F5F0]"
                  />
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#EDE8DC] pt-2">
                    <div>
                      <div className="text-xs font-semibold tracking-[0.12em] text-[#1C1B18]">{sheet.title}</div>
                      <div className="text-[11px] text-[#6F6A5F]">{sheet.subtitle}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openInspectModal(sheet.imageUrl, sheet.title, sheet.subtitle)}
                        className="inline-flex items-center gap-1 rounded border border-[#DED7C8] px-2 py-1 text-[10px] font-medium text-[#5A554B] hover:border-[#8C7758]"
                      >
                        <Layers className="h-3 w-3" /> INSPECT
                      </button>
                      <button
                        type="button"
                        onClick={() => openFullscreenModal(sheet.imageUrl, sheet.title, sheet.subtitle)}
                        className="inline-flex items-center gap-1 rounded border border-[#DED7C8] px-2 py-1 text-[10px] font-medium text-[#5A554B] hover:border-[#8C7758]"
                      >
                        <Maximize2 className="h-3 w-3" /> FULLSCREEN
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={`mx-auto grid gap-4 ${filter === 'all' ? 'max-w-[1160px] grid-cols-1 xl:grid-cols-2' : 'max-w-[780px] grid-cols-1'}`}>
              {visibleElevations.map((ev) => (
                <ElevationOrthoCard
                  key={ev.id}
                  view={ev}
                  showCallouts={showCallouts}
                  isSingle={filter !== 'all'}
                  onInspect={openInspectModal}
                  onFullscreen={openFullscreenModal}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Material Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="rounded-lg border border-[#DED7C8] bg-white/95 px-4 py-2.5 shadow-xs">
          <div className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#6F6A5F]">EXTRACTED ORTHO MATERIAL PALETTE</div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#1C1B18]">
            {[
              { color: '#C9BCAA', label: 'Dry-Stacked Limestone' },
              { color: '#A17146', label: 'Vertical Cedar Slats' },
              { color: '#DBD6CD', label: 'Architectural Concrete' },
              { color: '#25272A', label: 'Charcoal Aluminum' },
              { color: '#9FD3E0', label: 'Stepped Pool & Glass' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs border border-black/20" style={{ backgroundColor: item.color }} />
                <span className="text-[11px]">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="font-mono-tech text-[11px] text-[#6F6A5F]">
          SHEET A-201 &nbsp;•&nbsp; ORTHOGRAPHIC ELEVATIONS &amp; ISOMETRIC SHEETS
        </div>
      </div>

      {/* Portal-Mounted Fullscreen / Inspect Lightbox (escapes transformed horizontal slide rail completely!) */}
      {lightbox &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={lightboxRef}
            className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/92 p-4 sm:p-8 backdrop-blur-md"
            onClick={closeLightbox}
          >
            <div
              className="mb-3 flex w-full max-w-6xl items-center justify-between gap-3 rounded-lg border border-white/15 bg-black/70 px-4 py-2.5 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="text-xs font-semibold tracking-[0.16em]">{lightbox.title}</div>
                {lightbox.subtitle && <div className="text-[11px] text-white/65">{lightbox.subtitle}</div>}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                  className="inline-flex items-center gap-1 rounded border border-white/25 bg-white/10 px-2 py-1 text-[10.5px] hover:bg-white/20"
                  title="Zoom Out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono-tech text-[11px] text-white/80 min-w-[40px] text-center">{Math.round(modalZoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setModalZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="inline-flex items-center gap-1 rounded border border-white/25 bg-white/10 px-2 py-1 text-[10.5px] hover:bg-white/20"
                  title="Zoom In"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={toggleNativeFullscreen}
                  className="inline-flex items-center gap-1 rounded border border-white/25 bg-white/10 px-2.5 py-1 text-[10.5px] font-medium hover:bg-white/20"
                >
                  {isNativeFs ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  <span>{isNativeFs ? 'EXIT FULL' : 'FULLSCREEN'}</span>
                </button>
                <button
                  type="button"
                  onClick={closeLightbox}
                  className="inline-flex items-center gap-1 rounded border border-white/35 bg-[#8C7758] px-3 py-1 text-[10.5px] font-semibold text-white hover:bg-[#a68d68]"
                >
                  <X className="h-3.5 w-3.5" /> CLOSE
                </button>
              </div>
            </div>
            <div
              className="flex max-h-[84vh] w-full max-w-6xl flex-1 items-center justify-center overflow-auto rounded-lg border border-white/20 bg-[#141416] p-3 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={lightbox.src}
                alt={lightbox.title}
                style={{ transform: `scale(${modalZoom})`, transformOrigin: 'center center' }}
                className="max-h-[80vh] max-w-full rounded object-contain transition-transform duration-150"
              />
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
};
