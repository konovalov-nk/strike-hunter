// Node evidence for the reSID WASM cycle-accurate exports (SH-027) that the
// music lab bridge relies on for VICE-model PSID playback:
//   - sid_render_cycles()/sid_render_count(): advance the chip by an exact
//     cycle count; the resampler carries its fractional offset across calls,
//     so sub-sample segments must lose no audio and no drift may accumulate.
//   - raw-bus output is deterministic and uses unity mix gain (the pooled
//     synth's 1/sqrt(chips) normalization must not attenuate raw playback).
//   - the VICE filter operating point (500 mV bias, 21.6 kHz passband) is
//     settable through the new exports.
// Skipped when the vendored wasm is absent (same pattern as the PSID fixtures).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import createReSID from "../tools/music-lab/vendor/resid.js";

const here = dirname(fileURLToPath(import.meta.url));
const WASM = join(here, "..", "tools", "music-lab", "vendor", "resid.wasm");
const RATE = 48000;
const PAL = 985248;
const FRAME = 19705; // PAL frame in chip cycles at 50Hz

interface Mod {
  _sid_init(rate: number, model: number, poly: number): void;
  _sid_set_raw_mode(on: number): void;
  _sid_render_cycles(cycles: number): number;
  _sid_render_count(): number;
  _sid_write(chip: number, offset: number, value: number): void;
  _sid_set_filter_bias(mv: number): void;
  _sid_set_passband(hz: number): void;
  HEAP16: Int16Array;
}

async function load(): Promise<Mod> {
  const wasmBinary = readFileSync(WASM);
  const dataUrl = "data:application/wasm;base64," + wasmBinary.toString("base64");
  return (await createReSID({ locateFile: () => dataUrl })) as unknown as Mod;
}

/** Drive voice 1 of chip 0: triangle, gated, fast attack, filter open (as in rawbus-smoke). */
function driveVoice(m: Mod): void {
  m._sid_write(0, 0x00, 0x00); // FREQ lo
  m._sid_write(0, 0x01, 0x40); // FREQ hi
  m._sid_write(0, 0x04, 0x11); // CTRL: TRI | GATE
  m._sid_write(0, 0x05, 0xff); // A=15 D=15
  m._sid_write(0, 0x06, 0xf1); // S=15 R=1
  m._sid_write(0, 0x15, 0x00); // filter FC lo
  m._sid_write(0, 0x16, 0x0f); // filter FC hi
  m._sid_write(0, 0x17, 0x07); // res=0, route all 3 voices
  m._sid_write(0, 0x18, 0x18); // low pass + volume 8
}

/** Render exactly `cycles` chip cycles and return the emitted samples. */
function collect(m: Mod, cycles: number): number[] {
  const ptr = m._sid_render_cycles(cycles);
  assert.ok(ptr !== 0, "sid_render_cycles returned a null pointer");
  const cnt = m._sid_render_count();
  assert.ok(cnt >= 0 && cnt <= cycles, `sample count ${cnt} out of range`);
  const h = m.HEAP16.subarray(ptr >> 1, (ptr >> 1) + cnt);
  return Array.from(h);
}

test("cycle renderer: exact sample count per cycle budget", async (t) => {
  if (!existsSync(WASM)) {
    t.skip("vendored wasm not present");
    return;
  }
  const m = await load();
  m._sid_init(RATE, 0, 3);
  m._sid_set_raw_mode(1);
  driveVoice(m);
  const s = collect(m, FRAME);
  const expect = Math.round((FRAME * RATE) / PAL); // 960
  assert.ok(
    Math.abs(s.length - expect) <= 2,
    `one frame emitted ${s.length} samples, expected ~${expect}`
  );
  assert.ok(s.some((v) => v !== 0), "raw-bus driven voice is silent");
});

test("cycle renderer: segmented advancement loses no audio", async (t) => {
  if (!existsSync(WASM)) {
    t.skip("vendored wasm not present");
    return;
  }
  // The bridge advances the chip in segments between register writes, often
  // far below one sample period (~20.5 chip cycles at 48kHz). The resampler
  // must carry its fractional offset across calls: total emitted samples are
  // a function of total cycles, not of how the run was segmented.
  const cycles = 19700;
  const single = await load();
  single._sid_init(RATE, 0, 3);
  single._sid_set_raw_mode(1);
  driveVoice(single);
  const oneShot = collect(single, cycles).length;

  const seg = await load();
  seg._sid_init(RATE, 0, 3);
  seg._sid_set_raw_mode(1);
  driveVoice(seg);
  let total = 0;
  for (let i = 0; i < 1970; i++) total += collect(seg, 10).length; // 10-cycle segments
  assert.ok(
    Math.abs(total - oneShot) <= 1,
    `segmented run emitted ${total} samples vs ${oneShot} in one call`
  );
  const expect = Math.round((cycles * RATE) / PAL);
  assert.ok(
    Math.abs(total - expect) <= 2,
    `segmented total ${total} drifted from theory ${expect}`
  );
});

test("cycle renderer: interleaved gate re-triggers keep the cycle budget exact", async (t) => {
  if (!existsSync(WASM)) {
    t.skip("vendored wasm not present");
    return;
  }
  // Mirror the bridge's injection pattern: gate 1->0->1 re-triggers inside
  // one frame (the transition that collapsed writes used to destroy), with
  // chip clocking advanced between writes. Total samples must still track
  // total cycles.
  const m = await load();
  m._sid_init(RATE, 0, 3);
  m._sid_set_raw_mode(1);
  driveVoice(m);
  let total = 0;
  let seg = 0;
  let nextWriteAt = 3941; // quarter-frame write spacing
  const retriggers = [0x11, 0x01, 0x11, 0x01, 0x11];
  for (const v of retriggers) {
    total += collect(m, nextWriteAt - seg).length;
    seg = nextWriteAt;
    m._sid_write(0, 0x04, v);
    nextWriteAt += 3941;
  }
  total += collect(m, FRAME - seg).length;
  assert.ok(
    Math.abs(total - Math.round((FRAME * RATE) / PAL)) <= 3,
    `interleaved run emitted ${total} samples, expected ~960`
  );
});

test("cycle renderer: deterministic output for identical writes", async (t) => {
  if (!existsSync(WASM)) {
    t.skip("vendored wasm not present");
    return;
  }
  const run = async (): Promise<number[]> => {
    const m = await load();
    m._sid_init(RATE, 0, 3);
    m._sid_set_raw_mode(1);
    driveVoice(m);
    let out: number[] = [];
    for (let i = 0; i < 4; i++) out = out.concat(collect(m, 4926));
    return out;
  };
  const a = await run();
  const b = await run();
  assert.deepStrictEqual(a, b, "identical writes must produce identical samples");
  assert.ok(a.length > 380, `expected ~3840 samples, got ${a.length}`);
});

test("raw mode: unity mix gain regardless of polyphony", async (t) => {
  if (!existsSync(WASM)) {
    t.skip("vendored wasm not present");
    return;
  }
  // The pooled synth normalizes with 1/sqrt(chip_count); raw-bus mode must
  // not (the caller owns the level). A 4-chip instance (poly 12) driving only
  // chip 0 must produce the same samples as a 1-chip instance (poly 3).
  const render = async (poly: number): Promise<number[]> => {
    const m = await load();
    m._sid_init(RATE, 0, poly);
    m._sid_set_raw_mode(1);
    driveVoice(m);
    // Let the model's DC-settling transient decay first: the external filter
    // (C64 output stage, ~1.6Hz highpass) rings for ~100ms after every
    // register-state change, and idle pooled chips contribute that transient
    // once. After ~6 frames everything undriven is exactly silent, so the
    // comparison below isolates the mix gain from the settling physics.
    for (let i = 0; i < 8; i++) collect(m, FRAME);
    return collect(m, FRAME);
  };
  const one = await render(3);
  const four = await render(12);
  assert.deepStrictEqual(four, one, "idle pooled chips must not change raw output");
  assert.ok(one.some((v) => v !== 0), "raw voice is silent");
});

test("filter bias and passband exports accept the VICE operating point", async (t) => {
  if (!existsSync(WASM)) {
    t.skip("vendored wasm not present");
    return;
  }
  const m = await load();
  m._sid_init(RATE, 0, 3);
  m._sid_set_raw_mode(1);
  // VICE/vsid init values: 500 mV filter DAC bias (6581), 21.6 kHz passband
  // (90% of Nyquist at 48kHz). Both must be accepted and still render.
  m._sid_set_filter_bias(500);
  m._sid_set_passband(21600);
  driveVoice(m);
  const s = collect(m, FRAME);
  assert.ok(Math.abs(s.length - 960) <= 2, `emitted ${s.length} samples`);
  assert.ok(s.some((v) => v !== 0), "voice silent after bias/passband change");
  // -1 restores reSID's default passband; rendering must keep working.
  m._sid_set_passband(-1);
  const s2 = collect(m, FRAME);
  assert.ok(s2.some((v) => v !== 0), "voice silent after passband reset");
});