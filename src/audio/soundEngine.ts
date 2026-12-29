/**
 * Procedural Web Audio API sound engine for Phone Lab & Crash 3D.
 * Zero external files — synthesizes touchscreen taps, retro arcade sounds,
 * throw collisions, glass shatter, press hum, torch hiss, taser arcs, and battery explosions.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterGain: GainNode | null = null;

  private pressOsc: OscillatorNode | null = null;
  private pressSubOsc: OscillatorNode | null = null;
  private pressGain: GainNode | null = null;

  private torchSource: AudioBufferSourceNode | null = null;
  private torchGain: GainNode | null = null;

  private hissSource: AudioBufferSourceNode | null = null;
  private hissFilter: BiquadFilterNode | null = null;
  private hissGain: GainNode | null = null;

  private fireSource: AudioBufferSourceNode | null = null;
  private fireGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.5);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = white * 0.78 + lastOut * 0.22;
      lastOut = data[i];
    }
    return buffer;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
    if (muted) {
      this.stopPressHum();
      this.stopTorch();
      this.stopThermalHiss();
      this.stopFireBed();
    }
  }

  public playScreenTap(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.03);
    g.gain.setValueAtTime(0.065, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  public playRetroBeep(kind: 'eat' | 'move' | 'over'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    if (kind === 'eat') {
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.setValueAtTime(780, t + 0.045);
      osc.frequency.setValueAtTime(1040, t + 0.09);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    } else if (kind === 'over') {
      osc.frequency.setValueAtTime(360, t);
      osc.frequency.exponentialRampToValueAtTime(95, t + 0.28);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.32);
    } else {
      osc.frequency.setValueAtTime(420, t);
      g.gain.setValueAtTime(0.025, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.03);
    }
  }

  public playCashChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.055);
      g.gain.setValueAtTime(0.055, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.16);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.18);
    });
  }

  public playThrowWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.8;
    bp.frequency.setValueAtTime(280, t);
    bp.frequency.exponentialRampToValueAtTime(1100, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.6, 0.24);
  }

  public playCollisionImpact(intensity = 1, isBrick = false, shatter = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const str = Math.min(1.4, Math.max(0.2, intensity));

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isBrick ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime((isBrick ? 135 : 92) + Math.random() * 28, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.14);
    g.gain.setValueAtTime(0.5 * str, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);

    if (shatter) {
      this.playGlassShatter(str * (isBrick ? 0.3 : 1.0));
    }
  }

  public playHammerHit(intensity = 1, isBrick = false, glassCrack = true): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = isBrick ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime((isBrick ? 140 : 95) + Math.random() * 35, t);
    osc.frequency.exponentialRampToValueAtTime(isBrick ? 42 : 28, t + 0.14);
    oscGain.gain.setValueAtTime(Math.min(0.65, 0.45 * intensity), t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);

    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = isBrick ? 'square' : 'triangle';
    ring.frequency.setValueAtTime(isBrick ? 620 + Math.random() * 140 : 1280 + Math.random() * 320, t);
    ring.frequency.exponentialRampToValueAtTime(isBrick ? 260 : 540, t + 0.08);
    ringGain.gain.setValueAtTime(isBrick ? 0.14 * intensity : 0.09 * intensity, t);
    ringGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    ring.connect(ringGain);
    ringGain.connect(this.masterGain);
    ring.start(t);
    ring.stop(t + 0.1);

    if (glassCrack) {
      this.playGlassShatter(intensity * (isBrick ? 0.32 : 0.95));
    }
  }

  public playGlassShatter(intensity = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2800 + Math.random() * 900, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(Math.min(0.45, 0.32 * intensity), t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18 + Math.random() * 0.1);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(t, Math.random() * 0.8, 0.3);

    const count = Math.floor(4 + Math.min(7, intensity * 6));
    for (let i = 0; i < count; i++) {
      const delay = 0.02 + Math.random() * 0.22;
      const pOsc = ctx.createOscillator();
      const pGain = ctx.createGain();
      pOsc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const f = 2900 + Math.random() * 4400;
      pOsc.frequency.setValueAtTime(f, t + delay);
      pOsc.frequency.exponentialRampToValueAtTime(f * 0.9, t + delay + 0.06);
      pGain.gain.setValueAtTime(0.042 * intensity * (1 - i / (count + 2)), t + delay);
      pGain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.075);
      pOsc.connect(pGain);
      pGain.connect(this.masterGain);
      pOsc.start(t + delay);
      pOsc.stop(t + delay + 0.085);
    }
  }

  public startPressHum(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.pressOsc) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(72, t);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(36, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.16);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    sub.start(t);

    this.pressOsc = osc;
    this.pressSubOsc = sub;
    this.pressGain = gain;
  }

  public setPressLoad(load: number): void {
    if (!this.ctx || !this.pressOsc || !this.pressSubOsc) return;
    const t = this.ctx.currentTime;
    const pitch = 72 + load * 44;
    this.pressOsc.frequency.setTargetAtTime(pitch, t, 0.05);
    this.pressSubOsc.frequency.setTargetAtTime(pitch * 0.5, t, 0.05);
  }

  public playPressCreak(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 14;
    bp.frequency.setValueAtTime(420 + Math.random() * 520, t);
    bp.frequency.exponentialRampToValueAtTime(190, t + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.5, 0.25);
  }

  public stopPressHum(): void {
    if (!this.pressOsc || !this.pressGain || !this.ctx) {
      this.pressOsc = null;
      this.pressSubOsc = null;
      this.pressGain = null;
      return;
    }
    const t = this.ctx.currentTime;
    const o1 = this.pressOsc;
    const o2 = this.pressSubOsc;
    const g = this.pressGain;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    try {
      o1.stop(t + 0.16);
      o2?.stop(t + 0.16);
    } catch {
      // ignore
    }
    this.pressOsc = null;
    this.pressSubOsc = null;
    this.pressGain = null;
  }

  public startTorch(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer || this.torchSource) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980, t);
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.28, t + 0.08);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);

    this.torchSource = src;
    this.torchGain = gain;
  }

  public stopTorch(): void {
    if (!this.torchSource || !this.torchGain || !this.ctx) {
      this.torchSource = null;
      this.torchGain = null;
      return;
    }
    const t = this.ctx.currentTime;
    const src = this.torchSource;
    const g = this.torchGain;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    try {
      src.stop(t + 0.14);
    } catch {
      // ignore
    }
    this.torchSource = null;
    this.torchGain = null;
  }

  public playTaserZap(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115 + Math.random() * 45, t);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'square';
    lfo.frequency.value = 52;
    lfoGain.gain.value = 85;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, t);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.16);
    lfo.stop(t + 0.16);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(this.masterGain);
    src.start(t, Math.random() * 1.1, 0.09);
  }

  public updateThermalHiss(active: boolean, intensity: number): void {
    if (!active || this.muted) {
      this.stopThermalHiss();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    if (!this.hissSource) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(2400, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      this.hissSource = src;
      this.hissFilter = filter;
      this.hissGain = gain;
    }
    this.hissGain?.gain.setTargetAtTime(Math.min(0.42, 0.08 + intensity * 0.34), t, 0.08);
    this.hissFilter?.frequency.setTargetAtTime(2200 + intensity * 2600, t, 0.08);
  }

  public stopThermalHiss(): void {
    if (!this.hissSource || !this.hissGain || !this.ctx) {
      this.hissSource = null;
      this.hissFilter = null;
      this.hissGain = null;
      return;
    }
    const t = this.ctx.currentTime;
    const src = this.hissSource;
    const g = this.hissGain;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    try {
      src.stop(t + 0.16);
    } catch {
      // ignore
    }
    this.hissSource = null;
    this.hissFilter = null;
    this.hissGain = null;
  }

  public playExplosion(): void {
    this.stopThermalHiss();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    const boom = ctx.createOscillator();
    const bGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(125, t);
    boom.frequency.exponentialRampToValueAtTime(22, t + 0.72);
    bGain.gain.setValueAtTime(0.95, t);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    boom.connect(bGain);
    bGain.connect(this.masterGain);
    boom.start(t);
    boom.stop(t + 0.9);

    const blast = ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 1.15);
    const blGain = ctx.createGain();
    blGain.gain.setValueAtTime(0.85, t);
    blGain.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    blast.connect(lp);
    lp.connect(blGain);
    blGain.connect(this.masterGain);
    blast.start(t, 0, 1.3);

    this.playGlassShatter(1.4);
    this.startFireBed();
  }

  public startFireBed(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer || this.fireSource) return;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, t);
    bp.Q.value = 0.65;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.25);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);

    this.fireSource = src;
    this.fireGain = gain;
  }

  public stopFireBed(): void {
    if (!this.fireSource || !this.fireGain || !this.ctx) {
      this.fireSource = null;
      this.fireGain = null;
      return;
    }
    const t = this.ctx.currentTime;
    const src = this.fireSource;
    const g = this.fireGain;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    try {
      src.stop(t + 0.22);
    } catch {
      // ignore
    }
    this.fireSource = null;
    this.fireGain = null;
  }

  public playResetChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const freqs = [440, 587.33, 880];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + idx * 0.045);
      g.gain.setValueAtTime(0.09, t + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.045 + 0.22);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t + idx * 0.045);
      osc.stop(t + idx * 0.045 + 0.24);
    });
  }

  public playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.045);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  public dispose(): void {
    this.stopPressHum();
    this.stopTorch();
    this.stopThermalHiss();
    this.stopFireBed();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
