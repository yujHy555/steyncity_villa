/**
 * Procedural Nature, Neighbourhood & Architectural SFX Audio Engine (`ambientAudioEngine.ts`).
 *
 * Unified single-AudioContext Web Audio synthesizer (never creates suspended rAF contexts!) featuring:
 *  - Soft studio DynamicsCompressorNode so all ambient layers & SFX stay warm, rich, and clearly audible without clipping
 *  - Gentle wind & rustling tree leaves (peak-normalized pink noise breeze + white-noise foliage shimmer)
 *  - Natural South African garden birdsong (Ring-Necked Dove coo, songbird warbler trill, sweet whistles; evening crickets at dusk)
 *  - Occasional distant estate car passing smoothly with stereo Doppler pan & distant neighbourhood dog barks
 *  - Distinct architectural Door SFX (hinged/pivot latch+timber swing/thud, sliding glass roller glide, garage belt-drive motor+track)
 *  - Surface-aware Game Mode footsteps (tile, grass, wood, garage concrete, asphalt)
 */

export interface AmbientAudioLayers {
  wind: boolean;
  birds: boolean;
  cars: boolean;
  dogs: boolean;
}

export interface AmbientAudioState {
  enabled: boolean;
  masterVolume: number;
  timeOfDay: 'daylight' | 'dusk';
  layers: AmbientAudioLayers;
}

export type FootstepSurfaceKind = 'tile' | 'grass' | 'wood' | 'garage' | 'asphalt';

type Listener = (state: AmbientAudioState) => void;

class AmbientAudioEngine {
  private state: AmbientAudioState = {
    enabled: false,
    masterVolume: 0.82,
    timeOfDay: 'daylight',
    layers: {
      wind: true,
      birds: true,
      cars: true,
      dogs: true,
    },
  };

  private listeners = new Set<Listener>();
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private pinkNoiseBuf: AudioBuffer | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;
  private windNodes: AudioNode[] = [];
  private birdTimer: number | null = null;
  private carTimer: number | null = null;
  private dogTimer: number | null = null;
  private unlockBound = false;
  private autoStartArmed = false;
  private userMuted = false;
  private lastDoorSfxAt: Record<string, number> = {};
  private stepIdx = 0;

  /**
   * Arms automatic ambient soundscape & Web Audio unlock on the user's first click/tap/keypress.
   * Respects manual AUDIO OFF mute and stays armed until AudioContext actually reaches 'running'.
   */
  armAutoStart() {
    if (this.autoStartArmed || typeof window === 'undefined') return;
    this.autoStartArmed = true;
    const onFirstGesture = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-testid="web-global-ambient-audio-btn"], [data-testid="app-global-ambient-audio-btn"]')) {
        cleanup();
        return;
      }
      if (this.userMuted) {
        cleanup();
        return;
      }
      if (!this.state.enabled) {
        this.setEnabled(true);
      } else {
        this.unlock();
      }
      if (this.ctx && this.ctx.state === 'running') {
        cleanup();
      }
    };
    const cleanup = () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('click', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
  }

  /** Call directly inside any pointerdown/click/keydown handler to guarantee AudioContext is running. */
  unlock() {
    const ctx = this.ensureContext();
    if (ctx && ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }
  }

  getState(): AmbientAudioState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    for (const l of this.listeners) l(this.state);
  }

  setEnabled(enabled: boolean) {
    if (this.state.enabled === enabled) {
      if (enabled) this.unlock();
      return;
    }
    this.state = { ...this.state, enabled };
    if (enabled) {
      this.userMuted = false;
      this.startEngine();
    } else {
      this.userMuted = true;
      this.stopEngine();
    }
    this.emit();
  }

  toggle() {
    this.setEnabled(!this.state.enabled);
  }

  setMasterVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, vol));
    this.state = { ...this.state, masterVolume: clamped };
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(this.state.enabled ? clamped : 0.0001, now + 0.15);
    }
    this.emit();
  }

  setTimeOfDay(timeOfDay: 'daylight' | 'dusk') {
    if (this.state.timeOfDay === timeOfDay) return;
    this.state = { ...this.state, timeOfDay };
    this.emit();
  }

  setLayers(patch: Partial<AmbientAudioLayers>) {
    this.state = { ...this.state, layers: { ...this.state.layers, ...patch } };
    if (this.windGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.windGain.gain.cancelScheduledValues(now);
      this.windGain.gain.setValueAtTime(this.windGain.gain.value, now);
      this.windGain.gain.linearRampToValueAtTime(this.state.layers.wind ? 1.0 : 0.0001, now + 0.25);
    }
    this.emit();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        const ctx = new AudioCtor();
        this.ctx = ctx;

        // Soft studio dynamics compressor prevents clipping while keeping subtle nature layers clearly audible
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, ctx.currentTime);
        comp.knee.setValueAtTime(18, ctx.currentTime);
        comp.ratio.setValueAtTime(3.2, ctx.currentTime);
        comp.attack.setValueAtTime(0.006, ctx.currentTime);
        comp.release.setValueAtTime(0.18, ctx.currentTime);
        comp.connect(ctx.destination);

        this.masterGain = ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.state.enabled ? this.state.masterVolume : 0.0001, ctx.currentTime);
        this.masterGain.connect(comp);

        this.sfxGain = ctx.createGain();
        this.sfxGain.gain.setValueAtTime(1.0, ctx.currentTime);
        this.sfxGain.connect(comp);

        // Generate 4-second peak-normalized stereo pink noise + full-scale white noise buffers
        const sr = ctx.sampleRate;
        const len = sr * 4;
        const pinkBuf = ctx.createBuffer(2, len, sr);
        const whiteBuf = ctx.createBuffer(2, len, sr);
        for (let ch = 0; ch < 2; ch++) {
          const pOut = pinkBuf.getChannelData(ch);
          const wOut = whiteBuf.getChannelData(ch);
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          let maxAbs = 0.001;
          for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            wOut[i] = white;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
            b6 = white * 0.115926;
            pOut[i] = v;
            const av = Math.abs(v);
            if (av > maxAbs) maxAbs = av;
          }
          // Peak-normalize pink noise to 0.90 so filters receive healthy signal level!
          const norm = 0.9 / maxAbs;
          for (let i = 0; i < len; i++) pOut[i] *= norm;
          const fade = 2048;
          for (let i = 0; i < fade; i++) {
            const t = i / fade;
            pOut[len - fade + i] = pOut[len - fade + i] * (1 - t) + pOut[i] * t;
            wOut[len - fade + i] = wOut[len - fade + i] * (1 - t) + wOut[i] * t;
          }
        }
        this.pinkNoiseBuf = pinkBuf;
        this.whiteNoiseBuf = whiteBuf;

        // As soon as AudioContext transitions to 'running', ensure masterGain & wind bed are active + play a gentle bird greeting!
        ctx.addEventListener('statechange', () => {
          if (ctx.state === 'running' && this.state.enabled && this.masterGain) {
            const now = ctx.currentTime;
            this.masterGain.gain.cancelScheduledValues(now);
            this.masterGain.gain.setValueAtTime(Math.max(0.05, this.masterGain.gain.value), now);
            this.masterGain.gain.linearRampToValueAtTime(this.state.masterVolume, now + 0.35);
            if (this.windNodes.length === 0) this.startWindBed(ctx);
            if (this.state.layers.birds) {
              window.setTimeout(() => {
                if (this.state.enabled && this.state.layers.birds) this.triggerBirdOrCricket();
              }, 260);
            }
          }
        });
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state !== 'running') {
      this.bindOneShotUnlock();
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private bindOneShotUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const resume = () => {
      if (this.ctx && this.ctx.state !== 'running') {
        this.ctx
          .resume()
          .then(() => {
            if (this.ctx?.state === 'running') cleanup();
          })
          .catch(() => {});
      } else {
        cleanup();
      }
    };
    const cleanup = () => {
      this.unlockBound = false;
      window.removeEventListener('pointerdown', resume, true);
      window.removeEventListener('click', resume, true);
      window.removeEventListener('keydown', resume, true);
      window.removeEventListener('touchstart', resume, true);
    };
    window.addEventListener('pointerdown', resume, { capture: true, passive: true });
    window.addEventListener('click', resume, { capture: true, passive: true });
    window.addEventListener('keydown', resume, { capture: true, passive: true });
    window.addEventListener('touchstart', resume, { capture: true, passive: true });
  }

  private startEngine() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.pinkNoiseBuf) return;

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.02, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(this.state.masterVolume, now + 0.4);

    this.startWindBed(ctx);
    this.scheduleNextBird(350);
    this.scheduleNextCar(7500 + Math.random() * 10000);
    this.scheduleNextDog(12000 + Math.random() * 12000);
  }

  private stopEngine() {
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.carTimer !== null) {
      window.clearTimeout(this.carTimer);
      this.carTimer = null;
    }
    if (this.dogTimer !== null) {
      window.clearTimeout(this.dogTimer);
      this.dogTimer = null;
    }
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.22);
    }
    const nodes = this.windNodes;
    this.windNodes = [];
    this.windGain = null;
    window.setTimeout(() => {
      for (const n of nodes) {
        try {
          if ('stop' in n && typeof (n as AudioBufferSourceNode).stop === 'function') {
            (n as AudioBufferSourceNode).stop();
          }
          n.disconnect();
        } catch {
          // ignore
        }
      }
    }, 320);
  }

  private startWindBed(ctx: AudioContext) {
    if (!this.masterGain || !this.pinkNoiseBuf || !this.whiteNoiseBuf || this.windNodes.length > 0) return;
    const now = ctx.currentTime;

    const windMaster = ctx.createGain();
    windMaster.gain.setValueAtTime(this.state.layers.wind ? 1.0 : 0.0001, now);
    windMaster.connect(this.masterGain);
    this.windGain = windMaster;

    // Layer A: Warm natural outdoor estate breeze (audible across laptop & desktop speakers: 280–640 Hz sweep)
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.pinkNoiseBuf;
    breezeSrc.loop = true;

    const breezeLp = ctx.createBiquadFilter();
    breezeLp.type = 'lowpass';
    breezeLp.frequency.setValueAtTime(460, now);
    breezeLp.Q.setValueAtTime(0.65, now);

    const breezeLfo = ctx.createOscillator();
    breezeLfo.frequency.setValueAtTime(0.085, now);
    const breezeLfoDepth = ctx.createGain();
    breezeLfoDepth.gain.setValueAtTime(180, now);
    breezeLfo.connect(breezeLfoDepth).connect(breezeLp.frequency);

    const breezeGain = ctx.createGain();
    breezeGain.gain.setValueAtTime(0.16, now);
    breezeSrc.connect(breezeLp).connect(breezeGain).connect(windMaster);

    // Layer B: Crisp olive & acacia tree leaves rustling in gentle gusts (uses white noise so high freqs shimmer clearly!)
    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = this.whiteNoiseBuf;
    leafSrc.loop = true;

    const leafBp = ctx.createBiquadFilter();
    leafBp.type = 'bandpass';
    leafBp.frequency.setValueAtTime(1650, now);
    leafBp.Q.setValueAtTime(0.75, now);

    const leafGain = ctx.createGain();
    leafGain.gain.setValueAtTime(0.048, now);

    const gustLfo = ctx.createOscillator();
    gustLfo.frequency.setValueAtTime(0.14, now);
    const gustDepth = ctx.createGain();
    gustDepth.gain.setValueAtTime(0.028, now);
    gustLfo.connect(gustDepth).connect(leafGain.gain);

    leafSrc.connect(leafBp).connect(leafGain).connect(windMaster);

    breezeSrc.start(now);
    leafSrc.start(now);
    breezeLfo.start(now);
    gustLfo.start(now);

    this.windNodes = [breezeSrc, leafSrc, breezeLfo, gustLfo, breezeLp, leafBp, breezeGain, leafGain, breezeLfoDepth, gustDepth, windMaster];
  }

  private scheduleNextBird(delayMs?: number) {
    if (!this.state.enabled) return;
    const wait = delayMs ?? (2000 + Math.random() * 4400);
    this.birdTimer = window.setTimeout(() => {
      if (!this.state.enabled) return;
      if (this.state.layers.birds) {
        this.triggerBirdOrCricket();
      }
      this.scheduleNextBird();
    }, wait);
  }

  private triggerBirdOrCricket() {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.random() * 1.5 - 0.75, now);
    panner.connect(this.masterGain);

    if (this.state.timeOfDay === 'dusk' && Math.random() < 0.65) {
      const pulses = 3 + Math.floor(Math.random() * 4);
      const baseFreq = 3950 + Math.random() * 350;
      for (let i = 0; i < pulses; i++) {
        const t0 = now + i * 0.14;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
        osc.connect(g).connect(panner);
        osc.start(t0);
        osc.stop(t0 + 0.095);
      }
      return;
    }

    const roll = Math.random();
    if (roll < 0.34) {
      // Warm garden Ring-Necked Dove 3-note estate coo
      const notes = [
        { dt: 0.0, dur: 0.24, f0: 540, f1: 580, amp: 0.19 },
        { dt: 0.34, dur: 0.38, f0: 590, f1: 530, amp: 0.22 },
        { dt: 0.80, dur: 0.24, f0: 520, f1: 485, amp: 0.15 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.f0, now + n.dt);
        osc.frequency.exponentialRampToValueAtTime(n.f1, now + n.dt + n.dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now + n.dt);
        g.gain.exponentialRampToValueAtTime(n.amp, now + n.dt + 0.045);
        g.gain.exponentialRampToValueAtTime(0.0001, now + n.dt + n.dur);
        osc.connect(g).connect(panner);
        osc.start(now + n.dt);
        osc.stop(now + n.dt + n.dur + 0.03);
      }
    } else if (roll < 0.72) {
      // Bright garden warbler 3-5 note chirp phrase
      const count = 3 + Math.floor(Math.random() * 3);
      const rootHz = 2500 + Math.random() * 900;
      for (let i = 0; i < count; i++) {
        const t0 = now + i * (0.11 + Math.random() * 0.05);
        const dur = 0.08 + Math.random() * 0.04;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const fStart = rootHz * (0.9 + Math.random() * 0.22);
        const fEnd = fStart * (i % 2 === 0 ? 1.24 : 0.82);
        osc.frequency.setValueAtTime(fStart, t0);
        osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.14 + Math.random() * 0.05, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g).connect(panner);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      }
    } else {
      // Crisp estate songbird double-sweet whistle
      for (let i = 0; i < 2; i++) {
        const t0 = now + i * 0.26;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        const f0 = 3000 + Math.random() * 650;
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.18, t0 + 0.06);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.94, t0 + 0.16);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(4800, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.13, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);
        osc.connect(lp).connect(g).connect(panner);
        osc.start(t0);
        osc.stop(t0 + 0.19);
      }
    }
  }

  private scheduleNextCar(delayMs?: number) {
    if (!this.state.enabled) return;
    const wait = delayMs ?? (18000 + Math.random() * 20000);
    this.carTimer = window.setTimeout(() => {
      if (!this.state.enabled) return;
      if (this.state.layers.cars) {
        this.triggerDistantCarPass();
      }
      this.scheduleNextCar();
    }, wait);
  }

  private triggerDistantCarPass() {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.pinkNoiseBuf || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = 6.2 + Math.random() * 2.5;
    const dir = Math.random() > 0.5 ? 1 : -1;

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    src.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, now);
    lp.frequency.exponentialRampToValueAtTime(520, now + dur * 0.48);
    lp.frequency.exponentialRampToValueAtTime(180, now + dur);
    lp.Q.setValueAtTime(1.1, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.22, now + dur * 0.48);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(-0.9 * dir, now);
    panner.pan.linearRampToValueAtTime(0.9 * dir, now + dur);

    src.connect(lp).connect(g).connect(panner).connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.1);
  }

  private scheduleNextDog(delayMs?: number) {
    if (!this.state.enabled) return;
    const wait = delayMs ?? (24000 + Math.random() * 26000);
    this.dogTimer = window.setTimeout(() => {
      if (!this.state.enabled) return;
      if (this.state.layers.dogs) {
        this.triggerDistantDogBark();
      }
      this.scheduleNextDog();
    }, wait);
  }

  private triggerDistantDogBark() {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.pinkNoiseBuf || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const barkCount = 2 + (Math.random() > 0.55 ? 1 : 0);
    const pan = (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.45);
    const pitchScale = 0.88 + Math.random() * 0.28;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, now);
    panner.connect(this.masterGain);

    for (let i = 0; i < barkCount; i++) {
      const t0 = now + i * (0.28 + Math.random() * 0.08);
      const dur = 0.15;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(255 * pitchScale, t0);
      osc.frequency.exponentialRampToValueAtTime(138 * pitchScale, t0 + dur);

      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(560 * pitchScale, t0);
      formant.Q.setValueAtTime(2.4, t0);

      const distLp = ctx.createBiquadFilter();
      distLp.type = 'lowpass';
      distLp.frequency.setValueAtTime(980, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.24, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(formant).connect(distLp).connect(g).connect(panner);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.pinkNoiseBuf;
      const nBp = ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.setValueAtTime(680 * pitchScale, t0);
      nBp.Q.setValueAtTime(1.6, t0);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t0);
      nGain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.016);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.9);
      nSrc.connect(nBp).connect(nGain).connect(panner);
      nSrc.start(t0);
      nSrc.stop(t0 + dur + 0.02);
    }
  }

  /**
   * Architectural Door Sound FX (crisp, clearly audible & distinct per door type):
   *  - 'hinged' / 'pivot': precision brass latch click + warm timber air-whoosh / damped frame close thud
   *  - 'sliding': smooth aluminium track roller glide + soft rubber weather-seal stop
   *  - 'garage': belt-drive electric opener motor hum + sectional roller track + floor-seal cushion
   */
  playDoorSfx(kind: 'hinged' | 'pivot' | 'sliding' | 'garage', opening: boolean) {
    if (this.userMuted) return;
    const nowMs = performance.now();
    const key = `${kind}:${opening ? 1 : 0}`;
    if (nowMs - (this.lastDoorSfxAt[key] ?? 0) < 160) return;
    this.lastDoorSfxAt[key] = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.whiteNoiseBuf || !this.pinkNoiseBuf) return;
    if (ctx.state !== 'running') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running' && !this.userMuted) {
            this.renderDoorSfxNodes(ctx, kind, opening);
          }
        })
        .catch(() => {});
      return;
    }
    this.renderDoorSfxNodes(ctx, kind, opening);
  }

  private renderDoorSfxNodes(ctx: AudioContext, kind: 'hinged' | 'pivot' | 'sliding' | 'garage', opening: boolean) {
    if (!this.sfxGain || !this.whiteNoiseBuf || !this.pinkNoiseBuf) return;
    const out = this.sfxGain;
    const now = ctx.currentTime;
    const pitchJitter = 0.96 + Math.random() * 0.08;

    const triggerLatchClick = (t: number, freq: number, vol: number) => {
      const n = ctx.createBufferSource();
      n.buffer = this.whiteNoiseBuf!;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq * pitchJitter, t);
      bp.Q.setValueAtTime(2.6, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
      n.connect(bp).connect(g).connect(out);
      n.start(t);
      n.stop(t + 0.045);
    };

    const triggerSoftThump = (t: number, startHz: number, endHz: number, dur: number, vol: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startHz * pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(endHz * pitchJitter, t + dur);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(lp).connect(g).connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    if (kind === 'sliding') {
      const dur = 0.54;
      if (opening) triggerLatchClick(now, 1950, 0.28);

      const lowSrc = ctx.createBufferSource();
      lowSrc.buffer = this.pinkNoiseBuf;
      lowSrc.loop = true;
      const lowBp = ctx.createBiquadFilter();
      lowBp.type = 'bandpass';
      lowBp.frequency.setValueAtTime((opening ? 320 : 440) * pitchJitter, now);
      lowBp.frequency.exponentialRampToValueAtTime((opening ? 480 : 260) * pitchJitter, now + dur);
      lowBp.Q.setValueAtTime(1.5, now);
      const lowGain = ctx.createGain();
      lowGain.gain.setValueAtTime(0.0001, now);
      lowGain.gain.exponentialRampToValueAtTime(0.32, now + 0.06);
      lowGain.gain.exponentialRampToValueAtTime(0.24, now + dur * 0.78);
      lowGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      lowSrc.connect(lowBp).connect(lowGain).connect(out);
      lowSrc.start(now);
      lowSrc.stop(now + dur + 0.03);

      const hiSrc = ctx.createBufferSource();
      hiSrc.buffer = this.whiteNoiseBuf;
      hiSrc.loop = true;
      const hiBp = ctx.createBiquadFilter();
      hiBp.type = 'bandpass';
      hiBp.frequency.setValueAtTime((opening ? 1550 : 1980) * pitchJitter, now);
      hiBp.frequency.exponentialRampToValueAtTime((opening ? 2150 : 1280) * pitchJitter, now + dur);
      hiBp.Q.setValueAtTime(2.2, now);
      const hiGain = ctx.createGain();
      hiGain.gain.setValueAtTime(0.0001, now);
      hiGain.gain.exponentialRampToValueAtTime(0.14, now + 0.05);
      hiGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      hiSrc.connect(hiBp).connect(hiGain).connect(out);
      hiSrc.start(now);
      hiSrc.stop(now + dur + 0.03);

      if (!opening) {
        triggerSoftThump(now + dur - 0.05, 130, 60, 0.09, 0.34);
        triggerLatchClick(now + dur - 0.03, 1750, 0.24);
      }
      return;
    }

    if (kind === 'garage') {
      const dur = 0.96;
      triggerLatchClick(now, 1480, 0.28);

      const motorA = ctx.createOscillator();
      motorA.type = 'triangle';
      motorA.frequency.setValueAtTime((opening ? 92 : 114) * pitchJitter, now);
      motorA.frequency.linearRampToValueAtTime((opening ? 118 : 84) * pitchJitter, now + dur);

      const motorB = ctx.createOscillator();
      motorB.type = 'sawtooth';
      motorB.frequency.setValueAtTime((opening ? 184 : 228) * pitchJitter, now);
      motorB.frequency.linearRampToValueAtTime((opening ? 236 : 168) * pitchJitter, now + dur);

      const motorLp = ctx.createBiquadFilter();
      motorLp.type = 'lowpass';
      motorLp.frequency.setValueAtTime(420, now);

      const motorGain = ctx.createGain();
      motorGain.gain.setValueAtTime(0.0001, now);
      motorGain.gain.exponentialRampToValueAtTime(0.24, now + 0.1);
      motorGain.gain.setValueAtTime(0.24, now + dur - 0.16);
      motorGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      motorA.connect(motorLp);
      motorB.connect(motorLp);
      motorLp.connect(motorGain).connect(out);
      motorA.start(now);
      motorB.start(now);
      motorA.stop(now + dur + 0.03);
      motorB.stop(now + dur + 0.03);

      const trackSrc = ctx.createBufferSource();
      trackSrc.buffer = this.whiteNoiseBuf;
      trackSrc.loop = true;
      const trackBp = ctx.createBiquadFilter();
      trackBp.type = 'bandpass';
      trackBp.frequency.setValueAtTime((opening ? 280 : 420) * pitchJitter, now);
      trackBp.frequency.exponentialRampToValueAtTime((opening ? 460 : 240) * pitchJitter, now + dur);
      trackBp.Q.setValueAtTime(1.4, now);
      const trackGain = ctx.createGain();
      trackGain.gain.setValueAtTime(0.0001, now);
      trackGain.gain.exponentialRampToValueAtTime(0.22, now + 0.12);
      trackGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      trackSrc.connect(trackBp).connect(trackGain).connect(out);
      trackSrc.start(now);
      trackSrc.stop(now + dur + 0.03);

      if (!opening) {
        triggerSoftThump(now + dur - 0.07, 92, 42, 0.15, 0.38);
      }
      return;
    }

    // 'hinged' or 'pivot' architectural timber door
    const isPivot = kind === 'pivot';
    const dur = isPivot ? 0.44 : 0.36;
    if (opening) {
      triggerLatchClick(now, isPivot ? 2000 : 2400, 0.3);
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = this.pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isPivot ? 260 : 340) * pitchJitter, now + 0.02);
      bp.frequency.exponentialRampToValueAtTime((isPivot ? 480 : 560) * pitchJitter, now + dur * 0.55);
      bp.frequency.exponentialRampToValueAtTime(220 * pitchJitter, now + dur);
      bp.Q.setValueAtTime(1.2, now + 0.02);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now + 0.02);
      wg.gain.exponentialRampToValueAtTime(isPivot ? 0.28 : 0.24, now + 0.09);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      whoosh.connect(bp).connect(wg).connect(out);
      whoosh.start(now + 0.02);
      whoosh.stop(now + dur + 0.03);
    } else {
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = this.pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 * pitchJitter, now);
      bp.frequency.exponentialRampToValueAtTime(200 * pitchJitter, now + dur * 0.8);
      bp.Q.setValueAtTime(1.2, now);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.exponentialRampToValueAtTime(0.24, now + 0.06);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.82);
      whoosh.connect(bp).connect(wg).connect(out);
      whoosh.start(now);
      whoosh.stop(now + dur);

      triggerSoftThump(now + dur * 0.78, isPivot ? 105 : 122, isPivot ? 48 : 58, 0.11, isPivot ? 0.38 : 0.32);
      triggerLatchClick(now + dur * 0.84, 1950, 0.26);
    }
  }

  /**
   * Shared Surface-Aware Game Mode Footstep Synthesizer (uses the same unlocked AudioContext!).
   */
  playFootstep(surface: FootstepSurfaceKind, isSprinting: boolean, thirdPerson = false) {
    if (this.userMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.whiteNoiseBuf || ctx.state !== 'running') return;
    const out = this.sfxGain;
    const t = ctx.currentTime;
    const pitchVar = (this.stepIdx++ % 2 === 0 ? 1.0 : 0.92) + (Math.random() - 0.5) * 0.08;
    const vol = (isSprinting ? 1.25 : 0.96) * (thirdPerson ? 0.94 : 1.0);

    const triggerNoise = (freq: number, q: number, dur: number, gainPeak: number, filterType: BiquadFilterType, delay = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuf!;
      const filt = ctx.createBiquadFilter();
      filt.type = filterType;
      filt.frequency.setValueAtTime(freq * pitchVar, t + delay);
      filt.Q.setValueAtTime(q, t + delay);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak * vol), t + delay + 0.007);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      src.connect(filt).connect(g).connect(out);
      src.start(t + delay);
      src.stop(t + delay + dur + 0.02);
    };

    const triggerThump = (startHz: number, endHz: number, dur: number, gainPeak: number, delay = 0) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startHz * pitchVar, t + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(35, endHz * pitchVar), t + delay + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak * vol), t + delay + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      osc.connect(g).connect(out);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    };

    if (surface === 'tile') {
      triggerNoise(2150, 2.2, 0.045, 0.24, 'bandpass');
      triggerThump(260, 95, 0.05, 0.16);
    } else if (surface === 'grass') {
      triggerNoise(760, 0.85, 0.12, 0.2, 'lowpass');
      triggerNoise(1850, 1.1, 0.085, 0.08, 'bandpass', 0.012);
    } else if (surface === 'wood') {
      triggerThump(178, 68, 0.095, 0.28);
      triggerNoise(840, 1.8, 0.055, 0.14, 'bandpass');
    } else if (surface === 'garage') {
      triggerNoise(1380, 1.9, 0.052, 0.24, 'bandpass');
      triggerThump(210, 82, 0.058, 0.17);
      triggerNoise(1180, 1.6, 0.065, 0.09, 'bandpass', 0.062);
    } else {
      triggerNoise(1280, 1.25, 0.075, 0.22, 'bandpass');
      triggerThump(185, 75, 0.05, 0.14);
    }
  }
}

export const ambientAudio = new AmbientAudioEngine();
