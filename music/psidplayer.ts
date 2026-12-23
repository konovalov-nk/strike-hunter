// PSID player — runs a SID tune's init/play routines on our own 6502 core
// (music/cpu6502.ts) and drives the SID through a raw register bus.
//
// Playback model (pilot): synchronous play-call. Tunes with playAddress != 0
// have their play routine called once per frame (50/60Hz per the speed bits);
// the host (lab bridge / AudioWorklet) paces the calls against the audio
// clock. Tunes with playAddress == 0 install an interrupt handler and need
// full VIC/CIA interrupt emulation — rejected for now with a clear error.
//
// Deterministic: no DOM, no timers, no randomness. Same inputs -> same
// register stream. Verified by tests/psidplayer.test.ts (hand-assembled
// tunes + real fixture tunes).

import { CPU6502 } from "./cpu6502.ts";
import {
  bankForAddress,
  playRateHz,
  type PsidFile,
} from "./psid.ts";

/** Raw SID register bus (bridge into reSID wasm, or a test double). */
export interface PsidSidBus {
  write(chip: number, offset: number, value: number): void;
  read(chip: number, offset: number): number;
}

export interface SidWriteEvent {
  /** Monotonic write counter (for draining new events without index drift). */
  seq: number;
  /** Play-call index at the time of the write (0 = init phase writes). */
  frame: number;
  /** SID register offset 0x00..0x1F. */
  offset: number;
  value: number;
  /**
   * CPU cycle count at the write (cpu.cycles before the storing instruction).
   * Monotonic and order-preserving; approximate per-instruction (base + page
   * cross) but accurate enough to interleave chip clocking with writes at true
   * execution cycles (the VICE model). Relative to a play() call's start cycle
   * this places the write inside the frame's write burst.
   */
  cycle: number;
}

export interface PsidPlayerOptions {
  /** Video standard for VBI-timed tunes (default true = PAL, 50Hz). */
  pal?: boolean;
  /** SID chip index to drive (default 0; single-SID pilot). */
  chip?: number;
  maxInitSteps?: number;
  maxPlaySteps?: number;
}

const SID_BASE = 0xd400;
const SID_WINDOW = 0x400; // $D400-$D7FF (mirrors included)
/**
 * Sentinel "return address" for runUntilRet. The CPU stops the moment PC
 * reaches it — it never executes there — so any address works as long as a
 * runaway routine is unlikely to RTS into it by accident. $FFE0 sits below
 * the interrupt vectors and above every pilot load address.
 */
const RETURN_SENTINEL = 0xffe0;

export class PsidPlayer {
  readonly file: PsidFile;
  readonly cpu: CPU6502;
  readonly bus: PsidSidBus;
  readonly chip: number;
  readonly pal: boolean;
  private maxInitSteps: number;
  private maxPlaySteps: number;

  song = 1;
  initialized = false;
  /** Number of play() calls executed so far. */
  frame = 0;
  /** Last N SID register writes (ring buffer) for visualization/debug. */
  writes: SidWriteEvent[] = [];
  /** Monotonic counter of all writes since construction. */
  writeSeq = 0;
  private maxWrites = 1024;
  /** Drain cursor for drainWrites() (bridge-owned; independent of readers). */
  private drainSeq = 0;
  /** Last CHSEN value written by the tune (tracked, not enforced). */
  bankValue = 0x37;

  constructor(file: PsidFile, bus: PsidSidBus, opts: PsidPlayerOptions = {}) {
    this.file = file;
    this.bus = bus;
    this.chip = opts.chip ?? 0;
    this.pal = opts.pal ?? true;
    this.maxInitSteps = opts.maxInitSteps ?? 4_000_000;
    this.maxPlaySteps = opts.maxPlaySteps ?? 2_000_000;

    this.cpu = new CPU6502();
    const end = Math.min(
      file.loadAddress + file.data.length,
      0x10000
    );
    this.cpu.mem.set(
      file.data.subarray(0, end - file.loadAddress),
      file.loadAddress
    );
    // $02A6: 1 = PAL, 0 = NTSC (HVSC environment requirement).
    this.cpu.mem[0x02a6] = this.pal ? 0x01 : 0x00;
    this.cpu.io = {
      write: (addr, value) => this.onCpuWrite(addr, value),
      read: (addr) => this.onCpuRead(addr),
    };
  }

  private onCpuWrite(addr: number, value: number): boolean {
    if (addr === 0x01) {
      // CHSEN: the spec requires writing it before every init/play call.
      // We track it but do not enforce ROM/RAM visibility (flat memory).
      this.bankValue = value;
      return true;
    }
    if (addr >= SID_BASE && addr < SID_BASE + SID_WINDOW) {
      const offset = (addr - SID_BASE) & 0x1f;
      this.bus.write(this.chip, offset, value);
      this.logWrite(offset, value);
      return true;
    }
    return false; // RAM
  }

  private onCpuRead(addr: number): number | undefined {
    if (addr >= SID_BASE && addr < SID_BASE + SID_WINDOW) {
      const offset = (addr - SID_BASE) & 0x1f;
      return this.bus.read(this.chip, offset);
    }
    return undefined; // RAM
  }

  private logWrite(offset: number, value: number): void {
    this.writeSeq++;
    this.writes.push({
      seq: this.writeSeq,
      frame: this.frame,
      offset,
      value,
      cycle: this.cpu.cycles,
    });
    if (this.writes.length > this.maxWrites)
      this.writes.splice(0, this.writes.length - this.maxWrites);
  }

  private setBankFor(addr: number): void {
    this.cpu.write8(0x01, bankForAddress(addr));
  }

  /** Playback rate for the current song, in Hz. */
  rateHz(): number {
    return playRateHz(this.file, this.song, this.pal);
  }

  /** Audio frames to render between play() calls at a given sample rate. */
  framesPerCall(sampleRate: number): number {
    return sampleRate / this.rateHz();
  }

  /** CPU cycles at the current playback position (monotonic, from 0). */
  cpuCycles(): number {
    return this.cpu.cycles;
  }

  /**
   * Chip cycles consumed by one tune frame, in the chip's clock domain.
   * The wrapper clocks every chip at the PAL rate (985248 Hz), so a 50Hz
   * frame is 19705 cycles and a 60Hz frame is 985248/60 — a cycle-accurate
   * injector advances exactly this many cycles per play() call (the VICE
   * raster model).
   */
  frameCycles(): number {
    return Math.round(985248 / this.rateHz());
  }

  /**
   * Writes produced since the last drain, in order (cycle stamps included).
   * The caller keeps its own drain cursor, so visualization reads of
   * `writes` are unaffected. Callers must drain after every play() (and
   * after init()): the rolling window evicts the oldest events once it
   * exceeds maxWrites, and undrained events would be lost.
   */
  drainWrites(): SidWriteEvent[] {
    const out: SidWriteEvent[] = [];
    for (let i = this.writes.length - 1; i >= 0; i--) {
      const w = this.writes[i];
      if (w.seq <= this.drainSeq) break;
      out.push(w);
    }
    out.reverse();
    if (out.length) this.drainSeq = out[out.length - 1].seq;
    return out;
  }

  /**
   * Initialize a song: A = song-1, CHSEN per the init address, then call
   * initAddress until it RTSes. Throws when the routine does not return
   * within the step budget (corrupt file, or unsupported IRQ-driven flow).
   */
  init(song: number = this.file.startSong): void {
    if (song < 1 || song > this.file.songs)
      throw new Error(`song ${song} out of range 1..${this.file.songs}`);
    if (this.file.musPlayer)
      throw new Error("MUS-format tunes are not supported");
    this.song = song;
    this.cpu.a = (song - 1) & 0xff;
    this.setBankFor(this.file.initAddress);
    const r = this.cpu.runUntilRet(
      this.file.initAddress,
      RETURN_SENTINEL,
      this.maxInitSteps
    );
    if (!r.returned)
      throw new Error(
        `init did not return after ${this.maxInitSteps} steps (PC=$${this.cpu.pc.toString(16)})`
      );
    this.initialized = true;
  }

  /**
   * One play call: CHSEN per the play address, then call playAddress until
   * it RTSes. Returns false when the routine overran its step budget.
   */
  play(): boolean {
    if (!this.initialized)
      throw new Error("init() must be called before play()");
    if (this.file.playAddress === 0)
      throw new Error(
        "interrupt-driven tunes (playAddress=0) need VIC/CIA IRQ emulation — not supported yet"
      );
    this.setBankFor(this.file.playAddress);
    const r = this.cpu.runUntilRet(
      this.file.playAddress,
      RETURN_SENTINEL,
      this.maxPlaySteps
    );
    this.frame++;
    return r.returned;
  }

  /** Drop the write log (e.g. before a fresh song). */
  clearWrites(): void {
    this.writes = [];
    // Everything up to now is considered drained/gone; the next write keeps
    // counting up from writeSeq, so the drain cursor must jump with it.
    this.drainSeq = this.writeSeq;
  }
}