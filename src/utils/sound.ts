// Procedural Web Audio API sound effects & dynamic background music for RED SHAFT: PRIMUS
// 100% procedural (zero external audio files) — crisp footsteps, layered battle SFX, loot chimes & adaptive BGM.
import type { MapMusicTheme } from '../engine/roadNetwork';

export type { MapMusicTheme };

export type FootstepSurface = 'gravel' | 'metal' | 'cave';
export type MusicMode = 'none' | 'explore' | 'cave' | 'battle';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Fallback Mars exploration theme (used when a map has no AI-generated theme). */
const DEFAULT_MUSIC_THEME: MapMusicTheme = {
  bpm: 88,
  keyRoot: 38, // D2
  scale: [0, 2, 3, 5, 7, 9, 10], // D Dorian
  chords: [
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // BbMaj7
    [48, 55, 60, 64], // C
    [45, 52, 57, 60], // Am
  ],
  bassRoots: [38, 34, 36, 33],
  arpPattern: [0, -1, 2, -1, 3, -1, 1, 2, -1, 3, -1, 2, 0, -1, 1, -1],
  mood: 'Atmospheric Mars sci-fi exploration',
};

const clampInt = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, n));
};

/** Coerce an arbitrary (AI-generated) object into a safe MapMusicTheme. */
export function normalizeMusicTheme(raw: unknown): MapMusicTheme {
  const r = (raw ?? {}) as Partial<MapMusicTheme>;
  const scale =
    Array.isArray(r.scale) && r.scale.length >= 5
      ? r.scale.slice(0, 8).map((n) => clampInt(n, 0, 16, 0))
      : DEFAULT_MUSIC_THEME.scale;
  const chordLen = 4;
  const chords =
    Array.isArray(r.chords) && r.chords.length >= 2
      ? r.chords
          .slice(0, 6)
          .map((ch) =>
            Array.isArray(ch) && ch.length >= 3
              ? ch.slice(0, 4).map((n) => clampInt(n, 30, 84, 50))
              : DEFAULT_MUSIC_THEME.chords[0]
          )
      : DEFAULT_MUSIC_THEME.chords;
  const bassRoots =
    Array.isArray(r.bassRoots) && r.bassRoots.length >= 2
      ? r.bassRoots.slice(0, 6).map((n) => clampInt(n, 24, 50, 36))
      : DEFAULT_MUSIC_THEME.bassRoots;
  const arpPattern =
    Array.isArray(r.arpPattern) && r.arpPattern.length >= 8
      ? r.arpPattern.slice(0, 16).map((n) => clampInt(n, -1, 7, -1))
      : DEFAULT_MUSIC_THEME.arpPattern;

  return {
    bpm: clampInt(r.bpm, 60, 160, DEFAULT_MUSIC_THEME.bpm),
    keyRoot: clampInt(r.keyRoot, 24, 50, DEFAULT_MUSIC_THEME.keyRoot),
    scale,
    chords,
    bassRoots,
    arpPattern,
    mood: typeof r.mood === 'string' ? r.mood.slice(0, 120) : DEFAULT_MUSIC_THEME.mood,
  };
}

class RetroAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public enabled = true;
  public musicEnabled = true;
  /** Active per-map music theme (AI-generated); falls back to the default Mars theme. */
  private activeTheme: MapMusicTheme = DEFAULT_MUSIC_THEME;

  private musicMode: MusicMode = 'none';
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepCounter = 0;
  private unlockBound = false;

  constructor() {
    this.bindGestureUnlock();
  }

  private bindGestureUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const onFirstGesture = () => {
      this.unlock();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.85, ctx.currentTime);

      const sfx = ctx.createGain();
      sfx.gain.setValueAtTime(this.enabled ? 1.0 : 0.0, ctx.currentTime);

      const music = ctx.createGain();
      music.gain.setValueAtTime(this.enabled && this.musicEnabled ? 0.34 : 0.0, ctx.currentTime);

      sfx.connect(compressor);
      music.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);

      this.masterGain = master;
      this.sfxBus = sfx;
      this.musicBus = music;

      // Pre-build 1.5s white noise buffer reused by footsteps, explosions, slashes, and drums
      const sampleCount = Math.floor(ctx.sampleRate * 1.5);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const ch = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    this.syncBusGains();
    if (this.musicMode !== 'none' && this.enabled && this.musicEnabled) {
      this.startScheduler();
    }
  }

  private syncBusGains() {
    if (!this.ctx || !this.sfxBus || !this.musicBus) return;
    const now = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(this.enabled ? 1.0 : 0.0001, now, 0.03);
    const targetMusic =
      this.enabled && this.musicEnabled && this.musicMode !== 'none'
        ? this.musicMode === 'battle'
          ? 0.32
          : this.musicMode === 'cave'
          ? 0.28
          : 0.30
        : 0.0001;
    this.musicBus.gain.setTargetAtTime(targetMusic, now, 0.14);
  }

  public setSfxEnabled(on: boolean) {
    this.enabled = on;
    this.syncBusGains();
    if (!on) {
      this.stopScheduler();
    } else if (this.musicEnabled && this.musicMode !== 'none') {
      this.unlock();
    }
  }

  public setMusicEnabled(on: boolean) {
    this.musicEnabled = on;
    this.syncBusGains();
    if (on && this.enabled && this.musicMode !== 'none') {
      this.unlock();
    } else {
      this.stopScheduler();
    }
  }

  /** Apply a per-map music theme (AI-generated). Re-starts the scheduler to pick up new BPM. */
  public setActiveMusicTheme(theme: MapMusicTheme | null | undefined) {
    this.activeTheme = normalizeMusicTheme(theme);
    this.stepCounter = 0;
    if (this.ctx) {
      this.nextStepTime = this.ctx.currentTime + 0.08;
    }
  }

  public setMusicMode(mode: MusicMode) {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.stepCounter = 0;
    if (this.ctx) {
      this.nextStepTime = this.ctx.currentTime + 0.08;
    }
    this.syncBusGains();
    if (mode === 'none') {
      this.stopScheduler();
    } else if (this.enabled && this.musicEnabled && this.ctx && this.ctx.state === 'running') {
      this.startScheduler();
    }
  }

  public getMusicMode(): MusicMode {
    return this.musicMode;
  }

  private startScheduler() {
    if (this.schedulerTimer !== null || typeof window === 'undefined') return;
    const ctx = this.ctx;
    if (!ctx) return;
    this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.06);
    this.schedulerTimer = window.setInterval(() => this.tickMusicScheduler(), 50);
  }

  private stopScheduler() {
    if (this.schedulerTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  // =========================================================================
  // LOW-LEVEL SYNTH HELPERS (SFX & MUSIC)
  // =========================================================================
  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    volume = 0.08,
    delay = 0,
    endFreq?: number
  ) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.012, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private playFilteredNoise(
    duration: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    q: number,
    volume: number,
    delay = 0,
    bus: 'sfx' | 'music' = 'sfx',
    absTime?: number
  ) {
    if (bus === 'sfx' && !this.enabled) return;
    const ctx = this.ensureContext();
    const targetBus = bus === 'sfx' ? this.sfxBus : this.musicBus;
    if (!ctx || !targetBus || !this.noiseBuffer) return;

    const start = absTime !== undefined ? absTime : ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const maxOffset = Math.max(0.01, this.noiseBuffer.duration - duration - 0.05);
    const offset = Math.random() * maxOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(Math.max(40, startFreq), start);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.008, duration * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(targetBus);

    src.start(start, offset, duration + 0.03);
  }

  private scheduleMusicNote(
    time: number,
    midi: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    filterCutoff: number,
    attack = 0.012
  ) {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(midiToFreq(midi), time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterCutoff, time);
    filter.Q.setValueAtTime(1.4, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + Math.min(attack, duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);

    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  // =========================================================================
  // ADAPTIVE PROCEDURAL BACKGROUND MUSIC SEQUENCER
  // =========================================================================
  private tickMusicScheduler() {
    if (!this.ctx || !this.enabled || !this.musicEnabled || this.musicMode === 'none') return;
    if (this.ctx.state !== 'running') return;

    const theme = this.activeTheme;
    const bpm =
      this.musicMode === 'battle'
        ? Math.round(theme.bpm * 1.45)
        : this.musicMode === 'cave'
        ? Math.round(theme.bpm * 0.84)
        : theme.bpm;
    const sixteenth = 60 / bpm / 4;
    const horizon = this.ctx.currentTime + 0.16;

    // Catch up cleanly if browser tab was backgrounded
    if (this.nextStepTime < this.ctx.currentTime - 0.3) {
      this.nextStepTime = this.ctx.currentTime + 0.04;
    }

    while (this.nextStepTime < horizon) {
      if (this.musicMode === 'battle') {
        this.scheduleBattleStep(this.stepCounter, this.nextStepTime, sixteenth);
      } else if (this.musicMode === 'cave') {
        this.scheduleCaveStep(this.stepCounter, this.nextStepTime, sixteenth);
      } else {
        this.scheduleExploreStep(this.stepCounter, this.nextStepTime, sixteenth);
      }
      this.nextStepTime += sixteenth;
      this.stepCounter = (this.stepCounter + 1) % 64;
    }
  }

  // Atmospheric per-map exploration track (chords/roots/arp from the active AI music theme)
  private scheduleExploreStep(step: number, time: number, stepLen: number) {
    const theme = this.activeTheme;
    const bar = Math.floor(step / 16) % theme.chords.length;
    const barStep = step % 16;
    const bassRoots = theme.bassRoots;
    const chords = theme.chords;
    const root = bassRoots[bar % bassRoots.length];
    const chord = chords[bar];

    // Warm atmospheric pad on beat 1 of each bar
    if (barStep === 0) {
      for (let i = 0; i < chord.length; i++) {
        this.scheduleMusicNote(time, chord[i], stepLen * 15.5, 'sawtooth', 0.042, 720, 0.28);
      }
    }

    // Gentle pulsing frontier synth bass
    if (barStep === 0 || barStep === 6 || barStep === 8 || barStep === 12) {
      const accent = barStep === 0 ? 0.14 : 0.095;
      this.scheduleMusicNote(time, root, stepLen * 2.2, 'triangle', accent, 420, 0.015);
    }

    // Cosmic Mars arpeggio / bell melody
    const arpPattern = theme.arpPattern;
    const arpIdx = arpPattern[barStep];
    if (arpIdx >= 0) {
      const note = chord[arpIdx % chord.length] + 12;
      this.scheduleMusicNote(time, note, stepLen * 2.4, 'sine', 0.085, 2200, 0.01);
      // Soft echo tail
      this.scheduleMusicNote(time + stepLen * 1.5, note, stepLen * 1.6, 'sine', 0.028, 1400, 0.01);
    }

    // Subtle dusty pulse percussion
    if (barStep === 0 || barStep === 10) {
      this.scheduleKick(time, 0.14, 95);
    }
    if (barStep % 4 === 2) {
      this.playFilteredNoise(0.032, 'highpass', 6200, 7500, 1.0, 0.024, 0, 'music', time);
    }
  }

  // Deep cavernous Mars underground ambient pulse
  private scheduleCaveStep(step: number, time: number, stepLen: number) {
    const bar = Math.floor(step / 16);
    const barStep = step % 16;
    const roots = [36, 36, 34, 31]; // C2, C2, Bb1, G1
    const bells = [72, 75, 79, 70, 67, 74];

    if (barStep === 0) {
      this.scheduleMusicNote(time, roots[bar], stepLen * 15.5, 'sine', 0.18, 260, 0.35);
      this.scheduleMusicNote(time, roots[bar] + 7, stepLen * 15.0, 'triangle', 0.055, 380, 0.4);
    }

    if (barStep === 4 || barStep === 11) {
      const bellNote = bells[(bar * 2 + (barStep === 11 ? 1 : 0)) % bells.length];
      this.scheduleMusicNote(time, bellNote, stepLen * 4.0, 'sine', 0.068, 1800, 0.015);
      this.scheduleMusicNote(time + stepLen * 2, bellNote, stepLen * 3.0, 'sine', 0.024, 1100, 0.02);
    }
  }

  // Energetic retro tactical RPG battle theme (128 BPM, D minor)
  private scheduleBattleStep(step: number, time: number, stepLen: number) {
    const bar = Math.floor(step / 16);
    const barStep = step % 16;

    // Driving 16th-note octave synth bassline
    const bassSeq = [
      // Bar 0: Dm
      38, 38, 50, 38, 38, 50, 38, 45, 38, 38, 50, 38, 41, 43, 45, 43,
      // Bar 1: Bb
      34, 34, 46, 34, 34, 46, 34, 41, 34, 34, 46, 34, 38, 41, 43, 41,
      // Bar 2: C
      36, 36, 48, 36, 36, 48, 36, 43, 36, 36, 48, 36, 40, 43, 45, 43,
      // Bar 3: A7 -> Dm turnaround
      33, 33, 45, 33, 37, 45, 37, 40, 33, 37, 40, 45, 43, 41, 40, 37,
    ];
    const bassNote = bassSeq[step];
    this.scheduleMusicNote(
      time,
      bassNote,
      stepLen * 0.85,
      'sawtooth',
      barStep % 4 === 0 ? 0.16 : 0.11,
      barStep % 2 === 0 ? 920 : 620,
      0.005
    );

    // Punchy tactical RPG lead riff
    const leadSeq: (number | null)[] = [
      // Bar 0
      62, null, 65, null, 69, null, 67, 65, 62, null, 65, 67, 69, null, 72, null,
      // Bar 1
      70, null, 69, null, 65, null, 62, null, 65, null, 67, 69, 70, null, 69, null,
      // Bar 2
      67, null, 72, null, 70, null, 67, 64, 67, null, 69, 70, 72, null, 74, null,
      // Bar 3
      73, null, 69, null, 64, null, 67, 69, 73, null, 76, null, 74, 73, 69, null,
    ];
    const lead = leadSeq[step];
    if (lead !== null) {
      this.scheduleMusicNote(time, lead, stepLen * 1.65, 'square', 0.088, 2400, 0.006);
    }

    // Power chord stabs on bar starts and offbeats
    if (barStep === 0 || barStep === 6 || barStep === 12) {
      const stabs = [
        [50, 57],
        [46, 53],
        [48, 55],
        [45, 52],
      ][bar];
      this.scheduleMusicNote(time, stabs[0], stepLen * 1.4, 'sawtooth', 0.06, 1300, 0.008);
      this.scheduleMusicNote(time, stabs[1], stepLen * 1.4, 'sawtooth', 0.055, 1300, 0.008);
    }

    // Drums: kick on 0, 6, 8, 14; snare on 4, 12; crisp 8th/16th hi-hats
    if (barStep === 0 || barStep === 8 || barStep === 10 || (bar === 3 && barStep === 14)) {
      this.scheduleKick(time, 0.24, 135);
    }
    if (barStep === 4 || barStep === 12) {
      this.scheduleSnare(time, 0.16);
    }
    if (barStep % 2 === 0 || barStep === 15) {
      this.playFilteredNoise(
        barStep % 4 === 2 ? 0.055 : 0.028,
        'highpass',
        6800,
        8400,
        1.1,
        barStep % 2 === 0 ? 0.052 : 0.032,
        0,
        'music',
        time
      );
    }
  }

  private scheduleKick(time: number, volume: number, startHz: number) {
    if (!this.ctx || !this.musicBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(34, time + 0.11);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  private scheduleSnare(time: number, volume: number) {
    if (!this.ctx || !this.musicBus) return;
    this.playFilteredNoise(0.11, 'bandpass', 1800, 950, 0.9, volume, 0, 'music', time);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(115, time + 0.06);
    gain.gain.setValueAtTime(volume * 0.55, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.08);
  }

  // =========================================================================
  // REALISTIC STRIDE-SYNCED FOOTSTEP SFX (SURFACE-AWARE)
  // =========================================================================
  public playFootstep(surface: FootstepSurface = 'gravel', stepIdx = 0) {
    if (!this.enabled) return;
    const alt = stepIdx % 2 === 0 ? 1.0 : 0.91;
    const jitter = 0.94 + Math.random() * 0.12;
    const pitch = alt * jitter;

    if (surface === 'metal') {
      // Colony concrete/metal deck boot clack (subtle & grounded)
      this.playTone(132 * pitch, 0.044, 'triangle', 0.045, 0, 56);
      this.playFilteredNoise(0.038, 'bandpass', 1120 * pitch, 620, 2.2, 0.048, 0);
      this.playFilteredNoise(0.022, 'highpass', 2500 * pitch, 1750, 1.0, 0.024, 0.008);
    } else if (surface === 'cave') {
      // Martian gravel + soft cavern echo slapback
      this.playTone(94 * pitch, 0.055, 'sine', 0.044, 0, 44);
      this.playFilteredNoise(0.072, 'bandpass', 1600 * pitch, 800, 1.4, 0.058, 0);
      // Cavern reflection
      this.playFilteredNoise(0.06, 'bandpass', 1050 * pitch, 580, 1.8, 0.022, 0.11);
    } else {
      // Martian regolith / red gravel boot crunch (gentle volume)
      this.playTone(90 * pitch, 0.05, 'sine', 0.042, 0, 42);
      this.playFilteredNoise(0.068, 'bandpass', 1850 * pitch, 880, 1.35, 0.062, 0);
      this.playFilteredNoise(0.045, 'bandpass', 3100 * pitch, 1550, 1.6, 0.028, 0.015);
    }
  }

  // =========================================================================
  // UI & GENERAL GAMEPLAY SFX
  // =========================================================================
  public playClick() {
    this.playTone(680, 0.042, 'square', 0.045, 0, 520);
  }

  public playStep() {
    this.playFootstep('gravel', Math.floor(Math.random() * 2));
  }

  public playScan() {
    this.playTone(320, 0.08, 'sine', 0.07, 0);
    this.playTone(480, 0.08, 'sine', 0.07, 0.08);
    this.playTone(680, 0.14, 'triangle', 0.08, 0.16);
  }

  public playCraft() {
    this.playTone(220, 0.07, 'sawtooth', 0.06, 0);
    this.playTone(330, 0.07, 'sawtooth', 0.06, 0.07);
    this.playTone(440, 0.09, 'square', 0.065, 0.14);
    this.playTone(660, 0.16, 'triangle', 0.08, 0.23);
  }

  public playRecharge() {
    this.playTone(260, 0.12, 'sine', 0.07, 0, 520);
    this.playTone(520, 0.18, 'triangle', 0.07, 0.12, 780);
  }

  public playWarning() {
    this.playTone(290, 0.13, 'sawtooth', 0.09, 0, 230);
    this.playTone(215, 0.19, 'sawtooth', 0.09, 0.14, 165);
  }

  // =========================================================================
  // RICH BATTLE SFX (PER WEAPON TYPE & COMBAT EVENT)
  // =========================================================================
  public playLaser(heavy = false) {
    if (heavy) {
      // Mars Pulse Rifle — deeper high-energy plasma blast
      this.playTone(760, 0.19, 'sawtooth', 0.13, 0, 125);
      this.playTone(380, 0.21, 'square', 0.09, 0.01, 72);
      this.playFilteredNoise(0.14, 'bandpass', 2600, 620, 2.0, 0.12, 0);
    } else {
      // Laser Pistol — crisp resonant retro sci-fi bolt
      this.playTone(1180, 0.14, 'sawtooth', 0.11, 0, 195);
      this.playTone(590, 0.12, 'triangle', 0.08, 0.01, 140);
      this.playFilteredNoise(0.08, 'highpass', 3200, 1100, 1.5, 0.07, 0);
    }
  }

  public playRocketLaunch() {
    this.playTone(185, 0.28, 'sawtooth', 0.11, 0, 74);
    this.playFilteredNoise(0.32, 'bandpass', 1400, 420, 1.1, 0.18, 0);
  }

  public playExplosion(large = true) {
    const dur = large ? 0.56 : 0.36;
    const vol = large ? 0.26 : 0.18;
    // Deep sub-bass shockwave
    this.playTone(large ? 115 : 140, dur * 0.72, 'sine', vol, 0, 24);
    this.playTone(large ? 82 : 95, dur * 0.5, 'sawtooth', vol * 0.45, 0, 28);
    // Lowpass booming debris roar
    this.playFilteredNoise(dur, 'lowpass', large ? 1350 : 1600, 140, 0.9, vol * 1.05, 0);
    // Crisp initial blast crack
    this.playFilteredNoise(0.08, 'highpass', 1800, 500, 1.0, vol * 0.7, 0);
  }

  public playSlash(electric = true) {
    // High-to-low air cut swoosh
    this.playFilteredNoise(0.17, 'bandpass', 3400, 480, 2.4, 0.16, 0);
    if (electric) {
      // Arc Electric Sword voltage crackle
      this.playTone(940, 0.13, 'sawtooth', 0.085, 0.02, 260);
      this.playTone(470, 0.16, 'square', 0.06, 0.04, 150);
    } else {
      // Unarmed EVA fist swing
      this.playTone(210, 0.09, 'triangle', 0.08, 0, 95);
    }
  }

  public playThrow() {
    this.playFilteredNoise(0.16, 'bandpass', 720, 1950, 1.8, 0.11, 0);
    this.playTone(260, 0.14, 'sine', 0.065, 0, 440);
  }

  public playHit(crit = false) {
    // Meaty physical impact thump + armor crunch
    this.playTone(crit ? 175 : 145, 0.13, 'sawtooth', crit ? 0.16 : 0.12, 0, 42);
    this.playFilteredNoise(0.1, 'bandpass', 1350, 360, 1.3, crit ? 0.17 : 0.12, 0);
    if (crit) {
      // High critical hit harmonic flash
      this.playTone(880, 0.09, 'triangle', 0.11, 0.02, 1320);
      this.playTone(1320, 0.14, 'sine', 0.09, 0.07, 1760);
    }
  }

  public playMiss() {
    this.playFilteredNoise(0.13, 'bandpass', 1450, 620, 2.2, 0.085, 0);
    this.playTone(340, 0.1, 'sine', 0.045, 0.02, 190);
  }

  public playDefend() {
    // Crisp EVA shield/guard lock-in stance
    this.playTone(260, 0.08, 'triangle', 0.09, 0, 390);
    this.playTone(520, 0.14, 'sine', 0.08, 0.05, 660);
    this.playFilteredNoise(0.05, 'bandpass', 2100, 1200, 2.5, 0.06, 0);
  }

  public playBlock() {
    // Metallic guard clang + energy deflection ring
    this.playTone(740, 0.14, 'triangle', 0.14, 0, 420);
    this.playTone(1180, 0.18, 'sine', 0.1, 0.01, 880);
    this.playFilteredNoise(0.11, 'bandpass', 2900, 950, 2.2, 0.15, 0);
  }

  public playDodge() {
    // Snappy side-jump air swoop + soft landing tap
    this.playFilteredNoise(0.16, 'bandpass', 850, 2400, 1.8, 0.12, 0);
    this.playTone(280, 0.12, 'sine', 0.07, 0, 520);
    this.playTone(110, 0.05, 'sine', 0.05, 0.24, 52);
  }

  public playEnemyDown() {
    this.playTone(320, 0.18, 'sawtooth', 0.11, 0, 92);
    this.playTone(180, 0.28, 'triangle', 0.12, 0.1, 42);
    this.playFilteredNoise(0.22, 'lowpass', 950, 180, 1.1, 0.13, 0.06);
  }

  public playHeal() {
    this.playTone(440, 0.11, 'sine', 0.085, 0);
    this.playTone(554.37, 0.11, 'sine', 0.085, 0.08);
    this.playTone(659.25, 0.13, 'triangle', 0.09, 0.16);
    this.playTone(880, 0.24, 'sine', 0.1, 0.24);
  }

  public playTurnStart(isEnemy = false) {
    if (isEnemy) {
      this.playTone(280, 0.06, 'triangle', 0.045, 0, 220);
    } else {
      this.playTone(520, 0.055, 'triangle', 0.055, 0);
      this.playTone(720, 0.08, 'sine', 0.055, 0.055);
    }
  }

  // =========================================================================
  // PHYSICAL LOOT DROP & PICKUP SFX
  // =========================================================================
  public playLootDrop(isWeapon = false) {
    const jitter = 0.92 + Math.random() * 0.16;
    if (isWeapon) {
      // Metallic weapon clatter on Mars dirt
      this.playTone(390 * jitter, 0.075, 'triangle', 0.085, 0, 180);
      this.playFilteredNoise(0.065, 'bandpass', 2200 * jitter, 900, 2.5, 0.09, 0);
    } else {
      // Credit coin metallic clink
      this.playTone(1680 * jitter, 0.065, 'sine', 0.06, 0, 1340 * jitter);
      this.playTone(2520 * jitter, 0.05, 'triangle', 0.04, 0.015);
    }
  }

  public playCoinPickup() {
    this.playTone(987.77, 0.075, 'triangle', 0.1, 0); // B5
    this.playTone(1318.51, 0.16, 'sine', 0.11, 0.065); // E6
    this.playTone(1975.53, 0.11, 'sine', 0.055, 0.1); // B6 sparkle
  }

  public playWeaponPickup() {
    // Crisp metallic equip latch + heroic pickup triad
    this.playFilteredNoise(0.045, 'bandpass', 2400, 1200, 2.2, 0.08, 0);
    this.playTone(392, 0.085, 'square', 0.075, 0.02); // G4
    this.playTone(523.25, 0.095, 'triangle', 0.09, 0.09); // C5
    this.playTone(659.25, 0.11, 'triangle', 0.095, 0.16); // E5
    this.playTone(783.99, 0.22, 'sine', 0.1, 0.23); // G5
  }

  public playVictory() {
    // Briefly duck battle music for triumphant victory fanfare
    if (this.ctx && this.musicBus) {
      const now = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(0.04, now, 0.05);
      this.musicBus.gain.setTargetAtTime(
        this.enabled && this.musicEnabled && this.musicMode !== 'none' ? 0.28 : 0.0001,
        now + 1.35,
        0.25
      );
    }
    const notes = [
      { f: 523.25, t: 0, d: 0.11 },
      { f: 523.25, t: 0.12, d: 0.11 },
      { f: 523.25, t: 0.24, d: 0.11 },
      { f: 659.25, t: 0.36, d: 0.18 },
      { f: 587.33, t: 0.56, d: 0.14 },
      { f: 659.25, t: 0.72, d: 0.14 },
      { f: 783.99, t: 0.88, d: 0.36 },
    ];
    for (const n of notes) {
      this.playTone(n.f, n.d, 'triangle', 0.11, n.t);
      this.playTone(n.f * 0.5, n.d, 'sawtooth', 0.045, n.t);
    }
  }

  public playDefeat() {
    this.playTone(349.23, 0.2, 'sawtooth', 0.09, 0, 329.63);
    this.playTone(311.13, 0.22, 'sawtooth', 0.09, 0.22, 293.66);
    this.playTone(261.63, 0.42, 'triangle', 0.1, 0.46, 220);
  }

  public playThunder() {
    // Sharp electrostatic crack followed by deep rolling lowpass thunder rumble
    this.playFilteredNoise(0.18, 'bandpass', 1800, 320, 0.9, 0.18, 0);
    this.playFilteredNoise(1.45, 'lowpass', 240, 58, 0.85, 0.22, 0.09);
    this.playTone(72, 0.85, 'sawtooth', 0.09, 0.06, 34);
    this.playTone(54, 1.25, 'triangle', 0.1, 0.28, 28);
  }

  public playRoverBoard(entering: boolean) {
    if (entering) {
      // Hydraulic canopy latch + electric rover drive turbine spin-up
      this.playFilteredNoise(0.09, 'bandpass', 1400, 620, 2.0, 0.09, 0);
      this.playTone(135, 0.18, 'sawtooth', 0.08, 0.05, 290);
      this.playTone(260, 0.24, 'triangle', 0.075, 0.14, 440);
    } else {
      // Electric drive power-down + canopy release hiss
      this.playTone(360, 0.2, 'triangle', 0.075, 0, 130);
      this.playFilteredNoise(0.12, 'bandpass', 1650, 740, 1.8, 0.08, 0.08);
    }
  }

  public playRoverEnginePulse(speedRatio: number) {
    const s = Math.max(0.1, Math.min(1.4, speedRatio));
    this.playTone(62 + s * 68, 0.11, 'triangle', 0.032 + s * 0.018, 0, 58 + s * 62);
    this.playFilteredNoise(0.09, 'bandpass', 320 + s * 460, 240 + s * 320, 1.6, 0.025 + s * 0.02, 0);
  }

  // =========================================================================
  // EV ROVER DRIVE HUM (continuous electric-motor whine, pitch tracks speed)
  // =========================================================================
  private roverHumOsc: OscillatorNode | null = null;
  private roverHumSub: OscillatorNode | null = null;
  private roverHumGain: GainNode | null = null;
  private roverHumFilter: BiquadFilterNode | null = null;

  /** Start (or restart) the continuous EV drive hum. Safe to call every frame. */
  public startRoverHum() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.enabled) return;
    if (this.roverHumOsc) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(70, now);

    // Sub octave sine for body/weight
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(35, now);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.35, now);

    // Lowpass filter tames the sawtooth buzz into a smooth motor whine
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.Q.setValueAtTime(3.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.22);

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);

    osc.start(now);
    sub.start(now);

    this.roverHumOsc = osc;
    this.roverHumSub = sub;
    this.roverHumGain = gain;
    this.roverHumFilter = filter;
  }

  /** Update hum pitch/brightness from a 0..1.4 speed ratio. */
  public updateRoverHum(speedRatio: number) {
    if (!this.roverHumOsc || !this.roverHumSub || !this.roverHumGain || !this.roverHumFilter) return;
    const ctx = this.ctx;
    if (!ctx) return;
    const s = Math.max(0.0, Math.min(1.4, speedRatio));
    const now = ctx.currentTime;
    const tc = 0.06;

    // Motor whine rises with speed; sub octave tracks half.
    this.roverHumOsc.frequency.setTargetAtTime(72 + s * 150, now, tc);
    this.roverHumSub.frequency.setTargetAtTime(36 + s * 75, now, tc);
    // Brighter (louder, more open filter) as you go faster.
    this.roverHumFilter.frequency.setTargetAtTime(480 + s * 1100, now, tc);
    this.roverHumGain.gain.setTargetAtTime(0.038 + s * 0.03, now, tc);
  }

  /** Stop the EV drive hum (dismount / pause / scene teardown). */
  public stopRoverHum() {
    const ctx = this.ctx;
    const gain = this.roverHumGain;
    const osc = this.roverHumOsc;
    const sub = this.roverHumSub;
    this.roverHumOsc = null;
    this.roverHumSub = null;
    this.roverHumGain = null;
    this.roverHumFilter = null;
    if (!ctx || !gain || !osc || !sub) return;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.0001, now, 0.07);
    const end = now + 0.3;
    try {
      osc.stop(end);
      sub.stop(end);
    } catch {
      /* already stopped */
    }
    setTimeout(() => {
      try {
        osc.disconnect();
        sub.disconnect();
        gain.disconnect();
      } catch {
        /* ignore */
      }
    }, 400);
  }
}

export const soundFX = new RetroAudioEngine();

