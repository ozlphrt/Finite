import type { BridgeWorld } from '../engine/bridgeWorld';
import type { VehicleKind, VehicleState } from '../engine/bridgeTypes';

type SfxKey =
  | 'car'
  | 'bus-diesel'
  | 'loader-diesel'
  | 'heavy-diesel'
  | 'firetruck'
  | 'ambulance-siren'
  | 'splash';

const SFX_KEYS: SfxKey[] = [
  'car',
  'bus-diesel',
  'loader-diesel',
  'heavy-diesel',
  'firetruck',
  'ambulance-siren',
  'splash',
];

interface SampleConfig {
  key: SfxKey;
  baseRate: number;
  gain: number;
  secondary?: { key: SfxKey; baseRate: number; gain: number };
}

const VEHICLE_SAMPLES: Record<VehicleKind, SampleConfig> = {
  car: { key: 'car', baseRate: 1.0, gain: 0.24 },
  pickup: { key: 'car', baseRate: 0.78, gain: 0.28 },
  ambulance: {
    key: 'bus-diesel',
    baseRate: 1.12,
    gain: 0.18,
    secondary: { key: 'ambulance-siren', baseRate: 1.0, gain: 0.018 },
  },
  bus: { key: 'bus-diesel', baseRate: 0.96, gain: 0.28 },
  'fire-truck': {
    key: 'heavy-diesel',
    baseRate: 1.06,
    gain: 0.24,
    secondary: { key: 'firetruck', baseRate: 1.0, gain: 0.024 },
  },
  'dump-truck': { key: 'loader-diesel', baseRate: 0.94, gain: 0.28 },
  mixer: { key: 'loader-diesel', baseRate: 0.86, gain: 0.28 },
  semi: { key: 'heavy-diesel', baseRate: 0.96, gain: 0.30 },
  crane: { key: 'heavy-diesel', baseRate: 0.80, gain: 0.32 },
};

interface VehicleVoice {
  cfg: SampleConfig;
  panner: StereoPannerNode;
  voiceGain: GainNode;
  primarySrc: AudioBufferSourceNode;
  secondarySrc?: AudioBufferSourceNode;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class VehicleAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private loadingStarted = false;
  private voices = new Map<number, VehicleVoice>();
  private muted = false;
  private ducked = false;

  // State-diff trackers for one-shot physics SFX
  private prevBrokenCount = 0;
  private prevSplashCount = 0;
  private prevTollsEarned = 0;
  private lastCrackAtMs = 0;
  private prevMode: BridgeWorld['mode'] = 'build';

  isMuted(): boolean {
    return this.muted;
  }

  private getTargetMasterGain(): number {
    if (this.muted) return 0;
    return this.ducked ? 0.24 : 0.78;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getTargetMasterGain(), this.ctx.currentTime, 0.04);
    }
  }

  setDucking(ducked: boolean): void {
    this.ducked = ducked;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getTargetMasterGain(), this.ctx.currentTime, 0.08);
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        const ctx = new AudioCtor();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 5;
        compressor.attack.value = 0.008;
        compressor.release.value = 0.14;

        const master = ctx.createGain();
        master.gain.value = this.getTargetMasterGain();
        master.connect(compressor);
        compressor.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = master;
        this.noiseBuffer = this.createNoiseBuffer(ctx);
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAllSamples();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.96 * b0 + white * 0.25;
      data[i] = clamp(b0, -1, 1);
    }
    return buf;
  }

  private async preloadAllSamples(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const base = `${import.meta.env.BASE_URL}sfx/`;
    await Promise.all(
      SFX_KEYS.map(async (key) => {
        try {
          const resp = await fetch(`${base}${key}.mp3`);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.buffers.set(key, decoded);
        } catch {
          // Skip failed sample fetch cleanly (e.g. offline)
        }
      })
    );
  }

  private createVoice(v: VehicleState): VehicleVoice | null {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return null;

    const cfg = VEHICLE_SAMPLES[v.kind];
    const primaryBuf = this.buffers.get(cfg.key);
    if (!primaryBuf) return null;

    const now = ctx.currentTime;
    const panner = ctx.createStereoPanner();
    panner.pan.value = -0.8;
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0.0001;
    panner.connect(voiceGain);
    voiceGain.connect(master);

    const primarySrc = ctx.createBufferSource();
    primarySrc.buffer = primaryBuf;
    primarySrc.loop = true;
    primarySrc.playbackRate.value = cfg.baseRate;
    const primaryGain = ctx.createGain();
    primaryGain.gain.value = cfg.gain;
    primarySrc.connect(primaryGain);
    primaryGain.connect(panner);
    primarySrc.start(now, Math.random() * Math.max(0.1, primaryBuf.duration * 0.5));

    const voice: VehicleVoice = {
      cfg,
      panner,
      voiceGain,
      primarySrc,
    };

    if (cfg.secondary) {
      const secBuf = this.buffers.get(cfg.secondary.key);
      if (secBuf) {
        const secSrc = ctx.createBufferSource();
        secSrc.buffer = secBuf;
        secSrc.loop = true;
        secSrc.playbackRate.value = cfg.secondary.baseRate;
        const secFilter = ctx.createBiquadFilter();
        secFilter.type = 'lowpass';
        secFilter.frequency.value = 2100;
        secFilter.Q.value = 0.6;
        const secGain = ctx.createGain();
        secGain.gain.value = cfg.secondary.gain;
        secSrc.connect(secFilter);
        secFilter.connect(secGain);
        secGain.connect(panner);
        secSrc.start(now, Math.random() * Math.max(0.1, secBuf.duration * 0.5));
        voice.secondarySrc = secSrc;
      }
    }

    return voice;
  }

  private destroyVoice(voice: VehicleVoice): void {
    const now = this.ctx?.currentTime ?? 0;
    try {
      voice.voiceGain.gain.setTargetAtTime(0.0001, now, 0.045);
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      try {
        voice.primarySrc.stop();
      } catch {
        // ignore
      }
      try {
        voice.secondarySrc?.stop();
      } catch {
        // ignore
      }
      try {
        voice.voiceGain.disconnect();
      } catch {
        // ignore
      }
    }, 180);
  }

  private playWaterSplash(pan: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || this.muted) return;
    const buf = this.buffers.get('splash');
    if (!buf) return;
    const now = ctx.currentTime;
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -0.85, 0.85);
    const g = ctx.createGain();
    g.gain.value = 0.65;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(g);
    g.connect(p);
    p.connect(master);
    src.start(now);
  }

  private playFractureCrunch(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    const noise = this.noiseBuffer;
    if (!ctx || !master || !noise || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCrackAtMs < 85) return;
    this.lastCrackAtMs = nowMs;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    src.connect(lp);
    lp.connect(g);
    g.connect(master);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.26);
  }

  private playTollChime(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const notes: [number, number][] = [
      [880, 0.05],
      [1318.5, 0.036],
    ];
    for (const [freq, amp] of notes) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      o.connect(g);
      g.connect(master);
      o.start(now);
      o.stop(now + 0.18);
    }
  }

  update(world: BridgeWorld, paused: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (world.mode !== this.prevMode) {
      this.prevMode = world.mode;
      this.prevBrokenCount = world.brokenMemberCount + world.brokenDeckElemCount;
      this.prevSplashCount = world.splashes.length;
      this.prevTollsEarned = world.tollsEarned;
      if (world.mode === 'build') {
        this.stopAll();
        return;
      }
    }

    if (paused || world.mode !== 'test' || this.muted) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.05);
      if (paused || world.mode !== 'test') return;
    } else {
      this.masterGain.gain.setTargetAtTime(this.getTargetMasterGain(), now, 0.06);
    }

    const halfSpan = 0.5 * world.level.span;
    const visL = world.visibleLeftWorldX ?? -halfSpan - 10;
    const visR = world.visibleRightWorldX ?? halfSpan + 10;
    const visMid = 0.5 * (visL + visR);
    const visHalf = Math.max(1, 0.5 * (visR - visL));

    // One-shot physics SFX via state diffing
    const totalBroken = world.brokenMemberCount + world.brokenDeckElemCount;
    if (totalBroken > this.prevBrokenCount) {
      this.playFractureCrunch();
    }
    this.prevBrokenCount = totalBroken;

    if (world.splashes.length > this.prevSplashCount) {
      const latest = world.splashes[world.splashes.length - 1];
      this.playWaterSplash(latest ? (latest.x - visMid) / visHalf : 0);
    }
    this.prevSplashCount = world.splashes.length;

    if (world.tollsEarned > this.prevTollsEarned) {
      this.playTollChime();
    }
    this.prevTollsEarned = world.tollsEarned;

    // Reconcile active real-sample vehicle voices with exact viewport fade-in / fade-out
    const aliveIds = new Set<number>();

    for (const v of world.vehicles) {
      if (v.crashed) continue;

      const vLeft = v.x - v.spec.length * 0.5;
      const vRight = v.x + v.spec.length * 0.5;

      // Smooth fade-in entering left edge & complete fade-out to 0.0 exiting right edge
      const inLeftFade = clamp((vRight - (visL - 3.0)) / 4.5, 0, 1);
      const inRightFade = clamp((visR + 1.5 - vLeft) / 5.5, 0, 1);
      const linearProx = Math.min(inLeftFade, inRightFade);
      const prox = linearProx * linearProx;

      // Destroy immediately once completely faded past the viewport
      if (prox <= 0.002 && (v.passed || vLeft > visR + 1.5)) {
        continue;
      }
      // Don't start voices way off-screen left before entering fade zone
      if (prox <= 0.002 && !this.voices.has(v.id)) {
        continue;
      }

      aliveIds.add(v.id);

      let voice = this.voices.get(v.id);
      if (!voice) {
        const created = this.createVoice(v);
        if (!created) continue;
        voice = created;
        this.voices.set(v.id, voice);
      }

      const pan = clamp((v.x - visMid) / visHalf, -0.85, 0.85);
      const doppler = 1 - 0.025 * Math.tanh(v.x / 12);
      const speedNorm = clamp(Math.abs(v.vx) / Math.max(1, v.spec.speed), 0, 1.3);

      voice.panner.pan.setTargetAtTime(pan, now, 0.05);
      voice.voiceGain.gain.setTargetAtTime(prox, now, 0.055);
      voice.primarySrc.playbackRate.setTargetAtTime(
        voice.cfg.baseRate * (0.86 + 0.22 * speedNorm) * doppler,
        now,
        0.06
      );
      if (voice.secondarySrc && voice.cfg.secondary) {
        voice.secondarySrc.playbackRate.setTargetAtTime(
          voice.cfg.secondary.baseRate * doppler,
          now,
          0.06
        );
      }
    }

    for (const [id, voice] of this.voices.entries()) {
      if (!aliveIds.has(id)) {
        this.destroyVoice(voice);
        this.voices.delete(id);
      }
    }
  }

  stopAll(): void {
    for (const voice of this.voices.values()) {
      this.destroyVoice(voice);
    }
    this.voices.clear();
  }

  dispose(): void {
    this.stopAll();
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }
}
