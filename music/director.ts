// The music director: pure, deterministic, DOM-free (same discipline as the
// engine). It owns the musical clock, decides when a theme may change
// (bar boundaries only), shapes per-step note events from the theme patterns
// and smooths the procedural dynamics (intensity -> filter/ADSR/volume).
//
// Smooth theme flow is musical, not gain-based: the wasm chip mixes all SID
// instances at equal weight with one global filter/envelope, so transitions
// ride bar-quantized pattern swaps + ADSR release tails + a filter sweep
// over the switch bar (see Director.smoothParams).

import { STEPS, THEMES, type Lane, type ThemeDef, type ThemeId } from "./themes.ts";

export interface Mood {
  zone: ThemeId;
  /** 0..1 procedural dynamics driver (wave pressure, boss enrage, combo...). */
  intensity: number;
}

export interface NoteEvent {
  lane: Lane;
  pitch: number; // midi
  vel: number; // 1..127
  steps: number; // hold length in 16th steps
}

export interface ParamFrame {
  cutoff: number; // 0..1
  resonance: number; // 0..1
  volume: number; // 0..1
  attack: number; // 0..15 (SID envelope)
  release: number; // 0..15
}

export interface DirectorFrame {
  notes: NoteEvent[];
  params: ParamFrame;
  switched: ThemeId | null;
  theme: ThemeId;
  bar: number;
  step: number; // 0..15 within the active theme's bar
  stepAbs: number; // absolute 16th-step clock (monotonic across switches)
  transitionT: number; // 1 right after a switch, decays to 0 across the bar
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const clampi = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export class Director {
  private theme: ThemeDef = THEMES.menu;
  private pending: ThemeId | null = null;
  private pos = 0; // musical position in 16th steps (float)
  private lastStep = -1;
  private bar = 0;
  private transitionT = 0;
  private intensity = 0.4;
  private targetIntensity = 0.4;
  private params: ParamFrame;
  private rng: number;

  constructor(seed = 1) {
    this.rng = (seed >>> 0) || 1;
    this.params = this.rawParams(0.4);
  }

  setMood(m: Mood): void {
    this.targetIntensity = clamp01(m.intensity);
    this.pending = m.zone !== this.theme.id ? m.zone : null;
  }

  get themeId(): ThemeId {
    return this.theme.id;
  }

  /** Absolute 16th-step clock (monotonic across theme switches). */
  get stepAbs(): number {
    return this.lastStep;
  }

  /** Currently smoothed params (for visualizers). */
  get paramsNow(): ParamFrame {
    return { ...this.params };
  }

  /** Transition window progress: 1 right after a switch, 0 when settled. */
  get transition(): number {
    return this.transitionT;
  }

  /** Deterministic xorshift32 for fill/density gates. */
  private nextRand(): number {
    let x = this.rng;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5;
    x >>>= 0;
    this.rng = x;
    return x / 4294967296;
  }

  private rawParams(intensity: number): ParamFrame {
    const b = this.theme.base;
    const i = clamp01(intensity);
    return {
      cutoff: clamp01(b.cutoff + i * 0.3),
      resonance: clamp01(b.resonance + i * 0.35),
      volume: clamp01(b.volume + i * 0.25),
      attack: clampi(Math.round(b.attack * (1 - i * 0.5)), 0, 15),
      release: clampi(Math.round(b.release * (1 - i * 0.4)), 0, 15),
    };
  }

  private smoothParams(dt: number): void {
    const tgt = this.rawParams(this.intensity);
    // transition glue: sweep the shared filter up and back over the bar
    if (this.transitionT > 0) {
      const sweep = Math.sin(this.transitionT * Math.PI) * 0.25;
      tgt.cutoff = clamp01(tgt.cutoff + sweep);
      tgt.resonance = clamp01(tgt.resonance + sweep * 0.5);
    }
    const k = 1 - Math.exp(-dt * 6); // one-pole smoothing
    this.params = {
      cutoff: this.params.cutoff + (tgt.cutoff - this.params.cutoff) * k,
      resonance: this.params.resonance + (tgt.resonance - this.params.resonance) * k,
      volume: this.params.volume + (tgt.volume - this.params.volume) * k,
      attack: this.params.attack + (tgt.attack - this.params.attack) * k,
      release: this.params.release + (tgt.release - this.params.release) * k,
    };
  }

  /** Advance the musical clock by dt seconds and emit what happened. */
  update(dt: number): DirectorFrame {
    const sps = (this.theme.bpm / 60) * 4; // 16th steps per second
    this.pos += dt * sps;
    this.intensity += (this.targetIntensity - this.intensity) * (1 - Math.exp(-dt * 2));
    if (this.transitionT > 0) this.transitionT = Math.max(0, this.transitionT - (dt * sps) / STEPS);

    const notes: NoteEvent[] = [];
    let switched: ThemeId | null = null;
    while (Math.floor(this.pos) > this.lastStep) {
      this.lastStep = Math.floor(this.pos);
      const step = this.lastStep % STEPS;
      if (step === 0 && this.pending) {
        // bar boundary: the only place a theme may change
        switched = this.pending;
        this.pending = null;
        this.theme = THEMES[switched];
        this.bar++;
        this.transitionT = 1;
      }
      notes.push(...this.stepNotes(step, this.lastStep));
    }
    this.smoothParams(dt);
    return {
      notes,
      params: { ...this.params },
      switched,
      theme: this.theme.id,
      bar: this.bar,
      step: this.lastStep % STEPS,
      stepAbs: this.lastStep,
      transitionT: this.transitionT,
    };
  }

  /** Notes triggered on one 16th step, shaped by intensity + density gates. */
  private stepNotes(step: number, abs: number): NoteEvent[] {
    const t = this.theme;
    const i = this.intensity;
    const bar = Math.floor(abs / STEPS) % t.bars.bass.length;
    const out: NoteEvent[] = [];
    const push = (lane: Lane, pitch: number | null, velBase: number, steps: number): void => {
      if (pitch == null) return;
      out.push({ lane, pitch, vel: clampi(Math.round(velBase), 1, 127), steps });
    };
    // bass drives every 16th
    push("bass", t.bars.bass[bar][step], 70 + i * 40, 1);
    // arp busyness: sparse at low intensity, full at high
    const arpDiv = t.base.arp * (0.5 + i * 0.5);
    if (step % 2 === 0 || this.nextRand() < arpDiv) {
      push("arp", t.bars.arp[bar][step], 60 + i * 45, 1);
    }
    // pad holds a whole bar
    const padNote = t.bars.pad[bar][step];
    if (padNote != null) push("pad", padNote, 45 + i * 25, STEPS);
    // perc density gate on top of the pattern
    const dens = t.base.drum * (0.4 + i * 0.6);
    if (dens > 0 && t.bars.perc[bar][step] != null) {
      if (step % 4 === 0 || this.nextRand() < dens) {
        push("perc", t.bars.perc[bar][step], 55 + i * 50, 1);
      }
    }
    return out;
  }
}