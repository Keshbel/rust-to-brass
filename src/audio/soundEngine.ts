import { DirtType } from '../data/types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private grindSource: AudioBufferSourceNode | null = null;
  private grindFilter: BiquadFilterNode | null = null;
  private grindGain: GainNode | null = null;
  private grindToneOsc: OscillatorNode | null = null;
  private grindToneGain: GainNode | null = null;
  private muted = false;
  private lastPickupTime = 0;
  private lastDinkTime = 0;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.grindGain && this.ctx) {
      this.grindGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
    if (this.grindToneGain && this.ctx) {
      this.grindToneGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
      this.setupGrindLoop();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private setupGrindLoop(): void {
    if (!this.ctx || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1200;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    // Subtle metallic brush whine harmonic
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 260;

    const oscFilter = this.ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.value = 900;

    const oscGain = this.ctx.createGain();
    oscGain.gain.value = 0;

    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start();

    this.grindSource = src;
    this.grindFilter = filter;
    this.grindGain = gain;
    this.grindToneOsc = osc;
    this.grindToneGain = oscGain;
  }

  /**
   * Smoothly modulates the continuous grinding sound based on crust material.
   */
  updateGrind(
    active: boolean,
    dirtType: DirtType,
    heatingBolt: boolean,
    turbo = false,
    overdrive = false,
  ): void {
    if (!this.ctx || !this.grindGain || !this.grindFilter || !this.grindToneOsc || !this.grindToneGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.grindGain.gain.setTargetAtTime(0, now, 0.045);
      this.grindToneGain.gain.setTargetAtTime(0, now, 0.045);
      return;
    }

    let freq = 1400;
    let q = 1.2;
    let vol = 0.06;
    let toneFreq = 260;
    let toneVol = 0.012;

    if (heatingBolt) {
      freq = 3200;
      q = 3.2;
      vol = 0.095;
      toneFreq = 520;
      toneVol = 0.025;
    } else if (dirtType === DirtType.Armored) {
      freq = 2900;
      q = 4.2;
      vol = 0.088;
      toneFreq = 640;
      toneVol = 0.026;
    } else if (dirtType === DirtType.Dust) {
      freq = 2600;
      q = 0.7;
      vol = 0.048;
      toneFreq = 190;
      toneVol = 0.004;
    } else if (dirtType === DirtType.Rust) {
      freq = 1450;
      q = 1.8;
      vol = 0.082;
      toneFreq = 310;
      toneVol = 0.018;
    } else if (dirtType === DirtType.Tar) {
      freq = 640;
      q = 2.4;
      vol = 0.072;
      toneFreq = 145;
      toneVol = 0.014;
    } else {
      vol = 0.012;
      toneVol = 0.002;
    }

    if (turbo) {
      freq *= 1.25;
      toneFreq *= overdrive ? 1.55 : 1.28;
      vol *= 1.3;
      toneVol *= overdrive ? 1.8 : 1.35;
    }

    this.grindFilter.frequency.setTargetAtTime(freq, now, 0.04);
    this.grindFilter.Q.setTargetAtTime(q, now, 0.04);
    this.grindGain.gain.setTargetAtTime(vol, now, 0.03);
    this.grindToneOsc.frequency.setTargetAtTime(toneFreq, now, 0.05);
    this.grindToneGain.gain.setTargetAtTime(toneVol, now, 0.04);
  }

  /**
   * Metallic ricochet ping when weak brush scrapes Armored Scale.
   */
  playArmorDink(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastDinkTime < 0.14) return;
    this.lastDinkTime = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1750 + Math.random() * 280, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.07);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /**
   * Crisp steam vent shockwave when releasing Turbo in the Sweet Spot!
   */
  playVentBurst(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.18);
    og.gain.setValueAtTime(0.22, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.24);
  }

  /**
   * Descending steam sputter when tool overheats.
   */
  playOverheat(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.35);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  /**
   * Urgent brass two-tone ping when a Critical Valve starts counting down.
   */
  playCriticalAlert(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [660, 880].forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.1;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.11, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.15);
    });
  }

  /**
   * Satisfying metallic CLACK-CHIME when a gear breaks free and begins spinning.
   */
  playGearUnlock(chainIndex = 1): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 + Math.min(chainIndex, 10) * 0.06;

    // 1. Mechanical thunk
    const thunk = this.ctx.createOscillator();
    const thunkGain = this.ctx.createGain();
    thunk.type = 'triangle';
    thunk.frequency.setValueAtTime(165, now);
    thunk.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    thunkGain.gain.setValueAtTime(0.24, now);
    thunkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thunk.connect(thunkGain);
    thunkGain.connect(this.ctx.destination);
    thunk.start(now);
    thunk.stop(now + 0.14);

    // 2. Resonant brass bell partials
    const partials = [520, 780, 1180];
    partials.forEach((baseFreq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(baseFreq * pitchScale, now + 0.02);
      g.gain.setValueAtTime(0.11 / (i + 1), now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42 - i * 0.08);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + 0.02);
      osc.stop(now + 0.45);
    });
  }

  /**
   * Pressurized steam pop + hiss when a seized bolt explodes.
   */
  playBoltExplode(isChain = false): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Sub boom
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isChain ? 150 : 120, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    subG.gain.setValueAtTime(0.28, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(subG);
    subG.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.28);

    // Steam blast hiss
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.36);
    filter.Q.value = 0.9;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.4);
  }

  /**
   * Bright brass clink on shaving pickup.
   */
  playPickup(comboMult: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPickupTime < 0.045) return;
    this.lastPickupTime = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 920 + Math.min(comboMult, 5) * 120 + (Math.random() - 0.5) * 80;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.25, now + 0.07);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /**
   * Turquoise laser pulse sound.
   */
  playLaserRing(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.22);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  /**
   * Tactile mechanical switch click for upgrade tree & UI.
   */
  playUpgradeClick(success = true): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = success ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(success ? 540 : 180, now);
    osc.frequency.exponentialRampToValueAtTime(success ? 880 : 120, now + 0.08);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  dispose(): void {
    if (this.grindSource) {
      try {
        this.grindSource.stop();
      } catch {
        // ignore
      }
    }
    if (this.grindToneOsc) {
      try {
        this.grindToneOsc.stop();
      } catch {
        // ignore
      }
    }
  }
}
