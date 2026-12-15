import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { TourHotspot } from '../services/panorama360Service';

interface Props {
  panoUrl: string;
  comparePanoUrl?: string;
  compareBlend?: number; // 0 = panoUrl, 1 = comparePanoUrl
  depthMapUrl: string;
  parallaxStrength: number; // 0 .. 1
  autoSpin: boolean;
  hotspots: TourHotspot[];
  fovOverride?: number;
  gyroEnabled?: boolean;
  onUserInteract?: () => void;
  onSelectHotspot?: (targetNodeId: string) => void;
  onYawChange?: (yawRad: number) => void;
  theme?: 'light' | 'dark';
}

interface ProjectedHotspot {
  targetNodeId: string;
  label: string;
  distanceM: number;
  x: number;
  y: number;
  visible: boolean;
}

export const Panorama360Viewer: React.FC<Props> = ({
  panoUrl,
  comparePanoUrl,
  compareBlend = 0,
  depthMapUrl,
  parallaxStrength,
  autoSpin,
  hotspots,
  fovOverride,
  gyroEnabled = false,
  onUserInteract,
  onSelectHotspot,
  onYawChange,
  theme = 'dark',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [screenHotspots, setScreenHotspots] = useState<ProjectedHotspot[]>([]);
  const [warpOverlay, setWarpOverlay] = useState(0);

  const propsRef = useRef({
    parallaxStrength,
    autoSpin,
    compareBlend,
    hotspots,
    gyroEnabled,
    onUserInteract,
    onSelectHotspot,
    onYawChange,
  });
  propsRef.current = {
    parallaxStrength,
    autoSpin,
    compareBlend,
    hotspots,
    gyroEnabled,
    onUserInteract,
    onSelectHotspot,
    onYawChange,
  };
  const externalFovRef = useRef<number | null>(typeof fovOverride === 'number' ? fovOverride : null);
  useEffect(() => {
    if (typeof fovOverride === 'number') {
      externalFovRef.current = fovOverride;
    }
  }, [fovOverride]);

  const matRef = useRef<THREE.ShaderMaterial | null>(null);
  const texLoaderRef = useRef<THREE.TextureLoader | null>(null);
  const maxAnisoRef = useRef<number>(4);
  const activeTexRef = useRef<THREE.Texture | null>(null);
  const compareTexRef = useRef<THREE.Texture | null>(null);
  const depthTexRef = useRef<THREE.Texture | null>(null);
  const warpStateRef = useRef<{ active: boolean; t: number; dirX: number; dirZ: number; targetId: string | null }>({
    active: false,
    t: 0,
    dirX: 0,
    dirZ: -1,
    targetId: null,
  });
  const camOffsetRef = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1018');

    const camera = new THREE.PerspectiveCamera(
      72,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      200,
    );
    camera.position.set(0, 0, 0);

    const isTouchDevice =
      typeof window !== 'undefined' && (window.innerWidth < 900 || (navigator.maxTouchPoints ?? 0) > 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isTouchDevice,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.5 : 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    maxAnisoRef.current = maxAniso;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    texLoaderRef.current = loader;

    // 96x48 high-density inverted sphere displaced radially by the 360° depth map for true 6-DoF parallax!
    const sphereGeo = new THREE.SphereGeometry(20, 96, 48);
    // Flip inside out cleanly without inverting UVs
    sphereGeo.scale(-1, 1, 1);

    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    dummyTex.needsUpdate = true;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        tColorA: { value: dummyTex },
        tColorB: { value: dummyTex },
        tDepth: { value: dummyTex },
        uBlend: { value: 0.0 },
        uParallax: { value: parallaxStrength },
      },
      vertexShader: `
        uniform sampler2D tDepth;
        uniform float uParallax;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          float d = texture2D(tDepth, uv).r; // bright = close, dark = far
          // Displace sphere vertices radially from 22m (far sky/horizon) inward to ~5.2m (near foreground)
          float r = mix(22.0, 5.2, clamp(d * uParallax, 0.0, 0.92));
          vec3 dir = normalize(position);
          vec3 displaced = dir * r;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tColorA;
        uniform sampler2D tColorB;
        uniform float uBlend;
        varying vec2 vUv;
        void main() {
          vec4 cA = texture2D(tColorA, vUv);
          vec4 cB = texture2D(tColorB, vUv);
          vec3 col = mix(cA.rgb, cB.rgb, clamp(uBlend, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
      side: THREE.FrontSide,
    });
    matRef.current = mat;

    const sphereMesh = new THREE.Mesh(sphereGeo, mat);
    // Rotate inverted sphere by -PI/2 so equirectangular center (u=0.5, North -Z) sits straight ahead at yaw=0 matching all hotspots & radar!
    sphereMesh.rotation.y = -Math.PI / 2;
    scene.add(sphereMesh);

    let yaw = 0; // 0 = looking North (-Z), +PI/2 = East (+X)
    let pitch = 0.02;
    let targetYaw = 0;
    let targetPitch = 0.02;
    let fov = externalFovRef.current ?? 72;
    let targetFov = fov;
    let velYaw = 0;
    let velPitch = 0;
    let mouseLeanX = 0;
    let mouseLeanY = 0;
    let gyroBaseA: number | null = null;
    let gyroBaseB: number | null = null;
    const activePointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist: number | null = null;
    const keys = new Set<string>();

    const getPinchDist = (): number | null => {
      if (activePointers.size < 2) return null;
      const pts = Array.from(activePointers.values());
      return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      velYaw = 0;
      velPitch = 0;
      lastPinchDist = getPinchDist();
      propsRef.current.onUserInteract?.();
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      renderer.domElement.style.cursor = 'grabbing';
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      lastPinchDist = getPinchDist();
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (activePointers.size === 0) {
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && activePointers.size === 0) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          mouseLeanX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
          mouseLeanY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        }
        return;
      }
      const prevPt = activePointers.get(e.pointerId);
      if (!prevPt) return;
      const dx = e.clientX - prevPt.x;
      const dy = e.clientY - prevPt.y;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size >= 2) {
        const d = getPinchDist();
        if (d !== null && lastPinchDist !== null) {
          targetFov = Math.max(36, Math.min(104, targetFov + (lastPinchDist - d) * 0.14));
          externalFovRef.current = null;
        }
        lastPinchDist = d;
        return;
      }

      const sens = e.pointerType === 'touch' ? 0.0054 : 0.0046;
      const dyaw = -dx * sens;
      const dpitch = dy * (sens * 0.82);
      targetYaw += dyaw;
      targetPitch = Math.max(-1.28, Math.min(1.28, targetPitch + dpitch));
      velYaw = dyaw * 0.82;
      velPitch = dpitch * 0.82;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetFov = Math.max(36, Math.min(104, targetFov + e.deltaY * 0.04));
      externalFovRef.current = null;
    };

    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (!propsRef.current.gyroEnabled || e.alpha == null || e.beta == null) {
        gyroBaseA = null;
        gyroBaseB = null;
        return;
      }
      if (gyroBaseA === null) gyroBaseA = e.alpha;
      if (gyroBaseB === null) gyroBaseB = e.beta;
      let da = e.alpha - gyroBaseA;
      while (da > 180) da -= 360;
      while (da < -180) da += 360;
      targetYaw = -(da * Math.PI) / 180;
      targetPitch = Math.max(-1.22, Math.min(1.22, ((e.beta - gyroBaseB) * Math.PI) / 180));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keys.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('deviceorientation', onDeviceOrientation);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let lastW = Math.max(1, container.clientWidth);
    let lastH = Math.max(1, container.clientHeight);
    const resizeObs = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 2) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      // Immediately repaint after setSize so mobile address-bar resizes never flash black!
      renderer.render(scene, camera);
    });
    resizeObs.observe(container);

    const lookVec = new THREE.Vector3();
    const tmpProj = new THREE.Vector3();
    let rafId = 0;
    let prev = performance.now();
    let frameCount = 0;
    let hadHotspots = false;

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;

      const cur = propsRef.current;
      const isDragging = activePointers.size > 0;
      if (externalFovRef.current !== null) {
        targetFov = externalFovRef.current;
        externalFovRef.current = null;
      }

      if (!isDragging && !cur.gyroEnabled && !warpStateRef.current.active) {
        if (Math.abs(velYaw) > 0.0001 || Math.abs(velPitch) > 0.0001) {
          targetYaw += velYaw;
          targetPitch = Math.max(-1.28, Math.min(1.28, targetPitch + velPitch));
          const decay = Math.pow(0.06, dt);
          velYaw *= decay;
          velPitch *= decay;
        } else if (cur.autoSpin) {
          targetYaw += dt * 0.14;
        }
      }

      yaw += (targetYaw - yaw) * Math.min(1, dt * 11.0);
      pitch += (targetPitch - pitch) * Math.min(1, dt * 11.0);
      fov += (targetFov - fov) * Math.min(1, dt * 9.0);

      if (Math.abs(camera.fov - fov) > 0.02) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      // 6-DoF Parallax translation (WASD/Arrows + subtle cursor lean inside depth-displaced bubble!)
      const fwd = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const right = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      const maxOffset = 1.65 * Math.max(0.15, cur.parallaxStrength);

      if (warpStateRef.current.active) {
        warpStateRef.current.t += dt * 2.15;
        const p = Math.min(1, warpStateRef.current.t);
        const eased = p * p * (3 - 2 * p);
        camOffsetRef.current.set(
          warpStateRef.current.dirX * eased * 3.8,
          0,
          warpStateRef.current.dirZ * eased * 3.8,
        );
        camera.fov = Math.max(46, fov - eased * 18);
        camera.updateProjectionMatrix();
        setWarpOverlay(eased);
        if (p >= 1) {
          const targetId = warpStateRef.current.targetId;
          warpStateRef.current.active = false;
          warpStateRef.current.t = 0;
          camOffsetRef.current.set(0, 0, 0);
          camera.fov = fov;
          camera.updateProjectionMatrix();
          if (targetId) cur.onSelectHotspot?.(targetId);
          window.setTimeout(() => setWarpOverlay(0), 120);
        }
      } else {
        if (fwd !== 0 || right !== 0) {
          const fx = Math.sin(yaw);
          const fz = -Math.cos(yaw);
          const rx = Math.cos(yaw);
          const rz = Math.sin(yaw);
          camOffsetRef.current.x += (fx * fwd + rx * right) * dt * 2.2;
          camOffsetRef.current.z += (fz * fwd + rz * right) * dt * 2.2;
          const dist = Math.hypot(camOffsetRef.current.x, camOffsetRef.current.z);
          if (dist > maxOffset) {
            camOffsetRef.current.x *= maxOffset / dist;
            camOffsetRef.current.z *= maxOffset / dist;
          }
        } else {
          // Gentle elastic settle toward subtle mouse parallax lean
          const leanScale = 0.28 * cur.parallaxStrength;
          const desiredX = Math.cos(yaw) * mouseLeanX * leanScale;
          const desiredZ = Math.sin(yaw) * mouseLeanX * leanScale;
          const desiredY = -mouseLeanY * 0.14 * cur.parallaxStrength;
          camOffsetRef.current.x += (desiredX - camOffsetRef.current.x) * Math.min(1, dt * 3.2);
          camOffsetRef.current.y += (desiredY - camOffsetRef.current.y) * Math.min(1, dt * 3.2);
          camOffsetRef.current.z += (desiredZ - camOffsetRef.current.z) * Math.min(1, dt * 3.2);
        }
      }

      camera.position.copy(camOffsetRef.current);
      lookVec.set(
        camera.position.x + Math.sin(yaw) * Math.cos(pitch) * 10,
        camera.position.y + Math.sin(pitch) * 10,
        camera.position.z - Math.cos(yaw) * Math.cos(pitch) * 10,
      );
      camera.lookAt(lookVec);

      mat.uniforms.uParallax.value = cur.parallaxStrength;
      mat.uniforms.uBlend.value = cur.compareBlend;

      renderer.render(scene, camera);

      // Update projected floor hotspot badges + radar compass yaw every 3 frames (~20 Hz)
      frameCount++;
      if (frameCount % 3 === 0) {
        cur.onYawChange?.(yaw);
        if (cur.hotspots.length > 0) {
          hadHotspots = true;
          const w = container.clientWidth;
          const h = container.clientHeight;
          const projected: ProjectedHotspot[] = [];
          for (const hs of cur.hotspots) {
            const r = Math.min(7.5, Math.max(3.6, hs.distanceM * 0.62));
            tmpProj.set(Math.sin(hs.yawRad) * r, -1.55, -Math.cos(hs.yawRad) * r);
            tmpProj.project(camera);
            const inFront = tmpProj.z > -1 && tmpProj.z < 1;
            const sx = (tmpProj.x * 0.5 + 0.5) * w;
            const sy = (-tmpProj.y * 0.5 + 0.5) * h;
            projected.push({
              targetNodeId: hs.targetNodeId,
              label: hs.label,
              distanceM: hs.distanceM,
              x: sx,
              y: sy,
              visible: inFront && sx > 28 && sx < w - 28 && sy > 28 && sy < h - 28,
            });
          }
          setScreenHotspots(projected);
        } else if (hadHotspots) {
          hadHotspots = false;
          setScreenHotspots([]);
        }
      }
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('deviceorientation', onDeviceOrientation);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      sphereGeo.dispose();
      mat.dispose();
      dummyTex.dispose();
      activeTexRef.current?.dispose();
      compareTexRef.current?.dispose();
      depthTexRef.current?.dispose();
      renderer.dispose();
    };
  }, []);

  // Load main 360° panorama texture smoothly
  useEffect(() => {
    const loader = texLoaderRef.current;
    const mat = matRef.current;
    if (!loader || !mat || !panoUrl) return;
    let cancelled = false;
    loader.load(panoUrl, (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = maxAnisoRef.current;
      const old = activeTexRef.current;
      activeTexRef.current = tex;
      mat.uniforms.tColorA.value = tex;
      if (!comparePanoUrl) {
        mat.uniforms.tColorB.value = tex;
      }
      old?.dispose();
    });
    return () => {
      cancelled = true;
    };
  }, [panoUrl, comparePanoUrl]);

  // Load optional compare panorama (e.g. AI Photoreal 360° vs 3D 360°)
  useEffect(() => {
    const loader = texLoaderRef.current;
    const mat = matRef.current;
    if (!loader || !mat) return;
    if (!comparePanoUrl) {
      if (activeTexRef.current) mat.uniforms.tColorB.value = activeTexRef.current;
      return;
    }
    let cancelled = false;
    loader.load(comparePanoUrl, (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = maxAnisoRef.current;
      const old = compareTexRef.current;
      compareTexRef.current = tex;
      mat.uniforms.tColorB.value = tex;
      old?.dispose();
    });
    return () => {
      cancelled = true;
    };
  }, [comparePanoUrl]);

  // Load 360° depth map for 6-DoF parallax
  useEffect(() => {
    const loader = texLoaderRef.current;
    const mat = matRef.current;
    if (!loader || !mat || !depthMapUrl) return;
    let cancelled = false;
    loader.load(depthMapUrl, (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      const old = depthTexRef.current;
      depthTexRef.current = tex;
      mat.uniforms.tDepth.value = tex;
      old?.dispose();
    });
    return () => {
      cancelled = true;
    };
  }, [depthMapUrl]);

  const triggerWarpToHotspot = (hs: TourHotspot) => {
    warpStateRef.current = {
      active: true,
      t: 0,
      dirX: Math.sin(hs.yawRad),
      dirZ: -Math.cos(hs.yawRad),
      targetId: hs.targetNodeId,
    };
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none bg-[#0c1018]"
      style={{ touchAction: 'none', overscrollBehavior: 'none' }}
    >
      <div ref={hostRef} className="h-full w-full" style={{ touchAction: 'none' }} />

      {/* Matterport-style spatial floor hotspots */}
      {screenHotspots
        .filter((h) => h.visible)
        .map((hs) => {
          const orig = hotspots.find((o) => o.targetNodeId === hs.targetNodeId);
          return (
            <button
              key={hs.targetNodeId}
              type="button"
              onClick={() => orig && triggerWarpToHotspot(orig)}
              style={{
                position: 'absolute',
                left: `${hs.x}px`,
                top: `${hs.y}px`,
                transform: 'translate(-50%, -50%)',
                zIndex: 20,
              }}
              className="group flex flex-col items-center gap-1 focus:outline-none"
            >
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wider shadow-lg backdrop-blur-md transition group-hover:scale-105 ${
                  theme === 'light'
                    ? 'border border-[#C7AD84]/70 bg-[#1C1B18]/85 text-[#F5EAD6]'
                    : 'border border-sky-400/60 bg-slate-950/85 text-sky-100'
                }`}
              >
                {hs.label} · {hs.distanceM}m
              </span>
              <span className="relative flex h-9 w-9 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-white/35" />
                <span className="relative h-6 w-6 rounded-full border-2 border-white bg-white/25 shadow-[0_0_18px_rgba(255,255,255,0.65)] transition group-hover:scale-125 group-hover:bg-white/55" />
              </span>
            </button>
          );
        })}

      {/* Depth-warped transition crossfade veil */}
      {warpOverlay > 0.01 && (
        <div
          className="pointer-events-none absolute inset-0 z-30 bg-black transition-opacity duration-150"
          style={{ opacity: Math.min(0.82, warpOverlay * 0.85) }}
        />
      )}
    </div>
  );
};
