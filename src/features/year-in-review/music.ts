// An original lo-fi loop for Year in review, played by the browser itself
// with the Web Audio API: soft electric-piano chords, a round bass, a dusty
// kick, snare and hats, a sparse melody, and a little vinyl crackle. No audio
// files and no third party: every sound is an oscillator or filtered noise,
// so it loads nothing and the CSP stays as it is.
//
// Browsers only start sound after a tap, so start() is called from one.

const BPM = 78;
const STEP = 60 / BPM / 4; // a sixteenth note, in seconds
const SWING = 0.18; // off-beat sixteenths land a little late
const LOOKAHEAD = 0.15; // seconds of music scheduled ahead of the clock
const VOLUME = 0.42;

// Four bars, one chord each: Fmaj9, Em7, Dm9, Cmaj9 (MIDI note numbers).
const CHORDS = [
  { keys: [53, 57, 60, 64, 67], bass: 41 },
  { keys: [52, 55, 59, 62], bass: 40 },
  { keys: [50, 53, 57, 60, 64], bass: 38 },
  { keys: [48, 52, 55, 59, 62], bass: 36 },
];
// A pentatonic melody, a note on some sixteenths of an eight-bar phrase.
const MELODY: (number | null)[][] = [
  [76, null, null, null, null, null, 74, null, 72, null, null, null, null, null, null, null],
  [null, null, null, null, 71, null, null, null, 74, null, 76, null, null, null, null, null],
  [77, null, null, null, null, null, 76, null, null, null, 74, null, 72, null, null, null],
  [null, null, null, null, null, null, null, null, 67, null, 69, null, 72, null, null, null],
  [76, null, null, null, 79, null, null, null, 76, null, null, null, 74, null, null, null],
  [null, null, 72, null, null, null, 74, null, null, null, null, null, 71, null, null, null],
  [74, null, null, null, null, null, 72, null, 69, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
];
const KICK = [0, 7, 10];
const SNARE = [4, 12];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

type AudioContextClass = typeof AudioContext;

function audioContextClass(): AudioContextClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextClass; webkitAudioContext?: AudioContextClass };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function canPlayMusic(): boolean {
  return audioContextClass() !== null;
}

export class LofiMusic {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private keysBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private wobble: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextAt = 0;
  private muted = false;

  // Returns false where the browser cannot play sound (tests, very old browsers).
  start(muted: boolean): boolean {
    const Ctx = audioContextClass();
    if (!Ctx) return false;
    this.muted = muted;
    if (!this.ctx) this.build(new Ctx());
    const ctx = this.ctx as AudioContext;
    void ctx.resume();
    this.fadeTo(muted ? 0 : VOLUME, 2);
    if (!this.timer) {
      this.step = 0;
      this.nextAt = ctx.currentTime + 0.1;
      this.timer = setInterval(() => this.schedule(), 25);
    }
    return true;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (!this.ctx) return;
    if (!muted) void this.ctx.resume();
    this.fadeTo(muted ? 0 : VOLUME, 0.4);
  }

  // Hidden tab: stop the clock so nothing piles up; back again: carry on.
  setHidden(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else if (!this.muted) void this.ctx.resume();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const ctx = this.ctx;
    if (!ctx) return;
    this.fadeTo(0, 0.4);
    this.ctx = null;
    setTimeout(() => void ctx.close(), 500);
  }

  private fadeTo(level: number, seconds: number) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const gain = this.master.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(level, now + seconds);
  }

  private build(ctx: AudioContext) {
    this.ctx = ctx;
    // Master: a gentle low-pass for the "tape" warmth, then a soft compressor.
    const master = ctx.createGain();
    master.gain.value = 0;
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.value = 4200;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18;
    glue.ratio.value = 3;
    master.connect(warmth).connect(glue).connect(ctx.destination);
    this.master = master;

    // Keys go through their own darker filter, with a slow pitch wobble.
    const keysBus = ctx.createGain();
    keysBus.gain.value = 0.5;
    const keysTone = ctx.createBiquadFilter();
    keysTone.type = 'lowpass';
    keysTone.frequency.value = 1700;
    keysBus.connect(keysTone).connect(master);
    this.keysBus = keysBus;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.35;
    const wobble = ctx.createGain();
    wobble.gain.value = 6; // cents
    lfo.connect(wobble);
    lfo.start();
    this.wobble = wobble;

    // One second of white noise, reused by every drum and the crackle.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 2026;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 0; i < data.length; i++) data[i] = rand();
    this.noise = noise;

    // Vinyl: a quiet hiss, and sparse pops, looping under everything.
    const vinyl = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const v = vinyl.getChannelData(0);
    for (let i = 0; i < v.length; i++) {
      const pop = rand() > 0.9996 ? rand() * 0.6 : 0;
      v[i] = rand() * 0.012 + pop;
    }
    const crackle = ctx.createBufferSource();
    crackle.buffer = vinyl;
    crackle.loop = true;
    const vinylTone = ctx.createBiquadFilter();
    vinylTone.type = 'bandpass';
    vinylTone.frequency.value = 2500;
    vinylTone.Q.value = 0.6;
    crackle.connect(vinylTone).connect(master);
    crackle.start();
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx) return;
    while (this.nextAt < ctx.currentTime + LOOKAHEAD) {
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16);
      const t = this.nextAt + (s % 2 === 1 ? STEP * SWING : 0);
      this.playStep(t, s, bar);
      this.step++;
      this.nextAt += STEP;
    }
  }

  private playStep(t: number, s: number, bar: number) {
    const chord = CHORDS[bar % CHORDS.length] as (typeof CHORDS)[number];
    // Chords on the one, a softer re-strike on the "and" of three.
    if (s === 0) chord.keys.forEach((n, i) => this.keys(t + i * 0.012, hz(n), 0.11, STEP * 9));
    if (s === 10) chord.keys.slice(1).forEach((n, i) => this.keys(t + i * 0.01, hz(n), 0.06, STEP * 5));
    if (s === 0 || s === 7 || s === 10) this.bass(t, hz(chord.bass), s === 0 ? STEP * 6 : STEP * 2.5);
    const note = bar >= 4 ? (MELODY[bar % MELODY.length]?.[s] ?? null) : null; // the melody joins on bar five
    if (note) this.lead(t, hz(note));
    if (KICK.includes(s)) this.kick(t, s === 0 ? 0.9 : 0.6);
    if (SNARE.includes(s)) this.snare(t);
    if (s % 2 === 0) this.hat(t, s % 4 === 2 ? 0.05 : 0.03);
  }

  private keys(t: number, freq: number, level: number, length: number) {
    const ctx = this.ctx as AudioContext;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.015);
    env.gain.exponentialRampToValueAtTime(level * 0.35, t + 0.4);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    env.connect(this.keysBus as GainNode);
    for (const [type, detune] of [['sine', 0], ['triangle', 5]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const wobble = this.wobble as GainNode;
      wobble.connect(osc.detune);
      osc.onended = () => {
        try {
          wobble.disconnect(osc.detune);
        } catch {
          // the context has already closed
        }
      };
      osc.connect(env);
      osc.start(t);
      osc.stop(t + length + 0.05);
    }
  }

  private bass(t: number, freq: number, length: number) {
    const ctx = this.ctx as AudioContext;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.32, t + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(this.master as GainNode);
    osc.start(t);
    osc.stop(t + length + 0.05);
  }

  private lead(t: number, freq: number) {
    const ctx = this.ctx as AudioContext;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.05, t + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, t + STEP * 5);
    osc.connect(env).connect(this.keysBus as GainNode);
    osc.start(t);
    osc.stop(t + STEP * 5 + 0.05);
  }

  private kick(t: number, level: number) {
    const ctx = this.ctx as AudioContext;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const env = ctx.createGain();
    env.gain.setValueAtTime(level, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    osc.connect(env).connect(this.master as GainNode);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  private snare(t: number) {
    const ctx = this.ctx as AudioContext;
    const src = this.noiseAt(t, 0.25);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1600;
    band.Q.value = 0.7;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.22, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    src.connect(band).connect(env).connect(this.master as GainNode);
  }

  private hat(t: number, level: number) {
    const ctx = this.ctx as AudioContext;
    const src = this.noiseAt(t, 0.06);
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 7000;
    const env = ctx.createGain();
    env.gain.setValueAtTime(level, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(high).connect(env).connect(this.master as GainNode);
  }

  private noiseAt(t: number, length: number): AudioBufferSourceNode {
    const ctx = this.ctx as AudioContext;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    // A different slice each time, so no two hits sound identical.
    src.start(t, (t * 7.3) % 0.9, length);
    return src;
  }
}
