/**
 * Procedural Nature & Neighbourhood Ambient Soundscape Engine (`ambientAudioEngine.ts`).
 *
 * Infinite, non-repetitive Web Audio loop featuring:
 *  - Gentle wind & tree foliage rustling (stereo dual-band LFO-modulated pink noise)
 *  - Natural garden birdsong (estate dove coo, songbird warbler trill, bright chirps; evening crickets at dusk)
 *  - Occasional distant car driving smoothly past on the estate avenue (Doppler stereo pan)
 *  - Occasional distant neighbourhood dog bark (2–3 muffled formant-filtered barks)
 *
 * Shared singleton with React subscribe hook so the global Audio ON/OFF button stays synced across every screen.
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

type Listener = (state: AmbientAudioState) => void;

class AmbientAudioEngine {
  private state: AmbientAudioState = {
    enabled: false,
    masterVolume: 0.72,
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
  private windGain: GainNode | null = null;
  private pinkNoiseBuf: AudioBuffer | null = null;
  private windNodes: AudioNode[] = [];
  private birdTimer: number | null = null;
  private carTimer: number | null = null;
  private dogTimer: number | null = null;
  private unlockBound = false;
  private autoStartArmed = false;
  private userMuted = false;
  private sfxGain: GainNode | null = null;
  private lastDoorSfxAt: Record<string, number> = {};

  /**
   * Arms automatic ambient soundscape & Web Audio unlock on the user's first click/tap/keypress
   * (satisfies Chrome/Edge/WebView2 autoplay policies cleanly; respects manual AUDIO OFF mute).
   */
  armAutoStart() {
    if (this.autoStartArmed || typeof window === 'undefined') return;
    this.autoStartArmed = true;
    const onFirstGesture = (e: Event) => {
      // If the user's very first click was directly on the Audio toggle button, let its onClick handle it
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-testid="web-global-ambient-audio-btn"], [data-testid="app-global-ambient-audio-btn"]')) {
        cleanup();
        return;
      }
      cleanup();
      if (!this.userMuted && !this.state.enabled) {
        this.setEnabled(true);
      } else if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    };
    const cleanup = () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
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
    if (this.state.enabled === enabled) return;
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
      this.masterGain.gain.setTargetAtTime(this.state.enabled ? clamped : 0.0001, this.ctx.currentTime, 0.12);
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
      this.windGain.gain.setTargetAtTime(this.state.layers.wind ? 1.0 : 0.0001, this.ctx.currentTime, 0.25);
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
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);

        // Dedicated subtle SFX bus for doors (works even before ambient loop is started, muted if user turns Audio OFF)
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.setValueAtTime(Math.max(0.18, this.state.masterVolume * 0.85), this.ctx.currentTime);
        this.sfxGain.connect(this.ctx.destination);

        // Generate 4-second seamless pink noise buffer (Paul Kellet's filter)
        const sr = this.ctx.sampleRate;
        const len = sr * 4;
        const buf = this.ctx.createBuffer(2, len, sr);
        for (let ch = 0; ch < 2; ch++) {
          const out = buf.getChannelData(ch);
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.24;
            b6 = white * 0.115926;
          }
          // Crossfade last 2048 samples with start for 100% seamless loop
          const fade = 2048;
          for (let i = 0; i < fade; i++) {
            const t = i / fade;
            out[len - fade + i] = out[len - fade + i] * (1 - t) + out[i] * t;
          }
        }
        this.pinkNoiseBuf = buf;
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state !== 'running') {
      // Chrome/Edge never reject resume() outside a gesture — always bind capture-phase gesture unlocker!
      this.bindOneShotUnlock();
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private bindOneShotUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const resume = () => {
      this.unlockBound = false;
      window.removeEventListener('pointerdown', resume, true);
      window.removeEventListener('click', resume, true);
      window.removeEventListener('keydown', resume, true);
      window.removeEventListener('touchstart', resume, true);
      if (this.ctx && this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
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
    this.masterGain.gain.setTargetAtTime(this.state.masterVolume, now, 0.35);

    this.startWindBed(ctx);
    this.scheduleNextBird(650);
    this.scheduleNextCar(9000 + Math.random() * 12000);
    this.scheduleNextDog(14000 + Math.random() * 14000);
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
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.18);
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
          // ignore already stopped
        }
      }
    }, 450);
  }

  private startWindBed(ctx: AudioContext) {
    if (!this.masterGain || !this.pinkNoiseBuf || this.windNodes.length > 0) return;
    const now = ctx.currentTime;

    const windMaster = ctx.createGain();
    windMaster.gain.setValueAtTime(this.state.layers.wind ? 1.0 : 0.0001, now);
    windMaster.connect(this.masterGain);
    this.windGain = windMaster;

    // Layer A: Soft warm ambient outdoor breeze
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.pinkNoiseBuf;
    breezeSrc.loop = true;

    const breezeLp = ctx.createBiquadFilter();
    breezeLp.type = 'lowpass';
    breezeLp.frequency.setValueAtTime(240, now);
    breezeLp.Q.setValueAtTime(0.7, now);

    const breezeLfo = ctx.createOscillator();
    breezeLfo.frequency.setValueAtTime(0.075, now);
    const breezeLfoDepth = ctx.createGain();
    breezeLfoDepth.gain.setValueAtTime(110, now);
    breezeLfo.connect(breezeLfoDepth).connect(breezeLp.frequency);

    const breezeGain = ctx.createGain();
    breezeGain.gain.setValueAtTime(0.22, now);
    breezeSrc.connect(breezeLp).connect(breezeGain).connect(windMaster);

    // Layer B: Gentle tree leaves rustling in gusts
    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = this.pinkNoiseBuf;
    leafSrc.loop = true;
    leafSrc.playbackRate.setValueAtTime(1.06, now);

    const leafBp = ctx.createBiquadFilter();
    leafBp.type = 'bandpass';
    leafBp.frequency.setValueAtTime(1550, now);
    leafBp.Q.setValueAtTime(0.85, now);

    const leafGain = ctx.createGain();
    leafGain.gain.setValueAtTime(0.085, now);

    const gustLfo = ctx.createOscillator();
    gustLfo.frequency.setValueAtTime(0.12, now);
    const gustDepth = ctx.createGain();
    gustDepth.gain.setValueAtTime(0.052, now);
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
    const wait = delayMs ?? (2400 + Math.random() * 5200);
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
    panner.pan.setValueAtTime((Math.random() * 1.6 - 0.8), now);
    panner.connect(this.masterGain);

    if (this.state.timeOfDay === 'dusk' && Math.random() < 0.65) {
      // Soft evening estate cricket pulse
      const pulses = 3 + Math.floor(Math.random() * 4);
      const baseFreq = 3950 + Math.random() * 350;
      for (let i = 0; i < pulses; i++) {
        const t0 = now + i * 0.14;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.052, t0 + 0.015);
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
        { dt: 0.0, dur: 0.24, f0: 530, f1: 565, amp: 0.095 },
        { dt: 0.34, dur: 0.38, f0: 575, f1: 525, amp: 0.115 },
        { dt: 0.80, dur: 0.22, f0: 510, f1: 480, amp: 0.078 },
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
      const rootHz = 2700 + Math.random() * 900;
      for (let i = 0; i < count; i++) {
        const t0 = now + i * (0.11 + Math.random() * 0.05);
        const dur = 0.075 + Math.random() * 0.04;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const fStart = rootHz * (0.9 + Math.random() * 0.22);
        const fEnd = fStart * (i % 2 === 0 ? 1.24 : 0.82);
        osc.frequency.setValueAtTime(fStart, t0);
        osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.068 + Math.random() * 0.036, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g).connect(panner);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      }
    } else {
      // Crisp distant songbird double-sweet whistle
      for (let i = 0; i < 2; i++) {
        const t0 = now + i * 0.26;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        const f0 = 3200 + Math.random() * 650;
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.exponentialRampToValueAtTime(f0 * 1.18, t0 + 0.06);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.94, t0 + 0.16);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(4800, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.064, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);
        osc.connect(lp).connect(g).connect(panner);
        osc.start(t0);
        osc.stop(t0 + 0.19);
      }
    }
  }

  private scheduleNextCar(delayMs?: number) {
    if (!this.state.enabled) return;
    const wait = delayMs ?? (20000 + Math.random() * 24000);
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
    const dur = 6.5 + Math.random() * 2.8;
    const dir = Math.random() > 0.5 ? 1 : -1;

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    src.loop = true;

    // Distant rolling road tire + soft engine Doppler filter sweep
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(150, now);
    lp.frequency.exponentialRampToValueAtTime(340, now + dur * 0.48);
    lp.frequency.exponentialRampToValueAtTime(125, now + dur);
    lp.Q.setValueAtTime(1.1, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.16, now + dur * 0.48);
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
    const wait = delayMs ?? (28000 + Math.random() * 32000);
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
      const dur = 0.145;

      // Vocal-tract formant-filtered distant woof
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(245 * pitchScale, t0);
      osc.frequency.exponentialRampToValueAtTime(132 * pitchScale, t0 + dur);

      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(520 * pitchScale, t0);
      formant.Q.setValueAtTime(2.6, t0);

      const distLp = ctx.createBiquadFilter();
      distLp.type = 'lowpass';
      distLp.frequency.setValueAtTime(860, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.125, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(formant).connect(distLp).connect(g).connect(panner);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);

      // Subtle breathy noise transient
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.pinkNoiseBuf;
      const nBp = ctx.createBiquadFilter();
      nBp.type = 'bandpass';
      nBp.frequency.setValueAtTime(640 * pitchScale, t0);
      nBp.Q.setValueAtTime(1.8, t0);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t0);
      nGain.gain.exponentialRampToValueAtTime(0.075, t0 + 0.016);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.9);
      nSrc.connect(nBp).connect(nGain).connect(panner);
      nSrc.start(t0);
      nSrc.stop(t0 + dur + 0.02);
    }
  }

  /**
   * Subtle procedural architectural Door Sound FX:
   *  - 'hinged' / 'pivot': precision brass latch click + warm timber air-whoosh / damped frame close thud
   *  - 'sliding': smooth aluminium track roller glide + soft rubber weather-seal stop
   *  - 'garage': whisper-quiet belt-drive electric opener motor + sectional track roll + floor-seal cushion
   */
  playDoorSfx(kind: 'hinged' | 'pivot' | 'sliding' | 'garage', opening: boolean) {
    if (this.userMuted) return;
    const nowMs = performance.now();
    const key = `${kind}:${opening ? 1 : 0}`;
    if (nowMs - (this.lastDoorSfxAt[key] ?? 0) < 160) return;
    this.lastDoorSfxAt[key] = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.pinkNoiseBuf) return;
    if (ctx.state === 'suspended') {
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
    if (ctx.state !== 'running') return;
    this.renderDoorSfxNodes(ctx, kind, opening);
  }

  private renderDoorSfxNodes(ctx: AudioContext, kind: 'hinged' | 'pivot' | 'sliding' | 'garage', opening: boolean) {
    if (!this.sfxGain || !this.pinkNoiseBuf) return;
    this.sfxGain.gain.setTargetAtTime(Math.max(0.85, this.state.masterVolume * 1.5), ctx.currentTime, 0.015);
    const out = this.sfxGain;
    const now = ctx.currentTime;
    const pitchJitter = 0.96 + Math.random() * 0.08;

    const triggerLatchClick = (t: number, freq: number, vol: number) => {
      const n = ctx.createBufferSource();
      n.buffer = this.pinkNoiseBuf!;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq * pitchJitter, t);
      bp.Q.setValueAtTime(3.0, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * 2.1, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
      n.connect(bp).connect(g).connect(out);
      n.start(t);
      n.stop(t + 0.04);
    };

    const triggerSoftThump = (t: number, startHz: number, endHz: number, dur: number, vol: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startHz * pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(endHz * pitchJitter, t + dur);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(280, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * 1.9, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(lp).connect(g).connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    if (kind === 'sliding') {
      const dur = 0.52;
      if (opening) triggerLatchClick(now, 1850, 0.065);

      const lowSrc = ctx.createBufferSource();
      lowSrc.buffer = this.pinkNoiseBuf;
      lowSrc.loop = true;
      const lowBp = ctx.createBiquadFilter();
      lowBp.type = 'bandpass';
      lowBp.frequency.setValueAtTime((opening ? 270 : 370) * pitchJitter, now);
      lowBp.frequency.exponentialRampToValueAtTime((opening ? 390 : 220) * pitchJitter, now + dur);
      lowBp.Q.setValueAtTime(1.8, now);
      const lowGain = ctx.createGain();
      lowGain.gain.setValueAtTime(0.0001, now);
      lowGain.gain.exponentialRampToValueAtTime(0.14, now + 0.06);
      lowGain.gain.exponentialRampToValueAtTime(0.10, now + dur * 0.78);
      lowGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      lowSrc.connect(lowBp).connect(lowGain).connect(out);
      lowSrc.start(now);
      lowSrc.stop(now + dur + 0.03);

      const hiSrc = ctx.createBufferSource();
      hiSrc.buffer = this.pinkNoiseBuf;
      hiSrc.loop = true;
      const hiBp = ctx.createBiquadFilter();
      hiBp.type = 'bandpass';
      hiBp.frequency.setValueAtTime((opening ? 1480 : 1880) * pitchJitter, now);
      hiBp.frequency.exponentialRampToValueAtTime((opening ? 2020 : 1240) * pitchJitter, now + dur);
      hiBp.Q.setValueAtTime(2.6, now);
      const hiGain = ctx.createGain();
      hiGain.gain.setValueAtTime(0.0001, now);
      hiGain.gain.exponentialRampToValueAtTime(0.062, now + 0.05);
      hiGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      hiSrc.connect(hiBp).connect(hiGain).connect(out);
      hiSrc.start(now);
      hiSrc.stop(now + dur + 0.03);

      if (!opening) {
        triggerSoftThump(now + dur - 0.05, 122, 58, 0.085, 0.12);
        triggerLatchClick(now + dur - 0.03, 1650, 0.055);
      }
      return;
    }

    if (kind === 'garage') {
      const dur = 0.94;
      triggerLatchClick(now, 1400, 0.065);

      const motorA = ctx.createOscillator();
      motorA.type = 'triangle';
      motorA.frequency.setValueAtTime((opening ? 86 : 108) * pitchJitter, now);
      motorA.frequency.linearRampToValueAtTime((opening ? 112 : 80) * pitchJitter, now + dur);

      const motorB = ctx.createOscillator();
      motorB.type = 'sawtooth';
      motorB.frequency.setValueAtTime((opening ? 172 : 216) * pitchJitter, now);
      motorB.frequency.linearRampToValueAtTime((opening ? 224 : 160) * pitchJitter, now + dur);

      const motorLp = ctx.createBiquadFilter();
      motorLp.type = 'lowpass';
      motorLp.frequency.setValueAtTime(340, now);

      const motorGain = ctx.createGain();
      motorGain.gain.setValueAtTime(0.0001, now);
      motorGain.gain.exponentialRampToValueAtTime(0.085, now + 0.10);
      motorGain.gain.setValueAtTime(0.085, now + dur - 0.16);
      motorGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      motorA.connect(motorLp);
      motorB.connect(motorLp);
      motorLp.connect(motorGain).connect(out);
      motorA.start(now);
      motorB.start(now);
      motorA.stop(now + dur + 0.03);
      motorB.stop(now + dur + 0.03);

      const trackSrc = ctx.createBufferSource();
      trackSrc.buffer = this.pinkNoiseBuf;
      trackSrc.loop = true;
      const trackBp = ctx.createBiquadFilter();
      trackBp.type = 'bandpass';
      trackBp.frequency.setValueAtTime((opening ? 205 : 320) * pitchJitter, now);
      trackBp.frequency.exponentialRampToValueAtTime((opening ? 340 : 180) * pitchJitter, now + dur);
      trackBp.Q.setValueAtTime(1.5, now);
      const trackGain = ctx.createGain();
      trackGain.gain.setValueAtTime(0.0001, now);
      trackGain.gain.exponentialRampToValueAtTime(0.12, now + 0.12);
      trackGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      trackSrc.connect(trackBp).connect(trackGain).connect(out);
      trackSrc.start(now);
      trackSrc.stop(now + dur + 0.03);

      if (!opening) {
        triggerSoftThump(now + dur - 0.07, 82, 38, 0.14, 0.15);
      }
      return;
    }

    // 'hinged' or 'pivot' architectural timber door
    const isPivot = kind === 'pivot';
    const dur = isPivot ? 0.42 : 0.34;
    if (opening) {
      triggerLatchClick(now, isPivot ? 1950 : 2300, 0.075);
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = this.pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isPivot ? 210 : 280) * pitchJitter, now + 0.02);
      bp.frequency.exponentialRampToValueAtTime((isPivot ? 370 : 450) * pitchJitter, now + dur * 0.55);
      bp.frequency.exponentialRampToValueAtTime(170 * pitchJitter, now + dur);
      bp.Q.setValueAtTime(1.4, now + 0.02);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now + 0.02);
      wg.gain.exponentialRampToValueAtTime(isPivot ? 0.13 : 0.10, now + 0.09);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      whoosh.connect(bp).connect(wg).connect(out);
      whoosh.start(now + 0.02);
      whoosh.stop(now + dur + 0.03);
    } else {
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = this.pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340 * pitchJitter, now);
      bp.frequency.exponentialRampToValueAtTime(155 * pitchJitter, now + dur * 0.8);
      bp.Q.setValueAtTime(1.4, now);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.exponentialRampToValueAtTime(0.095, now + 0.06);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.82);
      whoosh.connect(bp).connect(wg).connect(out);
      whoosh.start(now);
      whoosh.stop(now + dur);

      triggerSoftThump(now + dur * 0.78, isPivot ? 90 : 108, isPivot ? 44 : 54, 0.105, isPivot ? 0.16 : 0.13);
      triggerLatchClick(now + dur * 0.84, 1900, 0.068);
    }
  }
}

export const ambientAudio = new AmbientAudioEngine();
