import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Maximize2, Menu, Minimize2, Upload, Volume2, VolumeX, X } from 'lucide-react';
import { COURTYARD_VILLA_MANIFEST } from './data/courtyardVillaManifest';
import { ambientAudio } from './services/ambientAudioEngine';
import { OverviewSection } from './components/OverviewSection';
import { FloorPlansSection } from './components/FloorPlansSection';
import { ElevationsSection } from './components/ElevationsSection';
import { EnquireSection } from './components/EnquireSection';
import type { ZoneMaterialsState } from './three/CourtyardVillaScene';
import type { ArchPlanShowcaseManifest, Captured3DCameraShot, MaterialSwatch, MaterialZoneId, SectionId } from './types/showcase';

const loadInspectorChunk = () => import('./components/Inspector3DSection');
const loadWalkthroughChunk = () => import('./components/WalkthroughSection');
const loadRenderStudioChunk = () => import('./components/RenderStudioSection');
const loadTour360Chunk = () => import('./components/Tour360Section');
const loadStandalonePanoChunk = () => import('./components/StandalonePanoViewer');

const Inspector3DSection = lazy(() => loadInspectorChunk().then((m) => ({ default: m.Inspector3DSection })));
const WalkthroughSection = lazy(() => loadWalkthroughChunk().then((m) => ({ default: m.WalkthroughSection })));
const RenderStudioSection = lazy(() => loadRenderStudioChunk().then((m) => ({ default: m.RenderStudioSection })));
const Tour360Section = lazy(() => loadTour360Chunk().then((m) => ({ default: m.Tour360Section })));
const StandalonePanoViewer = lazy(() => loadStandalonePanoChunk().then((m) => ({ default: m.StandalonePanoViewer })));

const SECTIONS: { id: SectionId; num: string; label: string }[] = [
  { id: 'overview', num: '01', label: 'OVERVIEW' },
  { id: 'floor-plans', num: '02', label: 'FLOOR PLANS' },
  { id: 'elevations', num: '03', label: 'ELEVATIONS' },
  { id: 'inspector-3d', num: '04', label: '3D INSPECTOR' },
  { id: 'walkthrough', num: '05', label: 'WALKTHROUGH' },
  { id: 'render-studio', num: '06', label: 'AI RENDER STUDIO' },
  { id: 'tour-360', num: '07', label: '360° TOUR' },
  { id: 'enquire', num: '08', label: 'ENQUIRE' },
];

const SITE_ACCESS_PASSWORD = '5';
const SITE_UNLOCK_KEY = 'archplan_site_unlocked_v1';

export function App() {
  const isStandalonePanoMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('panoViewer') === '1';
  }, []);
  const [siteUnlocked, setSiteUnlocked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return sessionStorage.getItem(SITE_UNLOCK_KEY) === '1';
  });
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput.trim() === SITE_ACCESS_PASSWORD) {
      sessionStorage.setItem(SITE_UNLOCK_KEY, '1');
      setSiteUnlocked(true);
      setPasswordError('');
      setPasswordInput('');
    } else {
      setPasswordError('Incorrect password. Please try again.');
    }
  };

  const handleLockSite = () => {
    sessionStorage.removeItem(SITE_UNLOCK_KEY);
    setSiteUnlocked(false);
    setPasswordInput('');
    setPasswordError('');
  };
  const initialSectionIdx = useMemo(() => {
    if (typeof window === 'undefined') return 0;
    const sec = new URLSearchParams(window.location.search).get('section');
    const idx = sec ? SECTIONS.findIndex((s) => s.id === sec) : -1;
    return idx >= 0 ? idx : 0;
  }, []);
  const [manifest, setManifest] = useState<ArchPlanShowcaseManifest>(COURTYARD_VILLA_MANIFEST);
  const [activeIndex, setActiveIndex] = useState(initialSectionIdx);
  // Tracks which horizontal section has finished its 520ms GPU slide transition so heavy WebGL/AI tabs NEVER stutter the slide!
  const [settledIndex, setSettledIndex] = useState(initialSectionIdx);
  const [mountedHeavy, setMountedHeavy] = useState<{ inspector: boolean; walkthrough: boolean; studio: boolean; tour360: boolean }>({
    inspector: initialSectionIdx === 3,
    walkthrough: initialSectionIdx === 4,
    studio: initialSectionIdx === 5,
    tour360: initialSectionIdx === 6,
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const [geminiKey, setGeminiKey] = useState(
    () => localStorage.getItem('archplan_web_gemini_key') || (viteEnv?.VITE_GEMINI_API_KEY ?? ''),
  );
  const [falKey, setFalKey] = useState(
    () => localStorage.getItem('archplan_web_fal_key') || (viteEnv?.VITE_FAL_API_KEY ?? ''),
  );
  const [capturedCameraShot, setCapturedCameraShot] = useState<Captured3DCameraShot | null>(null);
  const [savedCameraShots, setSavedCameraShots] = useState<Captured3DCameraShot[]>([]);
  const [ambientOn, setAmbientOn] = useState(() => ambientAudio.getState().enabled);
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );

  useEffect(() => {
    ambientAudio.armAutoStart();
    return ambientAudio.subscribe((st) => setAmbientOn(st.enabled));
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key.toLowerCase() !== 'f') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      toggleFullscreen();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleFullscreen]);

  // Background idle pre-warming: silently fetches Three.js chunks + compact 3.5MB 3D textures/HDRI after Overview paints!
  useEffect(() => {
    const startPrewarm = () => {
      void loadInspectorChunk();
      void loadWalkthroughChunk();
      void import('./three/CourtyardVillaScene').then((m) => m.preloadCourtyardVillaAssets());
    };
    const timer = window.setTimeout(() => {
      if ('requestIdleCallback' in window) {
        (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback(
          startPrewarm,
          { timeout: 2000 },
        );
      } else {
        startPrewarm();
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, []);

  const manifestInputRef = useRef<HTMLInputElement | null>(null);

  // Load client override manifest if deployed inside `public/project-manifest.json`
  useEffect(() => {
    fetch('/project-manifest.json')
      .then((r) =>
        r.ok && r.headers.get('content-type')?.includes('application/json') ? r.json() : null,
      )
      .then((data: ArchPlanShowcaseManifest | null) => {
        if (data?.property?.title && data?.slides?.length) {
          setManifest(data);
        }
      })
      .catch(() => {
        // Default Courtyard Villa manifest remains active
      });
  }, []);

  const defaultMaterialsMap = useMemo<ZoneMaterialsState>(() => {
    const byId = new Map(manifest.materials.map((m) => [m.id, m]));
    const fallback = manifest.materials[0];
    return {
      terrace: byId.get(manifest.defaultZoneMaterials.terrace) ?? fallback,
      'stone-piers': byId.get(manifest.defaultZoneMaterials['stone-piers']) ?? fallback,
      'timber-soffit': byId.get(manifest.defaultZoneMaterials['timber-soffit']) ?? fallback,
      'facade-plaster': byId.get(manifest.defaultZoneMaterials['facade-plaster']) ?? fallback,
      'metal-frames': byId.get(manifest.defaultZoneMaterials['metal-frames']) ?? fallback,
    };
  }, [manifest]);

  const [zoneMaterials, setZoneMaterials] = useState<ZoneMaterialsState>(defaultMaterialsMap);
  useEffect(() => {
    setZoneMaterials(defaultMaterialsMap);
  }, [defaultMaterialsMap]);

  const handleUpdateZoneMaterial = (zone: MaterialZoneId, swatch: MaterialSwatch) => {
    setZoneMaterials((prev) => ({ ...prev, [zone]: swatch }));
  };

  const scrollToSection = (index: number) => {
    const clamped = Math.max(0, Math.min(SECTIONS.length - 1, index));
    setActiveIndex(clamped);
  };

  // Defer mounting/activating heavy WebGL & AI panels until AFTER the 520ms horizontal slide completes smoothly!
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettledIndex(activeIndex);
      if (activeIndex === 3) setMountedHeavy((p) => (p.inspector ? p : { ...p, inspector: true }));
      if (activeIndex === 4) setMountedHeavy((p) => (p.walkthrough ? p : { ...p, walkthrough: true }));
      if (activeIndex === 5) setMountedHeavy((p) => (p.studio ? p : { ...p, studio: true }));
      if (activeIndex === 6) setMountedHeavy((p) => (p.tour360 ? p : { ...p, tour360: true }));
    }, 540);
    return () => window.clearTimeout(timer);
  }, [activeIndex]);

  // Keyboard arrow navigation between horizontal sections (when not typing in inputs)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || activeIndex === 4 || activeIndex === 6) return;
      if (e.key === 'PageDown') {
        e.preventDefault();
        scrollToSection(activeIndex + 1);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        scrollToSection(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex]);

  const handleUploadManifest = async (file: File) => {
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as ArchPlanShowcaseManifest;
      if (parsed?.property?.title && parsed?.slides?.length) {
        setManifest(parsed);
        scrollToSection(0);
      }
    } catch {
      // ignore invalid JSON
    }
  };

  const handleUpdateKeys = (g: string, f: string) => {
    setGeminiKey(g);
    setFalKey(f);
    localStorage.setItem('archplan_web_gemini_key', g);
    localStorage.setItem('archplan_web_fal_key', f);
  };

  if (isStandalonePanoMode) {
    return (
      <Suspense
        fallback={
          <div className="flex h-screen w-screen items-center justify-center bg-[#0a0e16] text-xs font-semibold tracking-[0.18em] text-[#E5DEC9]">
            LOADING INTERACTIVE 360° PANORAMA…
          </div>
        }
      >
        <StandalonePanoViewer
          zoneMaterials={zoneMaterials}
          defaultPropertyTitle={manifest.property.title}
        />
      </Suspense>
    );
  }

  if (!siteUnlocked) {
    return (
      <div className="flex h-[100dvh] w-screen items-center justify-center bg-[#F6F3EC] px-4 text-[#1C1B18]">
        <div className="w-full max-w-sm rounded-2xl border border-[#DED7C8] bg-[#FAF8F3] p-8 shadow-[0_24px_70px_rgba(28,27,24,0.12)]">
          <div className="mb-6 flex flex-col items-center text-center">
            <svg viewBox="0 0 36 40" className="mb-3 h-10 w-10 text-[#8C7758]" fill="none" stroke="currentColor" strokeWidth="1.5">
              <polygon points="18,2 33,10 33,30 18,38 3,30 3,10" />
              <polygon points="18,8 27,13 27,27 18,32 9,27 9,13" strokeOpacity="0.55" />
              <path d="M18 13v14M13 18h10" strokeWidth="1.4" />
            </svg>
            <div className="font-serif-display text-2xl font-semibold tracking-[0.22em] text-[#1C1B18]">
              {manifest.brand.estateName}
            </div>
            <p className="mt-1.5 text-[11px] font-medium tracking-[0.16em] uppercase text-[#7B7263]">
              Private Architectural Showcase
            </p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="site-access-password"
                className="mb-1.5 block text-[10px] font-semibold tracking-[0.16em] uppercase text-[#5A554B]"
              >
                Access Password
              </label>
              <input
                id="site-access-password"
                data-testid="web-password-input"
                type="password"
                autoFocus
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (passwordError) setPasswordError('');
                }}
                placeholder="Enter password"
                className="w-full rounded-lg border border-[#D4CBBA] bg-white px-3.5 py-2.5 text-sm text-[#1C1B18] outline-none transition focus:border-[#8C7758] focus:ring-2 focus:ring-[#8C7758]/20"
              />
              {passwordError && (
                <p className="mt-1.5 text-xs font-medium text-red-600">{passwordError}</p>
              )}
            </div>

            <button
              type="submit"
              data-testid="web-password-submit"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1C1B18] px-4 py-2.5 text-xs font-semibold tracking-[0.18em] uppercase text-[#FAF8F3] transition hover:bg-[#8C7758]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Unlock Showcase</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F6F3EC] text-[#1C1B18]">
      {/* Luxury Architectural Sticky Header matching Steyn City Mockup */}
      <header className="z-30 flex-shrink-0 border-b border-[#DED7C8] bg-[#FAF8F3]">
        <div className="flex items-center justify-between px-4 py-3 sm:px-8">
          {/* Left: Burger + Estate Links */}
          <div className="flex items-center gap-5">
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded p-1.5 text-[#1C1B18] hover:bg-[#EDE8DC]"
              aria-label="Open menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <nav className="hidden md:flex items-center gap-4 text-[11px] font-medium tracking-[0.18em] text-[#4B473E]">
              {manifest.brand.navLinks.map((link, idx) => (
                <React.Fragment key={link}>
                  {idx > 0 && <span className="text-[#BFB5A2]">•</span>}
                  <button
                    onClick={() => scrollToSection(idx)}
                    className="transition hover:text-[#8C7758]"
                  >
                    {link}
                  </button>
                </React.Fragment>
              ))}
            </nav>
          </div>

          {/* Center Crest + Estate Wordmark */}
          <button
            onClick={() => scrollToSection(0)}
            className="flex items-center gap-2.5 text-center transition hover:opacity-80"
          >
            <svg viewBox="0 0 36 40" className="h-7 w-7 text-[#8C7758]" fill="none" stroke="currentColor" strokeWidth="1.5">
              <polygon points="18,2 33,10 33,30 18,38 3,30 3,10" />
              <polygon points="18,8 27,13 27,27 18,32 9,27 9,13" strokeOpacity="0.55" />
              <path d="M18 13v14M13 18h10" strokeWidth="1.4" />
            </svg>
            <span className="font-serif-display text-xl font-semibold tracking-[0.22em] text-[#1C1B18] sm:text-2xl">
              {manifest.brand.estateName}
            </span>
          </button>

          {/* Right: Global Ambient Audio + Load Desktop Export + Book Private Viewing CTA */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="web-lock-btn"
              onClick={handleLockSite}
              title="Lock Showcase"
              className="inline-flex items-center gap-1.5 rounded border border-[#DED7C8] bg-white px-2.5 py-2 text-[10px] font-semibold tracking-[0.14em] text-[#5A554B] transition hover:border-[#8C7758]"
            >
              <Lock className="h-3.5 w-3.5 text-[#8C7758]" />
              <span className="hidden lg:inline">LOCK</span>
            </button>
            <button
              type="button"
              data-testid="web-fullscreen-toggle-btn"
              onClick={toggleFullscreen}
              title="Toggle Fullscreen (Shortcut: F)"
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-2 text-[10px] font-semibold tracking-[0.14em] transition ${
                isFullscreen
                  ? 'border-[#8C7758] bg-[#8C7758]/15 text-[#1C1B18]'
                  : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
              }`}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5 text-[#8C7758]" /> : <Maximize2 className="h-3.5 w-3.5 text-[#8C7758]" />}
              <span className="hidden sm:inline">{isFullscreen ? 'EXIT FULL' : 'FULLSCREEN'}</span>
            </button>
            <button
              type="button"
              data-testid="web-global-ambient-audio-btn"
              onClick={() => ambientAudio.toggle()}
              title="Toggle Nature & Neighbourhood Ambient Soundscape (birds, gentle wind in trees, distant traffic & dog)"
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-2 text-[10px] font-semibold tracking-[0.14em] transition ${
                ambientOn
                  ? 'border-[#8C7758] bg-[#8C7758]/15 text-[#1C1B18]'
                  : 'border-[#DED7C8] bg-white text-[#5A554B] hover:border-[#8C7758]'
              }`}
            >
              {ambientOn ? <Volume2 className="h-3.5 w-3.5 text-[#8C7758]" /> : <VolumeX className="h-3.5 w-3.5 text-[#8C7758]" />}
              <span>{ambientOn ? 'AUDIO ON' : 'AUDIO OFF'}</span>
            </button>
            <input
              ref={manifestInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadManifest(file);
              }}
            />
            <button
              onClick={() => manifestInputRef.current?.click()}
              title="Load client showcase JSON exported from ArchPlan AI Studio"
              className="hidden sm:inline-flex items-center gap-1.5 rounded border border-[#DED7C8] bg-white px-3 py-2 text-[10px] font-medium tracking-[0.14em] text-[#5A554B] transition hover:border-[#8C7758]"
            >
              <Upload className="h-3 w-3 text-[#8C7758]" />
              <span>LOAD EXPORT</span>
            </button>
            <button
              onClick={() => scrollToSection(7)}
              className="rounded bg-[#8C7758] px-4 py-2 text-[11px] font-semibold tracking-[0.16em] text-white shadow-xs transition hover:bg-[#6E5C42]"
            >
              {manifest.brand.ctaLabel}
            </button>
          </div>
        </div>

        {/* Horizontal Section Numbered Rail matching Mockup */}
        <div className="flex items-center justify-between border-t border-[#EAE4D7] bg-[#F6F3EC] px-4 sm:px-8">
          <button
            onClick={() => scrollToSection(activeIndex - 1)}
            disabled={activeIndex === 0}
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded text-[#6F6A5F] hover:text-[#1C1B18] disabled:opacity-30"
            aria-label="Previous section"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <nav className="flex flex-1 items-center justify-start gap-2 overflow-x-auto py-2 sm:justify-center sm:gap-5">
            {SECTIONS.map((sec, i) => {
              const active = i === activeIndex;
              return (
                <React.Fragment key={sec.id}>
                  {i > 0 && <span className="hidden lg:inline text-[#BFB5A2]">•</span>}
                  <button
                    onClick={() => scrollToSection(i)}
                    className={`flex-shrink-0 border-b-2 pb-1 text-[11px] tracking-[0.16em] transition ${
                      active
                        ? 'border-[#8C7758] font-semibold text-[#1C1B18]'
                        : 'border-transparent font-normal text-[#6F6A5F] hover:text-[#1C1B18]'
                    }`}
                  >
                    <span className="text-[#8C7758]">{sec.num}</span> {sec.label}
                  </button>
                </React.Fragment>
              );
            })}
          </nav>

          <button
            onClick={() => scrollToSection(activeIndex + 1)}
            disabled={activeIndex === SECTIONS.length - 1}
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded text-[#6F6A5F] hover:text-[#1C1B18] disabled:opacity-30"
            aria-label="Next section"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-[#DED7C8] bg-white px-6 py-4 text-xs shadow-md">
            <div className="flex flex-wrap gap-3">
              {SECTIONS.map((s, i) => (
                <button
                  key={s.id}
                  onClick={() => {
                    scrollToSection(i);
                    setMobileMenuOpen(false);
                  }}
                  className="rounded border border-[#DED7C8] px-3 py-1.5 font-medium tracking-wider hover:border-[#8C7758]"
                >
                  {s.num} {s.label}
                </button>
              ))}
              <button
                onClick={() => {
                  manifestInputRef.current?.click();
                  setMobileMenuOpen(false);
                }}
                className="rounded border border-[#8C7758] px-3 py-1.5 font-medium text-[#8C7758]"
              >
                Import ArchPlan Export JSON
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main GPU-Composited Silky Smooth 7-Panel Viewport (zero scroll-snap hooks!) */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <div
          className="flex h-full w-full"
          style={{
            transform: `translate3d(-${activeIndex * 100}%, 0, 0)`,
            transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'transform',
          }}
        >
        <div className="h-full w-full flex-shrink-0">
          <OverviewSection manifest={manifest} onExploreDetails={() => scrollToSection(1)} />
        </div>
        <div className="h-full w-full flex-shrink-0">
          <FloorPlansSection
            manifest={manifest}
            onJumpToWalkthrough={() => scrollToSection(4)}
            onJumpToEnquire={() => scrollToSection(7)}
          />
        </div>
        <div className="h-full w-full flex-shrink-0">
          <ElevationsSection manifest={manifest} />
        </div>
        <div className="h-full w-full flex-shrink-0">
          {mountedHeavy.inspector ? (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#F6F3EC] text-xs font-semibold tracking-[0.18em] text-[#6F6A5F]">
                  INITIALIZING 3D ARCHITECTURAL INSPECTOR...
                </div>
              }
            >
              <Inspector3DSection
                manifest={manifest}
                zoneMaterials={zoneMaterials}
                isActive={activeIndex === 3 && settledIndex === 3}
                onUpdateZoneMaterial={handleUpdateZoneMaterial}
                savedShots={savedCameraShots}
                onSaveCameraShot={(shot) => {
                  setSavedCameraShots((prev) => [shot, ...prev.filter((s) => s.id !== shot.id)].slice(0, 12));
                  setCapturedCameraShot(shot);
                }}
                onRemoveSavedShot={(id) => {
                  setSavedCameraShots((prev) => prev.filter((s) => s.id !== id));
                }}
                onSendCameraShotToAiStudio={(shot) => {
                  setSavedCameraShots((prev) => [shot, ...prev.filter((s) => s.id !== shot.id)].slice(0, 12));
                  setCapturedCameraShot(shot);
                  scrollToSection(5);
                }}
              />
            </Suspense>
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#F6F3EC] text-xs font-semibold tracking-[0.18em] text-[#6F6A5F]">
              INITIALIZING 3D ARCHITECTURAL INSPECTOR...
            </div>
          )}
        </div>
        <div className="h-full w-full flex-shrink-0">
          {mountedHeavy.walkthrough ? (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#141310] text-xs font-semibold tracking-[0.18em] text-[#E5DEC9]">
                  PREPARING WALKTHROUGH &amp; GAME ENGINE...
                </div>
              }
            >
              <WalkthroughSection
                manifest={manifest}
                zoneMaterials={zoneMaterials}
                isActive={activeIndex === 4 && settledIndex === 4}
                geminiKey={geminiKey}
                falKey={falKey}
                onSendCameraShotToAiStudio={(shot) => {
                  setSavedCameraShots((prev) => [shot, ...prev.filter((s) => s.id !== shot.id)].slice(0, 12));
                  setCapturedCameraShot(shot);
                  scrollToSection(5);
                }}
              />
            </Suspense>
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#141310] text-xs font-semibold tracking-[0.18em] text-[#E5DEC9]">
              PREPARING WALKTHROUGH &amp; GAME ENGINE...
            </div>
          )}
        </div>
        <div className="h-full w-full flex-shrink-0">
          {mountedHeavy.studio ? (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#F6F3EC] text-xs font-semibold tracking-[0.18em] text-[#6F6A5F]">
                  OPENING AI RENDER STUDIO...
                </div>
              }
            >
              <RenderStudioSection
                manifest={manifest}
                zoneMaterials={zoneMaterials}
                geminiKey={geminiKey}
                falKey={falKey}
                onUpdateKeys={handleUpdateKeys}
                capturedShot={capturedCameraShot}
                savedShots={savedCameraShots}
                onSelectSavedShot={(shot) => setCapturedCameraShot(shot)}
                onJumpToCameraMode={() => scrollToSection(3)}
              />
            </Suspense>
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#F6F3EC] text-xs font-semibold tracking-[0.18em] text-[#6F6A5F]">
              OPENING AI RENDER STUDIO...
            </div>
          )}
        </div>
        <div className="h-full w-full flex-shrink-0">
          {mountedHeavy.tour360 ? (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#0c1018] text-xs font-semibold tracking-[0.18em] text-[#E5DEC9]">
                  INITIALIZING 360° DEPTH-PARALLAX TOUR STUDIO…
                </div>
              }
            >
              <Tour360Section
                manifest={manifest}
                zoneMaterials={zoneMaterials}
                geminiKey={geminiKey}
                falKey={falKey}
                capturedShot={capturedCameraShot}
              />
            </Suspense>
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#0c1018] text-xs font-semibold tracking-[0.18em] text-[#E5DEC9]">
              INITIALIZING 360° DEPTH-PARALLAX TOUR STUDIO…
            </div>
          )}
        </div>
        <div className="h-full w-full flex-shrink-0">
          <EnquireSection manifest={manifest} />
        </div>
        </div>
      </main>
    </div>
  );
}

export default App;
