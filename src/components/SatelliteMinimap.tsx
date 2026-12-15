import React, { useEffect, useRef } from 'react';

interface SatelliteMinimapProps {
  playerX: number;
  playerZ: number;
  yawDeg: number;
  floor: 1 | 2;
  zone: string;
  showPlots?: boolean;
  size?: number;
}

const WORLD_SPAN = 110; // maps world [-55..+55] onto the high-res satellite radar

const ADJACENT_PLOTS: Array<{ x0: number; x1: number; z0: number; z1: number; label: string }> = [
  { x0: 12.6, x1: 35.6, z0: -10.2, z1: 11.4, label: 'E1' },
  { x0: 37.8, x1: 60.8, z0: -10.2, z1: 11.4, label: 'E2' },
  { x0: -35.6, x1: -12.6, z0: -10.2, z1: 11.4, label: 'W1' },
  { x0: -10.5, x1: 10.5, z0: 13.6, z1: 35.4, label: 'S1' },
  { x0: 12.6, x1: 35.6, z0: 13.6, z1: 35.4, label: 'S2' },
  { x0: -11.4, x1: 11.6, z0: -41.4, z1: -20.3, label: 'N1' },
  { x0: 13.8, x1: 36.8, z0: -41.4, z1: -20.3, label: 'N2' },
  { x0: -45.6, x1: -22.6, z0: -41.4, z1: -20.3, label: 'NW' },
];

/**
 * Generates an ultra-crisp procedural "fake real satellite" aerial ortho texture once offscreen
 * (terrain hill-shading, textured Highveld scrub, asphalt T-junction with rounded corners & lane dashes,
 * earthy soil adjacent plots, villa roof + solar panels + skylights + turquoise pool + scattered tree canopies).
 */
let cachedSatCanvas: HTMLCanvasElement | null = null;
function getSatelliteBackdrop(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedSatCanvas) return cachedSatCanvas;
  const S = 320;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;

  const toPx = (wx: number) => ((wx + WORLD_SPAN * 0.5) / WORLD_SPAN) * S;
  const toPy = (wz: number) => ((wz + WORLD_SPAN * 0.5) / WORLD_SPAN) * S;
  const sc = S / WORLD_SPAN;

  // 1. Satellite Highveld Terrain & Sunlit Rolling Hill Relief Shading
  const img = ctx.createImageData(S, S);
  let seed = 90211;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let py = 0; py < S; py++) {
    const wz = (py / S - 0.5) * WORLD_SPAN;
    for (let px = 0; px < S; px++) {
      const wx = (px / S - 0.5) * WORLD_SPAN;
      const hillSlope = Math.cos(wx * 0.055) * Math.cos(wz * 0.05) * 0.14 + Math.sin(wx * 0.095 + wz * 0.075) * 0.08;
      const n = (rnd() - 0.5) * 14;
      const patch = Math.sin(wx * 0.19) * Math.cos(wz * 0.17) * 0.5 + 0.5;
      // Check if inside an adjacent plot -> warmer earthy soil color!
      let inAdj = false;
      for (const p of ADJACENT_PLOTS) {
        if (wx >= p.x0 && wx <= p.x1 && wz >= p.z0 && wz <= p.z1) {
          inAdj = true;
          break;
        }
      }
      let r: number, g: number, b: number;
      if (inAdj) {
        r = 128 + patch * 18 + hillSlope * 24 + n;
        g = 109 + patch * 14 + hillSlope * 22 + n;
        b = 80 + patch * 10 + hillSlope * 16 + n;
      } else {
        r = 88 + patch * 22 + hillSlope * 32 + n;
        g = 103 + patch * 18 + hillSlope * 34 + n;
        b = 64 + patch * 10 + hillSlope * 20 + n;
      }
      const idx = (py * S + px) * 4;
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, b));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // 2. Asphalt T-Junction Roads, Rounded Corner Fillets & Sidewalks
  const roadZ0 = -18.2, roadZ1 = -12.0;
  const westX0 = -20.4, westX1 = -14.2;
  // Sidewalk ribbons
  ctx.fillStyle = '#c8c3b8';
  ctx.fillRect(0, toPy(roadZ1), S, 1.72 * sc);
  ctx.fillRect(0, toPy(roadZ0 - 1.72), S, 1.72 * sc);
  ctx.fillRect(toPx(westX0 - 1.72), 0, (westX1 - westX0 + 3.44) * sc, toPy(roadZ0));
  // Asphalt main street + West estate avenue
  ctx.fillStyle = '#363b42';
  ctx.fillRect(0, toPy(roadZ0), S, (roadZ1 - roadZ0) * sc);
  ctx.fillRect(toPx(westX0), 0, (westX1 - westX0) * sc, toPy(roadZ0));
  // Rounded asphalt corner fillets
  ctx.beginPath();
  ctx.arc(toPx(westX0 - 2.4), toPy(roadZ0 - 2.4), 2.4 * sc, 0, Math.PI * 0.5);
  ctx.lineTo(toPx(westX0), toPy(roadZ0));
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(toPx(westX1 + 2.4), toPy(roadZ0 - 2.4), 2.4 * sc, Math.PI * 0.5, Math.PI);
  ctx.lineTo(toPx(westX1), toPy(roadZ0));
  ctx.closePath();
  ctx.fill();

  // Crisp white road dashes all the way across!
  ctx.strokeStyle = 'rgba(240,244,248,0.8)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([4.5, 4.5]);
  ctx.beginPath();
  ctx.moveTo(0, toPy(-15.1));
  ctx.lineTo(toPx(-21.2), toPy(-15.1));
  ctx.moveTo(toPx(-13.4), toPy(-15.1));
  ctx.lineTo(S, toPy(-15.1));
  ctx.moveTo(toPx(-17.3), 0);
  ctx.lineTo(toPx(-17.3), toPy(-20.5));
  ctx.stroke();
  ctx.setLineDash([]);

  // 3. Main Villa Property: Manicured Green Estate Lawn, Perimeter Wall, Driveway, Pool & Architectural Roof
  ctx.fillStyle = '#537e3c';
  ctx.fillRect(toPx(-10.5), toPy(-10.4), 21.0 * sc, 21.2 * sc);
  // Subtle lawn mowing stripes
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = -10; x < 10; x += 2.2) {
    ctx.fillRect(toPx(x), toPy(-10.2), 1.0 * sc, 20.8 * sc);
  }
  // Travertine driveway & pool terrace
  ctx.fillStyle = '#d8d0c0';
  ctx.fillRect(toPx(-8.24), toPy(-10.65), 6.04 * sc, 4.7 * sc);
  ctx.fillRect(toPx(-8.0), toPy(3.6), 16.0 * sc, 5.6 * sc);
  // Stepped turquoise pool
  ctx.fillStyle = '#38a7c2';
  ctx.fillRect(toPx(0.5), toPy(5.95), 6.4 * sc, 2.7 * sc);
  ctx.strokeStyle = '#ece6d9';
  ctx.lineWidth = 1;
  ctx.strokeRect(toPx(0.5), toPy(5.95), 6.4 * sc, 2.7 * sc);

  // Main Villa Architectural Roof Silhouette (with drop shadow, solar panel arrays & skylights!)
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fillRect(toPx(-7.8) + 3, toPy(-5.8) + 3, 15.6 * sc, 9.6 * sc);
  ctx.fillStyle = '#dcd6ca';
  ctx.fillRect(toPx(-7.8), toPy(-5.8), 5.4 * sc, 9.6 * sc); // West wing
  ctx.fillRect(toPx(2.4), toPy(-5.8), 5.4 * sc, 9.6 * sc);  // East wing
  ctx.fillStyle = '#c8c2b6';
  ctx.fillRect(toPx(-2.4), toPy(-4.9), 4.8 * sc, 6.7 * sc); // Central atrium roof
  // Roof PV Solar Panels (dark blue-black glossy rectangles)
  ctx.fillStyle = '#182438';
  ctx.fillRect(toPx(-6.8), toPy(-3.6), 3.4 * sc, 2.4 * sc);
  ctx.fillRect(toPx(3.4), toPy(-3.6), 3.4 * sc, 2.4 * sc);
  ctx.fillRect(toPx(-1.7), toPy(-3.8), 3.4 * sc, 1.8 * sc);
  // Perimeter villa boundary wall
  ctx.strokeStyle = '#efeae0';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(toPx(-10.5), toPy(-10.4), 21.0 * sc, 21.2 * sc);

  // 4. Satellite Tree Canopy Crowns (strictly outside roads & adjacent demarcated plots!)
  let tSeed = 31415;
  const tRnd = () => {
    tSeed = (tSeed * 16807) % 2147483647;
    return tSeed / 2147483647;
  };
  for (let i = 0; i < 165; i++) {
    const ang = i * 2.3999632 + (tRnd() - 0.5) * 0.5;
    const dist = 13.5 + Math.pow(tRnd(), 0.72) * 44;
    const wx = Math.cos(ang) * dist;
    const wz = Math.sin(ang) * dist;
    if (Math.abs(wx) > 54 || Math.abs(wz) > 54) continue;
    if (Math.abs(wx) < 12.2 && wz > -11.5 && wz < 12.2) continue;
    if (wz <= -10.0 && wz >= -20.5) continue;
    if (wx <= -12.0 && wx >= -23.0 && wz < -10.0) continue;
    let inPlot = false;
    for (const p of ADJACENT_PLOTS) {
      if (wx >= p.x0 - 0.8 && wx <= p.x1 + 0.8 && wz >= p.z0 - 0.8 && wz <= p.z1 + 0.8) {
        inPlot = true;
        break;
      }
    }
    if (inPlot) continue;
    const rad = (1.6 + tRnd() * 1.9) * sc;
    const cx = toPx(wx), cy = toPy(wz);
    ctx.fillStyle = 'rgba(12, 20, 10, 0.34)';
    ctx.beginPath();
    ctx.arc(cx + 1.8, cy + 1.8, rad, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(cx - rad * 0.3, cy - rad * 0.3, rad * 0.1, cx, cy, rad);
    g.addColorStop(0, tRnd() > 0.45 ? '#6d8a4b' : '#7b8c58');
    g.addColorStop(1, '#3d5129');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  cachedSatCanvas = cv;
  return cv;
}

export const SatelliteMinimap: React.FC<SatelliteMinimapProps> = ({
  playerX,
  playerZ,
  yawDeg,
  floor,
  zone,
  showPlots = true,
  size = 158,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const S = cv.width;
    const toPx = (wx: number) => ((wx + WORLD_SPAN * 0.5) / WORLD_SPAN) * S;
    const toPy = (wz: number) => ((wz + WORLD_SPAN * 0.5) / WORLD_SPAN) * S;

    ctx.clearRect(0, 0, S, S);
    const sat = getSatelliteBackdrop();
    if (sat) {
      ctx.drawImage(sat, 0, 0, S, S);
    }

    // Subtle satellite coordinate graticule
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 0.7;
    for (let g = 1; g < 4; g++) {
      const p = (S / 4) * g;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, S);
      ctx.moveTo(0, p);
      ctx.lineTo(S, p);
      ctx.stroke();
    }

    // Adjacent Demarcated Estate Plot Boundaries (golden dotted lines)
    if (showPlots) {
      ctx.save();
      ctx.strokeStyle = 'rgba(244, 223, 166, 0.78)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.font = 'bold 8px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(244, 223, 166, 0.72)';
      ctx.textAlign = 'center';
      for (const p of ADJACENT_PLOTS) {
        const x0 = toPx(p.x0), y0 = toPy(p.z0);
        const w = toPx(p.x1) - x0, h = toPy(p.z1) - y0;
        ctx.strokeRect(x0, y0, w, h);
        ctx.fillText(p.label, x0 + w * 0.5, y0 + h * 0.5 + 3);
      }
      ctx.restore();
    }

    // Live Player Position, Glowing FOV Cone & Directional Arrow
    const px = Math.max(8, Math.min(S - 8, toPx(playerX)));
    const py = Math.max(8, Math.min(S - 8, toPy(playerZ)));
    const rad = ((yawDeg - 90) * Math.PI) / 180;

    // FOV Cone
    const coneLen = 28;
    const fovGrad = ctx.createRadialGradient(px, py, 2, px, py, coneLen);
    fovGrad.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
    fovGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
    ctx.fillStyle = fovGrad;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, coneLen, rad - 0.46, rad + 0.46);
    ctx.closePath();
    ctx.fill();

    // Pulsing outer radar ring
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, 7.5, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp white-bordered directional player chevron
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rad + Math.PI / 2);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.6, 5.2);
    ctx.lineTo(0, 2.6);
    ctx.lineTo(-4.6, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [playerX, playerZ, yawDeg, showPlots]);

  return (
    <div
      style={{
        width: size + 16,
        borderRadius: 12,
        border: '1px solid rgba(255,255,255,0.18)',
        background: 'rgba(10, 14, 22, 0.86)',
        padding: 8,
        backdropFilter: 'blur(10px)',
        boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5, fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', color: '#cbd5e1' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 6px #38bdf8' }} />
          SAT NAV · L{floor}
        </span>
        <span style={{ color: '#f4dfa6', fontFamily: 'ui-monospace, monospace' }}>N ↑</span>
      </div>
      <div style={{ position: 'relative', width: size, height: size, borderRadius: 8, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.16)' }}>
        <canvas ref={canvasRef} width={320} height={320} style={{ width: size, height: size, display: 'block' }} />
        <div
          style={{
            position: 'absolute',
            bottom: 4,
            left: 5,
            right: 5,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            pointerEvents: 'none',
            fontSize: 8,
            fontFamily: 'ui-monospace, monospace',
            color: 'rgba(255,255,255,0.88)',
            textShadow: '0 1px 2px rgba(0,0,0,0.9)',
          }}
        >
          <span>{playerX.toFixed(0)}m, {playerZ.toFixed(0)}m</span>
          <span style={{ borderBottom: '1.5px solid rgba(255,255,255,0.85)', paddingBottom: 1, minWidth: 24, textAlign: 'right' }}>20m</span>
        </div>
      </div>
      <div
        style={{
          marginTop: 5,
          fontSize: 9.5,
          fontWeight: 600,
          color: '#f1f5f9',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          textAlign: 'center',
        }}
      >
        {zone}
      </div>
    </div>
  );
};
