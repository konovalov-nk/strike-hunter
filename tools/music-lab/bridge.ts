// SidBridge: feeds Director frames into the reSID WASM engine (reSID-web).
// Debug-lab only: lives under tools/, is not bundled into the game.
//
// Two playback paths share one wasm chip set:
//
// - Synth mode (Director themes): notes via _sid_note_on/off, output pulled
//   with _sid_render() from a ScriptProcessorNode; notes are turned off from
//   the audio callback once their hold time (ctx time) elapses.
//
// - Raw-bus mode (PSID / tracker tunes): the PsidPlayer runs the tune's 6502
//   code and logs every SID write with a CPU cycle stamp. The audio callback
//   replays those writes with cycle-accurate injection — the VICE model:
//   advance the chip by the cycles until the next write (_sid_render_cycles),
//   apply the write, advance again. Collapsing a frame's writes into one
//   instant (the previous model) destroys gate re-triggers (1->0->1 within a
//   frame), which cuts notes off and wrecks the bass envelope; interleaving
//   at true cycles reproduces the vsid/VICE spectrum within ~0.5 dB.
//
// PSID playback is sample-clocked, not wall-clocked: each tune frame emits
// ~samplesPerFrame samples through the chip resampler, and the callback pulls
// frames' worth of samples on demand. A delayed callback just renders late;
// no resync logic is needed because nothing is scheduled against wall time.

import createReSID from "./vendor/resid.js";
import type { SidWriteEvent } from "../../music/psidplayer.ts";

export const P_ATTACK = 2;
export const P_RELEASE = 5;
export const P_CUTOFF = 6;
export const P_RESONANCE = 7;
export const P_VOLUME = 8;
export const P_POLYPHONY = 15;

interface ReSIDModule {
  _sid_init(rate: number, model: number, poly: number): void;
  _sid_note_on(note: number, vel: number): void;
  _sid_note_off(note: number): void;
  _sid_all_notes_off(): void;
  _sid_set_param(id: number, value: number): void;
  _sid_render(frames: number): number;
  _sid_render_cycles(cycles: number): number;
  _sid_render_count(): number;
  _sid_write(chip: number, offset: number, value: number): void;
  _sid_read(chip: number, offset: number): number;
  _sid_set_model(chip: number, model: number): void;
  _sid_set_raw_mode(on: number): void;
  _sid_set_filter_bias(mv: number): void;
  _sid_set_passband(hz: number): void;
  HEAP16: Int16Array;
}

export interface NoteLike {
  pitch: number;
  vel: number;
  steps: number;
}

export interface ParamLike {
  cutoff: number;
  resonance: number;
  volume: number;
  attack: number;
  release: number;
}

/**
 * Minimal view of PsidPlayer the bridge needs for cycle-accurate playback.
 * The bridge calls play() once per rendered frame, then replays the returned
 * writes into the chip at their exact cycle offsets.
 */
export interface PsidTickLike {
  play(): boolean;
  /** SID chip index the player drives. */
  readonly chip: number;
  /** CPU cycles at the current playback position. */
  cpuCycles(): number;
  /** Chip cycles consumed by one tune frame (chip clock domain). */
  frameCycles(): number;
  /** Writes since the last drain, in order (cycle stamps included). */
  drainWrites(): SidWriteEvent[];
}

export class SidBridge {
  private mod: ReSIDModule | null = null;
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private offQ: { note: number; at: number }[] = [];
  /** When set, the audio callback drives cycle-accurate PSID playback. */
  psidPlayer: PsidTickLike | null = null;
  /** PSID replay state machine: init writes -> per-frame play() -> stopped. */
  private psidPhase: "init" | "play" | "ended" = "init";
  /** Sample FIFO between the frame renderer and the audio callback. */
  private pend = new Float32Array(16384);
  private pendLen = 0;
  // DC blocker state for raw-bus playback (SID filter bias would thump).
  private dcIn = 0;
  private dcOut = 0;
  ready = false;

  async start(): Promise<void> {
    if (this.ready) return;
    const mod = (await createReSID({
      locateFile: (p: string) => "vendor/" + p,
    })) as unknown as ReSIDModule;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor({ sampleRate: 48000 });
    await ctx.resume();
    mod._sid_init(48000, 0, 12);
    mod._sid_set_param(P_POLYPHONY, 12);
    // Big buffer: the main-thread callback gets 4096 samples (~85ms) of
    // slack, which comfortably covers a callback's worth of tune-frame
    // rendering (play() + interleaved chip clocking, ~1.3ms per frame).
    const proc = ctx.createScriptProcessor(4096, 0, 1);
    proc.onaudioprocess = (e: AudioProcessingEvent) => {
      const frames = e.outputBuffer.length;
      const out = e.outputBuffer.getChannelData(0);
      if (this.psidPlayer) {
        this.renderPsid(out, frames);
      } else {
        const ptr = mod._sid_render(frames);
        const heap = ptr ? mod.HEAP16 : null;
        const start = ptr ? ptr >> 1 : 0;
        for (let i = 0; i < frames; i++)
          out[i] = heap ? heap[start + i] / 32768 : 0;
      }
      const now = ctx.currentTime;
      for (let i = this.offQ.length - 1; i >= 0; i--) {
        if (this.offQ[i].at <= now) {
          mod._sid_note_off(this.offQ[i].note);
          this.offQ.splice(i, 1);
        }
      }
    };
    this.gain = ctx.createGain();
    this.gain.gain.value = 0.7;
    proc.connect(this.gain);
    this.gain.connect(ctx.destination);
    this.mod = mod;
    this.ctx = ctx;
    this.ready = true;
  }

  setVolume(v: number): void {
    if (this.gain) this.gain.gain.value = v;
  }

  /** Step length in seconds for the currently active theme tempo. */
  play(note: NoteLike, stepSeconds: number): void {
    if (!this.mod || !this.ctx) return;
    this.mod._sid_note_on(note.pitch, note.vel);
    this.offQ.push({ note: note.pitch, at: this.ctx.currentTime + note.steps * stepSeconds });
  }

  applyParams(p: ParamLike): void {
    if (!this.mod) return;
    this.mod._sid_set_param(P_CUTOFF, Math.round(p.cutoff * 2047));
    this.mod._sid_set_param(P_RESONANCE, Math.round(p.resonance * 15));
    this.mod._sid_set_param(P_VOLUME, Math.round(p.volume * 15));
    this.mod._sid_set_param(P_ATTACK, Math.round(p.attack));
    this.mod._sid_set_param(P_RELEASE, Math.round(p.release));
  }

  allOff(): void {
    this.offQ = [];
    this.mod?._sid_all_notes_off();
  }

  // -- raw register bus (PSID / tracker mode) --------------------------

  sidWrite(chip: number, offset: number, value: number): void {
    this.mod?._sid_write(chip, offset, value);
  }

  sidRead(chip: number, offset: number): number {
    return this.mod?._sid_read(chip, offset) ?? 0;
  }

  setSidModel(chip: number, model: number): void {
    this.mod?._sid_set_model(chip, model);
  }

  /**
   * Switch to raw-bus playback: kill wrapper voices, stop PWM rewriting, and
   * match VICE/vsid's filter operating point (500 mV DAC bias, 21.6 kHz
   * resampling passband = 90% of Nyquist). The wrapper's defaults (0 mV /
   * 20 kHz) cost ~0.8 dB of highs against vsid; these values close the gap.
   * Must be called before any raw rendering starts (the passband reset
   * re-initializes the resampler).
   */
  enterRawMode(filterBiasMV = 500): void {
    this.allOff();
    this.psidPlayer = null;
    this.psidPhase = "init";
    this.pendLen = 0;
    this.dcIn = 0;
    this.dcOut = 0;
    this.mod?._sid_set_raw_mode(1);
    this.mod?._sid_set_filter_bias(filterBiasMV);
    this.mod?._sid_set_passband(21600);
  }

  /** Back to the friendly param API (Director mode). */
  exitRawMode(): void {
    this.psidPlayer = null;
    this.psidPhase = "init";
    this.pendLen = 0;
    this.dcIn = 0;
    this.dcOut = 0;
    this.mod?._sid_set_raw_mode(0);
  }

  // -- cycle-accurate PSID rendering -----------------------------------

  /**
   * Fill `out` with `frames` samples of tune audio. Pull-based: drain the
   * sample FIFO first, then render tune frames (play() + interleaved writes)
   * until the callback is full. Each frame emits ~samplesPerFrame samples
   * (960 at 48 kHz / 50 Hz); leftovers carry over to the next callback, so
   * the sample rate never drifts.
   */
  private renderPsid(out: Float32Array, frames: number): void {
    let filled = this.drainPending(out, 0, frames);
    let guard = 0;
    while (filled < frames && this.psidPhase !== "ended" && guard++ < 16) {
      this.renderOneFrame();
      filled = this.drainPending(out, filled, frames);
    }
    // Underflow guard: a frame that emits nothing (ended tune) pads silence
    // instead of starving the output device.
    for (let i = filled; i < frames; i++) out[i] = 0;
  }

  /**
   * Render one tune frame with cycle-accurate injection: play() the frame,
   * then walk its writes, advancing the chip by the exact cycle gap before
   * each one (_sid_render_cycles) and applying the write at that instant.
   */
  private renderOneFrame(): void {
    const mod = this.mod;
    const p = this.psidPlayer;
    if (!mod || !p) return;
    const fc = p.frameCycles();
    const chip = p.chip;
    let cpu0 = 0;
    let writes: SidWriteEvent[];
    if (this.psidPhase === "init") {
      // First callback: replay the captured init writes (cycle stamps are
      // absolute from CPU cycle 0), then preroll the rest of the frame —
      // the same init sequence the offline A/B renderer uses.
      this.psidPhase = "play";
      writes = p.drainWrites();
    } else {
      try {
        cpu0 = p.cpuCycles();
        if (!p.play()) this.psidPhase = "ended";
      } catch {
        // Unsupported tune (e.g. IRQ-driven playAddress=0): stop cleanly
        // instead of throwing inside the audio callback.
        this.psidPhase = "ended";
        return;
      }
      writes = p.drainWrites();
    }
    let seg = 0;
    const push = (cyc: number): void => {
      if (cyc <= 0) return;
      const ptr = mod._sid_render_cycles(cyc);
      if (!ptr) return;
      const cnt = mod._sid_render_count();
      const base = ptr >> 1;
      const heap = mod.HEAP16;
      const n = Math.min(cnt, this.pend.length - this.pendLen);
      for (let i = 0; i < n; i++)
        this.pend[this.pendLen + i] = heap[base + i] / 32768;
      this.pendLen += n;
    };
    for (const w of writes) {
      // Cycle stamps are approximate (per-instruction base + page-cross);
      // clamp into the frame so a late stamp can't swallow the preroll.
      const rel = Math.max(0, Math.min(fc, w.cycle - cpu0));
      push(rel - seg);
      seg = rel;
      mod._sid_write(chip, w.offset, w.value);
    }
    push(fc - seg);
  }

  /** Copy FIFO samples into `out[start..limit)` through the DC blocker. */
  private drainPending(out: Float32Array, start: number, limit: number): number {
    let filled = start;
    let r = 0;
    while (filled < limit && r < this.pendLen) {
      const x = this.pend[r++];
      // DC blocker (one-pole highpass, y = 0.995*(prevOut + x - prevIn)):
      // the SID's filter bias otherwise produces a start-up thump.
      const y = 0.995 * (this.dcOut + x - this.dcIn);
      this.dcIn = x;
      this.dcOut = y;
      out[filled++] = y;
    }
    if (r > 0) {
      this.pend.copyWithin(0, r, this.pendLen);
      this.pendLen -= r;
    }
    return filled;
  }
}