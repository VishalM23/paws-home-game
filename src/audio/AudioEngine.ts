import type { AudioSettings, SurfaceType, ZoneId } from '../types/game';

interface ScheduledVoice {
  stopAt: number;
}

const PENTATONIC_SCALE_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
];

const ZONE_MELODIES: Record<ZoneId, number[]> = {
  backyard: [0, 2, 4, 2, 1, 2, 3, 2],
  park: [2, 3, 4, 5, 4, 3, 2, 0],
  market: [0, 1, 2, 4, 5, 4, 2, 1],
  courtyard: [0, 2, 3, 4, 5, 4, 3, 4],
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;

  private settings: AudioSettings = {
    masterMuted: false,
    bgmEnabled: true,
    sfxEnabled: true,
    volume: 0.72,
  };

  private bgmTimer = 0.25;
  private bgmStep = 0;
  private heartbeatTimer = 0;
  private purrCooldown = 0;
  private disposed = false;
  private readonly activeVoices: ScheduledVoice[] = [];

  public unlock(): void {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore resume rejection prior to direct gesture.
      });
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public setSettings(partial: Partial<AudioSettings>): void {
    this.settings = {
      ...this.settings,
      ...partial,
      volume: clamp(partial.volume ?? this.settings.volume, 0, 1),
    };
    this.applyGainSettings();
  }

  public playMeow(pitchScale = 1): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const dur = 0.34;
    const baseFreq = 520 * clamp(pitchScale, 0.65, 1.5);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseFreq * 0.88, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.24, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.78, now + dur);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(baseFreq * 0.88, now);
    sub.frequency.exponentialRampToValueAtTime(baseFreq * 1.24, now + 0.08);
    sub.frequency.exponentialRampToValueAtTime(baseFreq * 0.78, now + dur);

    // Parallel vocal formant filters for an expressive kitten "mew"
    const formant1 = ctx.createBiquadFilter();
    formant1.type = 'bandpass';
    formant1.frequency.setValueAtTime(920 * pitchScale, now);
    formant1.frequency.linearRampToValueAtTime(1250 * pitchScale, now + 0.1);
    formant1.frequency.linearRampToValueAtTime(780 * pitchScale, now + dur);
    formant1.Q.value = 3.2;

    const formant2 = ctx.createBiquadFilter();
    formant2.type = 'bandpass';
    formant2.frequency.setValueAtTime(1950 * pitchScale, now);
    formant2.frequency.linearRampToValueAtTime(2400 * pitchScale, now + 0.12);
    formant2.Q.value = 4.0;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.28, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.18, now + 0.18);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(formant1);
    osc.connect(formant2);
    sub.connect(formant1);
    formant1.connect(env);
    formant2.connect(env);
    env.connect(this.sfxGain);

    osc.start(now);
    sub.start(now);
    osc.stop(now + dur + 0.02);
    sub.stop(now + dur + 0.02);
  }

  public playMommyEcho(pan: number, distance: number): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const clampedPan = clamp(pan, -1, 1);
    const distNorm = clamp(distance / 135, 0, 1);

    // Warmer, gentler lower pitch than Mochi; two-note caring response ("mrr-ow")
    const baseFreq = 370;
    const dur = 0.52;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 0.92, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.84, now + dur);

    const harmonic = ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(baseFreq * 1.84, now);
    harmonic.frequency.exponentialRampToValueAtTime(baseFreq * 2.36, now + 0.14);
    harmonic.frequency.exponentialRampToValueAtTime(baseFreq * 1.68, now + dur);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(760, now);
    formant.frequency.linearRampToValueAtTime(980, now + 0.15);
    formant.frequency.linearRampToValueAtTime(640, now + dur);
    formant.Q.value = 2.4;

    // Distance low-pass attenuation
    const distanceFilter = ctx.createBiquadFilter();
    distanceFilter.type = 'lowpass';
    distanceFilter.frequency.value = lerp(2600, 620, distNorm);
    distanceFilter.Q.value = 0.7;

    const gainScale = lerp(0.28, 0.085, distNorm);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainScale, now + 0.08);
    env.gain.exponentialRampToValueAtTime(gainScale * 0.65, now + 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const panner = this.createStereoPanner(ctx, clampedPan);

    osc.connect(formant);
    harmonic.connect(formant);
    formant.connect(distanceFilter);
    distanceFilter.connect(env);
    if (panner) {
      env.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      env.connect(this.sfxGain);
    }

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + dur + 0.04);
    harmonic.stop(now + dur + 0.04);

    // Subtle soft echo repeat slightly softer and dimmer
    const echoDelay = 0.22;
    const echoEnv = ctx.createGain();
    echoEnv.gain.setValueAtTime(0.0001, now + echoDelay);
    echoEnv.gain.linearRampToValueAtTime(gainScale * 0.35, now + echoDelay + 0.05);
    echoEnv.gain.exponentialRampToValueAtTime(0.0001, now + echoDelay + 0.38);

    const echoOsc = ctx.createOscillator();
    echoOsc.type = 'sine';
    echoOsc.frequency.setValueAtTime(baseFreq * 0.95, now + echoDelay);
    echoOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + echoDelay + 0.1);
    echoOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.82, now + echoDelay + 0.38);

    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 780;

    echoOsc.connect(echoFilter);
    echoFilter.connect(echoEnv);
    if (panner) {
      echoEnv.connect(panner);
    } else {
      echoEnv.connect(this.sfxGain);
    }
    echoOsc.start(now + echoDelay);
    echoOsc.stop(now + echoDelay + 0.4);
  }

  public playPurr(duration = 1.4): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    if (this.purrCooldown > 0) return;

    const dur = clamp(duration, 0.3, 4.0);
    this.purrCooldown = Math.min(dur * 0.5, 0.6);

    const now = ctx.currentTime;
    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(56, now);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(112, now);

    // 26 Hz purr flutter LFO
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(26, now);

    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.09;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 1.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.14, now + 0.16);
    env.gain.setValueAtTime(0.14, Math.max(now + 0.2, now + dur - 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    lfo.connect(lfoDepth);
    lfoDepth.connect(env.gain);

    carrier.connect(lp);
    sub.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);

    carrier.start(now);
    sub.start(now);
    lfo.start(now);
    carrier.stop(now + dur + 0.04);
    sub.stop(now + dur + 0.04);
    lfo.stop(now + dur + 0.04);
  }

  public playPawTap(surface: SurfaceType): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;

    if (surface === 'grass' || surface === 'dirt') {
      this.playNoiseBurst(
        surface === 'grass' ? 2100 : 1200,
        'bandpass',
        0.055,
        surface === 'grass' ? 0.045 : 0.055,
        1.2
      );
      return;
    }

    if (surface === 'water') {
      this.playNoiseBurst(1600, 'bandpass', 0.09, 0.075, 1.5);
      const drop = ctx.createOscillator();
      drop.type = 'sine';
      drop.frequency.setValueAtTime(520 + Math.random() * 140, now);
      drop.frequency.exponentialRampToValueAtTime(880, now + 0.07);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.05, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      drop.connect(env);
      env.connect(this.sfxGain);
      drop.start(now);
      drop.stop(now + 0.09);
      return;
    }

    if (surface === 'fabric') {
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(165, now);
      thump.frequency.exponentialRampToValueAtTime(85, now + 0.06);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.07, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      thump.connect(env);
      env.connect(this.sfxGain);
      thump.start(now);
      thump.stop(now + 0.08);
      return;
    }

    // stone or wood
    const isWood = surface === 'wood';
    const osc = ctx.createOscillator();
    osc.type = isWood ? 'triangle' : 'sine';
    const fStart = isWood ? 260 + Math.random() * 35 : 420 + Math.random() * 70;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fStart * 0.48, now + 0.045);

    const env = ctx.createGain();
    env.gain.setValueAtTime(isWood ? 0.075 : 0.06, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playChime(
    kind: 'reward' | 'checkpoint' | 'treat' | 'gate' | 'reunion'
  ): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    let notes: number[];
    let step = 0.08;
    let dur = 0.42;
    let gain = 0.14;

    switch (kind) {
      case 'treat':
        notes = [587.33, 783.99, 987.77];
        step = 0.065;
        dur = 0.34;
        gain = 0.13;
        break;
      case 'checkpoint':
        notes = [523.25, 659.25, 783.99];
        step = 0.085;
        dur = 0.46;
        gain = 0.14;
        break;
      case 'gate':
        notes = [440, 554.37, 659.25, 880];
        step = 0.08;
        dur = 0.48;
        gain = 0.14;
        break;
      case 'reward':
        notes = [523.25, 659.25, 783.99, 1046.5];
        step = 0.075;
        dur = 0.52;
        gain = 0.15;
        break;
      case 'reunion':
        // Lush warm major-9th chord swell
        notes = [392.0, 493.88, 587.33, 659.25, 783.99, 987.77];
        step = 0.11;
        dur = 1.65;
        gain = 0.15;
        break;
    }

    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const start = now + idx * step;
      this.playBellTone(freq, start, dur, gain);
    });
  }

  public playHazardSfx(kind: 'spray' | 'grumble' | 'net' | 'splash'): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;

    if (kind === 'spray') {
      this.playNoiseBurst(3400, 'highpass', 0.24, 0.22, 0.9);
      this.playNoiseBurst(1900, 'bandpass', 0.22, 0.16, 1.4);
      return;
    }

    if (kind === 'splash') {
      this.playNoiseBurst(1200, 'bandpass', 0.34, 0.24, 0.8);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.25);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.18, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.3);
      return;
    }

    if (kind === 'net') {
      this.playNoiseBurst(1600, 'bandpass', 0.18, 0.18, 1.8);
      const snap = ctx.createOscillator();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(240, now);
      snap.frequency.exponentialRampToValueAtTime(75, now + 0.16);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.22, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      snap.connect(env);
      env.connect(this.sfxGain);
      snap.start(now);
      snap.stop(now + 0.2);
      return;
    }

    // grumble
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.linearRampToValueAtTime(105, now + 0.14);
    osc.frequency.linearRampToValueAtTime(88, now + 0.3);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.2, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public update(
    dt: number,
    zone: ZoneId,
    chaseIntensity: number,
    playing: boolean
  ): void {
    if (this.disposed) return;
    const safeDt = Math.max(0, Math.min(dt, 0.1));
    this.purrCooldown = Math.max(0, this.purrCooldown - safeDt);

    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') {
      return;
    }

    // 1. Subtle zone ambiance filter & gain
    this.updateAmbientBed(zone, playing);

    // 2. Chase heartbeat pulse when chased
    const clampedChase = clamp(chaseIntensity, 0, 1);
    if (playing && clampedChase > 0.05 && this.canPlaySfx()) {
      this.heartbeatTimer -= safeDt;
      if (this.heartbeatTimer <= 0) {
        const beatInterval = lerp(0.75, 0.42, clampedChase);
        this.heartbeatTimer = beatInterval;
        this.playHeartbeatPulse(0.08 + clampedChase * 0.12);
      }
    } else {
      this.heartbeatTimer = 0.05;
    }

    // 3. Toggleable cozy kalimba / music-box BGM
    if (playing && this.settings.bgmEnabled && !this.settings.masterMuted) {
      this.bgmTimer -= safeDt;
      if (this.bgmTimer <= 0) {
        const tempo = clampedChase > 0.2 ? 0.36 : 0.56;
        this.bgmTimer = tempo;
        const pattern = ZONE_MELODIES[zone] ?? ZONE_MELODIES.backyard;
        const noteIdx = pattern[this.bgmStep % pattern.length];
        const freq = PENTATONIC_SCALE_HZ[noteIdx] * (zone === 'courtyard' ? 1 : 0.75);
        this.playKalimbaNote(freq, ctx.currentTime);
        if (this.bgmStep % 4 === 0) {
          this.playKalimbaNote(freq * 0.5, ctx.currentTime, 0.045);
        }
        this.bgmStep = (this.bgmStep + 1) % 64;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.ambientSource?.stop();
    } catch {
      // Ignore already stopped ambient source.
    }
    this.ambientSource?.disconnect();
    this.ambientSource = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {
        // Ignore close errors.
      });
      this.ctx = null;
    }
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.ambientFilter = null;
    this.ambientGain = null;
    this.noiseBuffer = null;
    this.activeVoices.length = 0;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.bgmGain = ctx.createGain();
      this.sfxGain = ctx.createGain();

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(ctx);
      this.setupAmbientBed(ctx);
      this.applyGainSettings();
      return ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupAmbientBed(ctx: AudioContext): void {
    if (!this.noiseBuffer || !this.bgmGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.65;

    const gain = ctx.createGain();
    gain.gain.value = 0.0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain);
    src.start();

    this.ambientSource = src;
    this.ambientFilter = filter;
    this.ambientGain = gain;
  }

  private updateAmbientBed(zone: ZoneId, playing: boolean): void {
    if (!this.ctx || !this.ambientFilter || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const targetFreq =
      zone === 'backyard'
        ? 440
        : zone === 'park'
          ? 560
          : zone === 'market'
            ? 340
            : 490;
    const targetGain =
      playing && !this.settings.masterMuted ? 0.025 : 0.0;

    this.ambientFilter.frequency.setTargetAtTime(targetFreq, now, 0.4);
    this.ambientGain.gain.setTargetAtTime(targetGain, now, 0.25);
  }

  private applyGainSettings(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const master = this.settings.masterMuted ? 0 : this.settings.volume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.03);
    this.bgmGain.gain.setTargetAtTime(
      this.settings.bgmEnabled ? 0.68 : 0,
      now,
      0.04
    );
    this.sfxGain.gain.setTargetAtTime(
      this.settings.sfxEnabled ? 1.0 : 0,
      now,
      0.04
    );
  }

  private canPlaySfx(): boolean {
    return (
      !this.disposed &&
      !this.settings.masterMuted &&
      this.settings.sfxEnabled
    );
  }

  private createStereoPanner(
    ctx: AudioContext,
    pan: number
  ): StereoPannerNode | null {
    if (typeof ctx.createStereoPanner === 'function') {
      const node = ctx.createStereoPanner();
      node.pan.value = clamp(pan, -1, 1);
      return node;
    }
    return null;
  }

  private playKalimbaNote(freq: number, startTime: number, level = 0.075): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const overtone = this.ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, startTime);

    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, startTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(level, startTime + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.72);

    osc.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(this.bgmGain);

    osc.start(startTime);
    overtone.start(startTime);
    osc.stop(startTime + 0.75);
    overtone.stop(startTime + 0.2);
  }

  private playBellTone(
    freq: number,
    startTime: number,
    dur: number,
    gainVal: number
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const shimmer = this.ctx.createOscillator();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(freq * 2, startTime);

    const shimmerGain = this.ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.22, startTime);
    shimmerGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur * 0.45);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gainVal, startTime + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(env);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(env);
    env.connect(this.sfxGain);

    osc.start(startTime);
    shimmer.start(startTime);
    osc.stop(startTime + dur + 0.04);
    shimmer.stop(startTime + dur * 0.5 + 0.02);
  }

  private playHeartbeatPulse(level: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const playThump = (offset: number, amp: number, pitch: number) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch, now + offset);
      osc.frequency.exponentialRampToValueAtTime(38, now + offset + 0.11);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now + offset);
      env.gain.linearRampToValueAtTime(amp, now + offset + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);

      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    };

    playThump(0, level, 84);
    playThump(0.14, level * 0.72, 74);
  }

  private playNoiseBurst(
    freq: number,
    filterType: BiquadFilterType,
    duration: number,
    gainVal: number,
    q = 1.0
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.value = q;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    src.start(now, Math.random() * 0.5);
    src.stop(now + duration + 0.02);
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
