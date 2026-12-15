import React, { useEffect, useRef, useState } from 'react';
import { Compass, Download, Eye, Maximize2, Minus, Move, Plus, RotateCcw, RotateCw, Ruler } from 'lucide-react';
import type { ArchPlanShowcaseManifest } from '../types/showcase';
import { ResizablePanel } from './ResizablePanel';
import { furnitureLayoutStore, type FurnitureLayoutItem } from '../services/furnitureLayoutStore';

interface Props {
  manifest: ArchPlanShowcaseManifest;
  onJumpToWalkthrough: () => void;
  onJumpToEnquire: () => void;
}

export const FloorPlansSection: React.FC<Props> = ({ manifest, onJumpToWalkthrough, onJumpToEnquire }) => {
  const [level, setLevel] = useState<'ground' | 'first' | 'roof'>('ground');
  const [showFurniture, setShowFurniture] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [selectedRoomId, setSelectedRoomId] = useState<string>(manifest.rooms[0]?.id ?? 'master-suite');
  const [furniture, setFurniture] = useState<FurnitureLayoutItem[]>(() => furnitureLayoutStore.getItems());
  const [selectedFurnId, setSelectedFurnId] = useState<string | null>(null);
  const [draggingFurnId, setDraggingFurnId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => furnitureLayoutStore.subscribe(setFurniture), []);

  // Exact metric world <-> SVG transform for FloorPlansSection (viewBox 0 0 920 580)
  const SVG_OX = 460;
  const SVG_SCALE_X = 41.975; // 680px / 16.2m
  const SVG_OY = 268;
  const SVG_SCALE_Z = 27.1;
  const worldToSvgX = (x: number) => SVG_OX + x * SVG_SCALE_X;
  const worldToSvgY = (z: number) => SVG_OY + z * SVG_SCALE_Z;
  const clientToWorld = (clientX: number, clientY: number): { x: number; z: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const local = pt.matrixTransform(ctm.inverse());
    const wx = Math.max(-7.8, Math.min(7.8, Math.round(((local.x - SVG_OX) / SVG_SCALE_X) * 20) / 20));
    const wz = Math.max(-5.6, Math.min(6.8, Math.round(((local.y - SVG_OY) / SVG_SCALE_Z) * 20) / 20));
    return { x: wx, z: wz };
  };
  const selectedFurn = furniture.find((f) => f.id === selectedFurnId) ?? null;

  const activeRooms = manifest.rooms.filter((r) => (level === 'roof' ? true : r.level === level));
  const selectedRoom = manifest.rooms.find((r) => r.id === selectedRoomId) ?? activeRooms[0];

  const handlePrintSheet = () => {
    window.print();
  };

  return (
    <section className="drafting-grid relative flex h-full w-full flex-shrink-0 flex-col justify-between overflow-y-auto p-5 lg:overflow-hidden lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-[0.14em] text-[#1C1B18] sm:text-xl">
            02 / EXPLORE FLOOR PLANS &amp; SITE PLAN
          </h2>
          <p className="text-xs text-[#6F6A5F]">
            Synced 1:1 with Studio BIM Model — 16.2m × 16.0m Locked Footprint &nbsp;|&nbsp; Scale 1:100
          </p>
        </div>

        {/* Plan Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-[#DED7C8] bg-white p-0.5">
            <button
              onClick={() => setLevel('ground')}
              className={`rounded-sm px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
                level === 'ground' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
              }`}
            >
              GROUND FLOOR {level === 'ground' ? '[L1]' : ''}
            </button>
            <button
              onClick={() => setLevel('first')}
              className={`rounded-sm px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
                level === 'first' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
              }`}
            >
              FIRST FLOOR {level === 'first' ? '[L2]' : ''}
            </button>
            <button
              onClick={() => setLevel('roof')}
              className={`rounded-sm px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
                level === 'roof' ? 'bg-[#8C7758] text-white' : 'text-[#5A554B] hover:bg-[#F6F3EC]'
              }`}
            >
              ROOF &amp; SITE PLAN {level === 'roof' ? '[ORTHO]' : ''}
            </button>
          </div>

          {level !== 'roof' && (
            <button
              onClick={() => setShowFurniture((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
                showFurniture
                  ? 'border-[#8C7758] bg-[#8C7758]/10 text-[#1C1B18]'
                  : 'border-[#DED7C8] bg-white text-[#6F6A5F]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>FURNITURE</span>
            </button>
          )}

          <button
            onClick={() => setShowDimensions((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-[11px] font-medium tracking-wider transition ${
              showDimensions
                ? 'border-[#8C7758] bg-[#8C7758]/10 text-[#1C1B18]'
                : 'border-[#DED7C8] bg-white text-[#6F6A5F]'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span>DIMENSIONS</span>
          </button>

          <button
            onClick={handlePrintSheet}
            className="inline-flex items-center gap-1.5 rounded border border-[#DED7C8] bg-white px-3 py-1.5 text-[11px] font-medium tracking-wider text-[#1C1B18] transition hover:border-[#8C7758]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Main Content Split: Synced Architectural Plan Canvas + Horizontally Resizable Right Villa Specifications Card */}
      <div className="my-3 flex min-h-0 flex-1 flex-col gap-6 lg:flex-row">
        <div className="relative flex min-h-[380px] min-w-0 flex-1 items-center justify-center overflow-hidden rounded-lg border border-[#DED7C8] bg-[#FAF8F3]/85 p-4">
          {/* Interactive Furniture Controls & Zoom Toolbar */}
          {level !== 'roof' && showFurniture && (
            <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 rounded border border-[#DED7C8] bg-white/95 px-2.5 py-1 text-[10.5px] text-[#4B473E] shadow-xs">
              <Move className="h-3.5 w-3.5 text-[#8C7758]" />
              <span className="font-medium">
                {selectedFurn
                  ? `${selectedFurn.label} (${selectedFurn.x.toFixed(2)}m, ${selectedFurn.z.toFixed(2)}m)`
                  : 'Drag furniture or beds — updates 3D & Walkthrough live'}
              </span>
              {selectedFurn && (
                <button
                  onClick={() => furnitureLayoutStore.rotateItem(selectedFurn.id)}
                  className="inline-flex items-center gap-1 rounded border border-[#DED7C8] bg-[#FAF8F3] px-2 py-0.5 text-[10px] font-semibold text-[#1C1B18] hover:border-[#8C7758]"
                  title="Rotate 45° (or double-click item)"
                >
                  <RotateCw className="h-3 w-3" /> 45°
                </button>
              )}
              <button
                onClick={() => {
                  furnitureLayoutStore.resetAll();
                  setSelectedFurnId(null);
                }}
                className="inline-flex items-center gap-1 rounded border border-[#DED7C8] bg-white px-2 py-0.5 text-[10px] font-medium text-[#5A554B] hover:border-[#8C7758]"
                title="Reset all furniture & bed positions"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            </div>
          )}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded border border-[#DED7C8] bg-white/95 p-1 shadow-xs">
            <button onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))} className="rounded p-1 text-[#1C1B18] hover:bg-[#EDE8DC]" title="Zoom In">
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))} className="rounded p-1 text-[#1C1B18] hover:bg-[#EDE8DC]" title="Zoom Out">
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setZoom(1)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium tracking-wider text-[#1C1B18] hover:bg-[#EDE8DC]">
              <Maximize2 className="h-3 w-3" />
              <span>FIT</span>
            </button>
          </div>

          <div
            className="flex h-full w-full items-center justify-center transition-transform duration-300"
            style={{ transform: `scale(${zoom})` }}
          >
            {level === 'roof' ? (
              <div className="relative max-h-full w-full max-w-[840px] overflow-hidden rounded-lg border border-[#DED7C8] bg-[#ECE8DE] shadow-sm">
                <img
                  src={manifest.roofPlanImageUrl ?? '/assets/villa/ortho-top.jpg'}
                  alt="Top-Down Roof and Site Plan Orthographic View"
                  className="max-h-[460px] w-full object-contain bg-[#2A3321]"
                />
                {showDimensions && (
                  <div className="pointer-events-none absolute inset-0">
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded bg-black/75 px-3 py-1 font-mono-tech text-[10px] tracking-wider text-white backdrop-blur-xs">
                      16,200 mm WIDTH × 16,000 mm DEPTH • H-SHAPED PARAPET ROOF (+6.20m)
                    </div>
                    <div className="absolute top-[22%] left-[48%] -translate-x-1/2 rounded border border-[#C7AD84] bg-black/75 px-2 py-0.5 text-[10px] text-[#F5EAD6]">
                      NORTH SLATTED CEDAR PERGOLA
                    </div>
                    <div className="absolute top-[41%] left-[37%] rounded border border-[#C7AD84] bg-black/75 px-2 py-0.5 text-[10px] text-[#F5EAD6]">
                      LIMESTONE CHIMNEY (+7.35m)
                    </div>
                    <div className="absolute top-[42%] right-[24%] rounded border border-[#38BDF8] bg-black/75 px-2 py-0.5 text-[10px] text-[#E0F2FE]">
                      DUAL EAST SKYLIGHTS
                    </div>
                    <div className="absolute bottom-[19%] right-[26%] rounded border border-[#5D9AA8] bg-black/75 px-2 py-0.5 text-[10px] text-[#BAE6FD]">
                      STEPPED POOL (6.4m × 2.7m)
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <svg
                ref={svgRef}
                viewBox="0 0 920 580"
                className="max-h-full w-full max-w-[1040px] select-none"
                style={{ touchAction: 'none' }}
                onPointerMove={(e) => {
                  if (!draggingFurnId) return;
                  const pos = clientToWorld(e.clientX, e.clientY);
                  if (pos) furnitureLayoutStore.updateItem(draggingFurnId, pos);
                }}
                onPointerUp={() => setDraggingFurnId(null)}
                onPointerCancel={() => setDraggingFurnId(null)}
              >
                <defs>
                  <pattern id="plan-stone" width="10" height="6" patternUnits="userSpaceOnUse">
                    <rect width="10" height="6" fill="#C9BCAA" />
                    <path d="M0 3h10M5 0v3M2 3v3" stroke="#7A6D5B" strokeWidth="0.6" />
                  </pattern>
                  <pattern id="plan-cedar" width="6" height="6" patternUnits="userSpaceOnUse">
                    <rect width="6" height="6" fill="#A67449" />
                    <line x1="3" y1="0" x2="3" y2="6" stroke="#6F4726" strokeWidth="0.8" />
                  </pattern>
                </defs>

                {/* Locked Metric Dimension Chains (Synced with Desktop App 16.2m × 16.0m) */}
                {showDimensions && (
                  <g stroke="#6F6A5F" strokeWidth="1" fill="#4B473E" fontSize="10.5" fontFamily="JetBrains Mono, monospace">
                    <line x1="120" y1="36" x2="800" y2="36" />
                    <line x1="120" y1="29" x2="120" y2="43" />
                    <line x1="800" y1="29" x2="800" y2="43" />
                    <text x="460" y="28" textAnchor="middle" fontWeight="600">
                      16,200 mm (LOCKED BIM WIDTH) — NORTH STREET ARRIVAL ↑
                    </text>

                    <line x1="120" y1="58" x2="345" y2="58" />
                    <text x="232" y="53" textAnchor="middle">5,600 mm (WEST WING)</text>
                    <line x1="345" y1="58" x2="575" y2="58" />
                    <text x="460" y="53" textAnchor="middle">5,000 mm (ATRIUM)</text>
                    <line x1="575" y1="58" x2="800" y2="58" />
                    <text x="688" y="53" textAnchor="middle">5,600 mm (EAST WING)</text>

                    <line x1="82" y1="78" x2="82" y2="515" />
                    <line x1="75" y1="78" x2="89" y2="78" />
                    <line x1="75" y1="515" x2="89" y2="515" />
                    <text x="68" y="295" textAnchor="middle" transform="rotate(-90 68 295)">
                      16,000 mm (NORTH-SOUTH DEPTH)
                    </text>
                  </g>
                )}

                {level === 'ground' ? (
                  <g>
                    {/* North Driveway Apron & Arrival Entry Walkway */}
                    <rect x="120" y="74" width="225" height="36" fill="#E9E2D4" stroke="#C5B9A4" strokeWidth="1" />
                    <rect x="445" y="74" width="110" height="36" fill="#E9E2D4" stroke="#C5B9A4" strokeWidth="1" />

                    {/* South Travertine Courtyard Dining Terrace & Stepped Pool (1:1 synced with 3D — wide 2.4m poolside lounger deck!) */}
                    <rect x="120" y="330" width="680" height="186" fill="#EDE6D8" stroke="#BFB5A2" strokeWidth="1.5" />
                    {/* South Stepping Stones */}
                    {[0, 1, 2, 3].map((idx) => (
                      <rect key={idx} x="358" y={454 + idx * 16} width="72" height="11" fill="#DED5C3" stroke="#9D927E" strokeWidth="0.8" />
                    ))}
                    {/* Stepped 6.4m × 2.7m Turquoise Pool (South-East Terrace, Z: 5.95..8.65 -> y: 432..505 — 68px clear sun-lounger deck!) */}
                    <rect x="478" y="432" width="268" height="74" fill="#9FD3E0" stroke="#3B7E8F" strokeWidth="2" />
                    {[0, 1, 2, 3].map((s) => (
                      <line key={s} x1={491 + s * 13} y1="434" x2={491 + s * 13} y2="504" stroke="#E4F4F8" strokeWidth="1.5" />
                    ))}
                    <text x="618" y="472" textAnchor="middle" fontSize="11.5" fill="#1C4E5C" fontWeight="700">
                      STEPPED POOL (6.4m × 2.7m)
                    </text>

                    {/* Ground Floor H-Shaped Footprint — Synced 1:1 with Studio 3D Model (South wing edge z = +3.55 -> y = 364!) */}
                    {/* West Wing (North Double Cedar Garage + South West Living Pavilion) */}
                    <rect x="120" y="110" width="225" height="254" fill="#FDFCF9" stroke="url(#plan-stone)" strokeWidth="9" />
                    {/* North Slatted Cedar Double Garage Wall */}
                    <line x1="120" y1="110" x2="345" y2="110" stroke="url(#plan-cedar)" strokeWidth="9" />
                    <rect x="144" y="105" width="84" height="10" fill="#7D5029" />
                    <rect x="242" y="105" width="84" height="10" fill="#7D5029" />

                    {/* Central Double-Height Atrium / Dining & Entry Gallery (South glazing z = +1.80 -> y = 317) */}
                    <rect x="345" y="138" width="230" height="179" fill="#FBF9F4" stroke="#25272A" strokeWidth="4" />
                    {/* North Entry Stone Feature Pier (flush against West wing!) + Cedar Pivot Door & Flush Canopy */}
                    <rect x="345" y="131" width="106" height="14" fill="url(#plan-stone)" stroke="#2B2924" strokeWidth="1.2" />
                    <rect x="451" y="116" width="124" height="22" fill="#25272A" opacity="0.18" stroke="#25272A" strokeWidth="1" strokeDasharray="3 2" />
                    <rect x="478" y="134" width="52" height="8" fill="#9E6F45" />
                    <path d="M 478 138 A 48 48 0 0 1 526 184" fill="none" stroke="#8C7758" strokeWidth="1.2" strokeDasharray="3 2" />

                    {/* East Wing (Limestone Outer Walls + Guest Suite + Poolside Lounge — ends at y = 364 leaving full lounger deck!) */}
                    <rect x="575" y="110" width="225" height="254" fill="#FDFCF9" stroke="url(#plan-stone)" strokeWidth="9" />

                    {/* Full-Height Limestone Chimney Stack (synced with 3D West Atrium junction) */}
                    <rect x="320" y="286" width="40" height="44" fill="url(#plan-stone)" stroke="#1C1B18" strokeWidth="2" />
                    <text x="340" y="248" textAnchor="middle" fontSize="8" fill="#1C1B18" fontWeight="700">CHIM</text>

                    {/* West Portico Stone Column */}
                    <rect x="112" y="92" width="18" height="18" fill="url(#plan-stone)" stroke="#1C1B18" strokeWidth="1.4" />

                    {/* Floor-to-Ceiling Black Aluminum Curtain Walls & Sliders (Steel Blue CAD Lines) */}
                    <line x1="185" y1="364" x2="335" y2="364" stroke="#0EA5E9" strokeWidth="6" />
                    <line x1="350" y1="317" x2="570" y2="317" stroke="#0EA5E9" strokeWidth="6" />
                    <line x1="585" y1="364" x2="735" y2="364" stroke="#0EA5E9" strokeWidth="6" />
                    <line x1="615" y1="110" x2="735" y2="110" stroke="#0EA5E9" strokeWidth="5" />

                    {/* Floating Atrium Staircase */}
                    <g stroke="#8C7758" strokeWidth="1.2" fill="#EFE7D8">
                      <rect x="372" y="168" width="46" height="88" />
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((st) => (
                        <line key={st} x1="372" y1={178 + st * 10} x2="418" y2={178 + st * 10} />
                      ))}
                    </g>

                    {/* Interactive Draggable Ground Floor Furniture & Beds (Synced 1:1 with 3D View & Game Mode!) */}
                    {showFurniture && (
                      <g>
                        {/* Double Garage Car Bays (reference guides) */}
                        <rect x="150" y="132" width="72" height="106" rx="6" fill="none" stroke="#8E8678" strokeWidth="1.1" strokeDasharray="4 3" />
                        <rect x="246" y="132" width="72" height="106" rx="6" fill="none" stroke="#8E8678" strokeWidth="1.1" strokeDasharray="4 3" />
                        {furniture
                          .filter((f) => f.level === 1)
                          .map((item) => {
                            const cx = worldToSvgX(item.x);
                            const cy = worldToSvgY(item.z);
                            const pw = item.w * SVG_SCALE_X;
                            const ph = item.d * SVG_SCALE_Z;
                            const deg = (-item.rotY * 180) / Math.PI;
                            const isSel = item.id === selectedFurnId;
                            return (
                              <g
                                key={item.id}
                                transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${deg.toFixed(1)})`}
                                style={{ cursor: draggingFurnId === item.id ? 'grabbing' : 'grab' }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
                                  setSelectedFurnId(item.id);
                                  setDraggingFurnId(item.id);
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  furnitureLayoutStore.rotateItem(item.id);
                                }}
                              >
                                <rect
                                  x={-pw / 2}
                                  y={-ph / 2}
                                  width={pw}
                                  height={ph}
                                  rx={3}
                                  fill={item.kind === 'dining' ? '#D8C2A2' : item.kind === 'bed' ? '#ECE5D8' : item.kind === 'lounger' ? '#FAF8F3' : '#E6DFD1'}
                                  stroke={isSel ? '#8C7758' : '#6E675A'}
                                  strokeWidth={isSel ? 2.4 : 1.3}
                                />
                                {item.kind === 'bed' && (
                                  <>
                                    <rect x={-pw / 2 + 2} y={-ph / 2 + 2} width={pw - 4} height={8} rx={1} fill="#8C7758" opacity={0.65} />
                                    <rect x={-pw * 0.4} y={-ph / 2 + 12} width={pw * 0.35} height={11} rx={2} fill="#FFFFFF" stroke="#B6AC9A" strokeWidth={0.8} />
                                    <rect x={pw * 0.05} y={-ph / 2 + 12} width={pw * 0.35} height={11} rx={2} fill="#FFFFFF" stroke="#B6AC9A" strokeWidth={0.8} />
                                  </>
                                )}
                                <text x={0} y={4} textAnchor="middle" fontSize="8" fontWeight="700" fill="#1C1B18" style={{ pointerEvents: 'none' }}>
                                  {item.shortLabel}
                                </text>
                              </g>
                            );
                          })}
                      </g>
                    )}

                    {/* Room Labels */}
                    <g fontSize="10.5" fill="#1C1B18" fontWeight="700" textAnchor="middle" style={{ pointerEvents: 'none' }}>
                      <text x="232" y="190">DOUBLE CEDAR GARAGE</text>
                      <text x="232" y="294">WEST LIVING LOUNGE</text>
                      <text x="488" y="168" fontSize="9.5" fill="#6E5C42">PIVOT ENTRY FOYER</text>
                      <text x="478" y="244">DOUBLE-HEIGHT ATRIUM</text>
                      <text x="460" y="352" fontSize="9.5" fill="#6E5C42">ALFRESCO DINING COURTYARD</text>
                      <text x="688" y="168">KITCHEN &amp; SCULLERY</text>
                      <text x="688" y="294">EAST FAMILY PAVILION</text>
                    </g>
                  </g>
                ) : (
                  <g>
                    {/* Ghost Ground & Pool Reference Outline */}
                    <rect x="120" y="110" width="680" height="278" fill="none" stroke="#D8D0C0" strokeWidth="1.5" strokeDasharray="6 4" />
                    <rect x="465" y="428" width="275" height="74" fill="#DDF0F5" stroke="#9AC6D1" strokeWidth="1" strokeDasharray="4 4" />

                    {/* Rear North Slatted Cedar Pergola between Upper Wings */}
                    <g fill="#D8B894" stroke="#8C5D33" strokeWidth="1">
                      <rect x="355" y="96" width="210" height="42" fill="#EFE4D4" />
                      {Array.from({ length: 12 }).map((_, i) => (
                        <line key={i} x1={364 + i * 17.5} y1="96" x2={364 + i * 17.5} y2="138" stroke="#8C5D33" strokeWidth="2" />
                      ))}
                    </g>

                    {/* Twin Cantilevered Architectural Concrete Boxes (West Master & East Suites) */}
                    {/* West Cantilever Box (+0.85m overhang South & North!) */}
                    <rect x="135" y="96" width="220" height="316" fill="#FDFCF9" stroke="#2B2924" strokeWidth="8" />
                    <line x1="135" y1="135" x2="135" y2="372" stroke="url(#plan-cedar)" strokeWidth="8" />
                    {/* Recessed South & North Cedar Balconies + Frameless Glass Balustrades */}
                    <rect x="145" y="362" width="200" height="42" fill="#E8D8C3" stroke="#8C5D33" strokeWidth="1.4" />
                    <line x1="145" y1="404" x2="345" y2="404" stroke="#0EA5E9" strokeWidth="3.5" />
                    <rect x="145" y="102" width="200" height="36" fill="#E8D8C3" stroke="#8C5D33" strokeWidth="1.4" />
                    <line x1="145" y1="102" x2="345" y2="102" stroke="#0EA5E9" strokeWidth="3.5" />

                    {/* East Cantilever Box (+0.85m overhang South & North!) */}
                    <rect x="565" y="96" width="220" height="316" fill="#FDFCF9" stroke="#2B2924" strokeWidth="8" />
                    <line x1="785" y1="135" x2="785" y2="372" stroke="url(#plan-cedar)" strokeWidth="8" />
                    <rect x="575" y="362" width="200" height="42" fill="#E8D8C3" stroke="#8C5D33" strokeWidth="1.4" />
                    <line x1="575" y1="404" x2="775" y2="404" stroke="#0EA5E9" strokeWidth="3.5" />
                    <rect x="575" y="102" width="200" height="36" fill="#E8D8C3" stroke="#8C5D33" strokeWidth="1.4" />
                    <line x1="575" y1="102" x2="775" y2="102" stroke="#0EA5E9" strokeWidth="3.5" />

                    {/* Central Glazed Atrium Gallery Bridge + Open Stairwell Cutout + South Overlook Bridge + Glass Balustrades (1:1 3D Sync!) */}
                    {/* Solid Flush Level 2 Bridge Footprint: North Landing + East Mezzanine Gallery + South Overlook Bridge */}
                    <rect x="355" y="138" width="210" height="148" fill="#F9F6EE" stroke="#25272A" strokeWidth="3.5" />
                    {/* Open Floating Oak Stairwell Cutout (West side of Atrium, surrounded by frameless glass balustrades) */}
                    <g>
                      <rect x="372" y="164" width="54" height="84" fill="#EFEBE1" stroke="#0EA5E9" strokeWidth="2.4" />
                      {Array.from({ length: 10 }).map((_, i) => (
                        <line key={i} x1="374" y1={171 + i * 7.6} x2="424" y2={171 + i * 7.6} stroke="#8C6D46" strokeWidth="1.2" />
                      ))}
                      <text x="399" y="210" fontSize="7.5" fill="#6E4A24" fontWeight="700" textAnchor="middle">STAIR DN</text>
                    </g>
                    {/* Frameless Glass Overlook Balustrade along South Bridge Edge (y = 286) */}
                    <line x1="358" y1="286" x2="562" y2="286" stroke="#0EA5E9" strokeWidth="3.2" />
                    {/* Synced Interior Suite Doors opening 100% ONTO solid Level 2 Bridge (Master Suite, Bed 2 & Bed 3!) */}
                    <g fill="none" stroke="#8C5D33" strokeWidth="1.6">
                      {/* West Master Suite Door -> South Overlook Bridge */}
                      <rect x="351" y="254" width="8" height="24" fill="#FDFCF9" stroke="none" />
                      <line x1="355" y1="254" x2="334" y2="254" />
                      <path d="M 334 254 A 21 21 0 0 0 355 275" strokeDasharray="3 2" />
                      {/* East Bedroom 2 Door -> South Overlook Bridge */}
                      <rect x="561" y="254" width="8" height="24" fill="#FDFCF9" stroke="none" />
                      <line x1="565" y1="254" x2="586" y2="254" />
                      <path d="M 586 254 A 21 21 0 0 1 565 275" strokeDasharray="3 2" />
                      {/* East Bedroom 3 Door -> East Atrium Mezzanine Gallery */}
                      <rect x="561" y="168" width="8" height="24" fill="#FDFCF9" stroke="none" />
                      <line x1="565" y1="168" x2="586" y2="168" />
                      <path d="M 586 168 A 21 21 0 0 1 565 189" strokeDasharray="3 2" />
                    </g>
                    {/* Double-Height Courtyard Atrium Void below (with Pendant Chandelier Center Marker) */}
                    <rect x="358" y="288" width="204" height="46" fill="#EFEBE1" stroke="#BFB5A2" strokeDasharray="4 4" />
                    <line x1="358" y1="288" x2="562" y2="334" stroke="#D2C8B6" strokeWidth="0.9" strokeDasharray="4 4" />
                    <line x1="562" y1="288" x2="358" y2="334" stroke="#D2C8B6" strokeWidth="0.9" strokeDasharray="4 4" />
                    <circle cx="460" cy="311" r="9" fill="none" stroke="#B68B4C" strokeWidth="1.4" />
                    <line x1="358" y1="334" x2="562" y2="334" stroke="#0EA5E9" strokeWidth="5" />

                    {/* Chimney Passing Through Level 2 */}
                    <rect x="318" y="288" width="44" height="46" fill="url(#plan-stone)" stroke="#1C1B18" strokeWidth="2" />

                    {/* Interactive Draggable First Floor Beds & Chairs (Synced 1:1 with 3D View & Game Mode!) */}
                    {showFurniture && (
                      <g>
                        {furniture
                          .filter((f) => f.level === 2)
                          .map((item) => {
                            const cx = worldToSvgX(item.x);
                            const cy = worldToSvgY(item.z);
                            const pw = item.w * SVG_SCALE_X;
                            const ph = item.d * SVG_SCALE_Z;
                            const deg = (-item.rotY * 180) / Math.PI;
                            const isSel = item.id === selectedFurnId;
                            return (
                              <g
                                key={item.id}
                                transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${deg.toFixed(1)})`}
                                style={{ cursor: draggingFurnId === item.id ? 'grabbing' : 'grab' }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
                                  setSelectedFurnId(item.id);
                                  setDraggingFurnId(item.id);
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  furnitureLayoutStore.rotateItem(item.id);
                                }}
                              >
                                <rect
                                  x={-pw / 2}
                                  y={-ph / 2}
                                  width={pw}
                                  height={ph}
                                  rx={3}
                                  fill="#ECE5D8"
                                  stroke={isSel ? '#8C7758' : '#6E675A'}
                                  strokeWidth={isSel ? 2.4 : 1.3}
                                />
                                {item.kind === 'bed' && (
                                  <>
                                    <rect x={-pw / 2 + 2} y={-ph / 2 + 2} width={pw - 4} height={8} rx={1} fill="#8C7758" opacity={0.65} />
                                    <rect x={-pw * 0.4} y={-ph / 2 + 12} width={pw * 0.35} height={11} rx={2} fill="#FFFFFF" stroke="#B6AC9A" strokeWidth={0.8} />
                                    <rect x={pw * 0.05} y={-ph / 2 + 12} width={pw * 0.35} height={11} rx={2} fill="#FFFFFF" stroke="#B6AC9A" strokeWidth={0.8} />
                                  </>
                                )}
                                <text x={0} y={4} textAnchor="middle" fontSize="8" fontWeight="700" fill="#1C1B18" style={{ pointerEvents: 'none' }}>
                                  {item.shortLabel}
                                </text>
                              </g>
                            );
                          })}
                      </g>
                    )}

                    <g fontSize="10.5" fill="#1C1B18" fontWeight="700" textAnchor="middle" style={{ pointerEvents: 'none' }}>
                      <text x="460" y="120" fontSize="9" fill="#6E4A24">NORTH SLATTED CEDAR PERGOLA</text>
                      <text x="245" y="200" fontSize="9.5" fill="#6F6A5F">DRESSING &amp; MASTER EN-SUITE</text>
                      <text x="245" y="290">MASTER SUITE (CANTILEVER)</text>
                      <text x="245" y="388" fontSize="9" fill="#6E4A24">CEDAR BALCONY • GLASS RAIL</text>
                      <text x="494" y="206" fontSize="9.5">ATRIUM MEZZANINE</text>
                      <text x="460" y="272" fontSize="8.8" fill="#4A453B">SOUTH OVERLOOK BRIDGE (GLASS RAIL)</text>
                      <text x="460" y="315" fontSize="8.8" fill="#6F6A5F">DOUBLE-HEIGHT VOID</text>
                      <text x="675" y="196">BEDROOM 3 EN-SUITE</text>
                      <text x="675" y="296">BEDROOM 2 / SUITE</text>
                      <text x="675" y="388" fontSize="9" fill="#6E4A24">CEDAR BALCONY • GLASS RAIL</text>
                    </g>
                  </g>
                )}
              </svg>
            )}
          </div>

          {/* Bottom-left North Compass & Graphic Scale Bar */}
          <div className="pointer-events-none absolute bottom-3 left-4 flex items-end gap-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#BFB5A2] bg-white/90 text-[#6E5C42]">
              <Compass className="h-5 w-5" />
            </div>
            <div className="font-mono-tech text-[10px] text-[#5A554B]">
              <div>SCALE 1:100 @ A3 • SYNCED BIM LAYOUT</div>
              <div className="mt-0.5 text-[#6F6A5F]">
                {level === 'ground'
                  ? `GROUND FLOOR: ${manifest.property.groundAreaSqm} m²`
                  : level === 'first'
                    ? `FIRST FLOOR: ${manifest.property.firstAreaSqm} m²`
                    : 'ROOF PARAPET +6.20m • CHIMNEY +7.35m'}{' '}
                &nbsp;|&nbsp; TOTAL: {manifest.property.totalAreaSqm} m²
              </div>
            </div>
          </div>
        </div>

        {/* Right Card: VILLA SPECIFICATIONS (horizontally resizable & adaptive) */}
        <ResizablePanel
          storageKey="floorplans-specs"
          defaultWidth={340}
          minWidth={250}
          maxWidth={560}
          handleSide="left"
          className="relative flex flex-col justify-between overflow-y-auto rounded-lg border border-[#DED7C8] bg-white p-5 shadow-xs"
        >
          <div>
            <h3 className="text-xs font-semibold tracking-[0.18em] text-[#1C1B18]">VILLA SPECIFICATIONS</h3>
            <div className="mt-3 overflow-hidden rounded border border-[#DED7C8]">
              <img
                src={level === 'roof' ? (manifest.roofPlanImageUrl ?? '/assets/villa/ortho-top.jpg') : manifest.slides[0]?.imageUrl}
                alt={manifest.property.title}
                className="h-32 w-full object-cover"
              />
            </div>

            <div className="mt-3 border-b border-[#EDE8DC] pb-3 text-[11px] font-medium tracking-wider text-[#4B473E]">
              <div>{manifest.property.bedrooms} &nbsp;•&nbsp; {manifest.property.bathrooms}</div>
              <div className="mt-0.5 text-[#8C7758]">
                {manifest.property.totalAreaSqm} m² TOTAL &nbsp;•&nbsp; 16.2m × 16.0m BIM LOCKED
              </div>
            </div>

            <div className="mt-3 space-y-1">
              {manifest.rooms.slice(0, 6).map((room) => {
                const isSelected = room.id === selectedRoom?.id;
                return (
                  <button
                    key={room.id}
                    onClick={() => {
                      setSelectedRoomId(room.id);
                      setLevel(room.level);
                    }}
                    className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs transition ${
                      isSelected ? 'bg-[#F6F3EC] font-medium text-[#1C1B18]' : 'text-[#5A554B] hover:bg-[#FAF8F3]'
                    }`}
                  >
                    <span>{room.name}</span>
                    <span className="font-mono-tech text-[#8C7758]">{room.areaSqm} m²</span>
                  </button>
                );
              })}
            </div>

            {selectedRoom && (
              <div className="mt-3 rounded border border-[#EDE8DC] bg-[#FAF8F3] p-2.5 text-[11px] text-[#5A554B]">
                <div className="font-semibold text-[#1C1B18]">{selectedRoom.name}</div>
                <div className="font-mono-tech text-[10px] text-[#8C7758]">{selectedRoom.dimensionsMm}</div>
                <p className="mt-1 leading-relaxed">{selectedRoom.summary}</p>
              </div>
            )}
          </div>

          <div className="mt-4 space-y-2 border-t border-[#EDE8DC] pt-3">
            <button
              onClick={onJumpToWalkthrough}
              className="w-full rounded border border-[#DED7C8] bg-[#FAF8F3] py-2 text-[11px] font-semibold tracking-[0.14em] text-[#1C1B18] transition hover:border-[#8C7758]"
            >
              VIEW 3D WALKTHROUGH
            </button>
            <button
              onClick={onJumpToEnquire}
              className="w-full rounded bg-[#8C7758] py-2.5 text-[11px] font-semibold tracking-[0.14em] text-white transition hover:bg-[#6E5C42]"
            >
              ENQUIRE ABOUT THIS VILLA
            </button>
          </div>
        </ResizablePanel>
      </div>
    </section>
  );
};
