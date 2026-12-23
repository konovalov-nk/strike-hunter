// Node smoke test for the raw-bus exports in the rebuilt reSID wasm.
// Run: node tools/music-lab/rawbus-smoke.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import createReSID from "./vendor/resid.js";

const here = dirname(fileURLToPath(import.meta.url));
const wasmBinary = readFileSync(join(here, "vendor", "resid.wasm"));
const wasmDataUrl =
  "data:application/wasm;base64," + wasmBinary.toString("base64");

const m = await createReSID({
  locateFile: () => wasmDataUrl,
});
if (typeof m._sid_write !== "function" || typeof m._sid_read !== "function") {
  console.error("FAIL: raw bus exports missing");
  process.exit(1);
}
m._sid_init(48000, 0, 3); // 1 chip (polyphony 3 -> (3+2)/3 = 1 chip)

// Drive voice 1 of chip 0 through the raw register bus:
// triangle wave, gated, fast attack, filter open, volume 8.
// Note: reSID's $18 uses bits 4-6 (not 0-3) as LP/BP/HP selects, matching
// the wrapper's apply_filter() (0x10 = low pass).
m._sid_write(0, 0x00, 0x00); // FREQ lo
m._sid_write(0, 0x01, 0x40); // FREQ hi
m._sid_write(0, 0x04, 0x11); // CTRL: TRI | GATE
m._sid_write(0, 0x05, 0xff); // A=15 D=15
m._sid_write(0, 0x06, 0xf1); // S=15 R=1
m._sid_write(0, 0x15, 0x00); // filter FC lo
m._sid_write(0, 0x16, 0x0f); // filter FC hi
m._sid_write(0, 0x17, 0x07); // res=0, route all 3 voices
m._sid_write(0, 0x18, 0x18); // low pass + volume 8

// Attack rate 15 takes ~2s to peak; render a full second.
let peak = 0;
for (let i = 0; i < 20; i++) {
  const ptr = m._sid_render(2400);
  const samples = m.HEAP16.subarray(ptr >> 1, (ptr >> 1) + 2400);
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
}
console.log("rendered 48000 frames, peak =", peak);
if (peak < 1000) {
  console.error("FAIL: raw-bus driven voice is silent");
  process.exit(1);
}

// OSC3/ENV3 readback: these registers always report VOICE 3 ($0E-$14 block).
// Gate voice 3 with a fast attack and check the readback modulates.
m._sid_write(0, 0x0e, 0x00); // voice 3 FREQ lo
m._sid_write(0, 0x0f, 0x20); // voice 3 FREQ hi
m._sid_write(0, 0x12, 0x11); // voice 3 CTRL: TRI | GATE
m._sid_write(0, 0x13, 0x00); // voice 3 A=0 D=0 (fast attack)
m._sid_write(0, 0x14, 0xf0); // voice 3 S=15 R=0
let envSeen = 0;
for (let i = 0; i < 10; i++) {
  m._sid_render(240);
  envSeen = Math.max(envSeen, m._sid_read(0, 0x1c));
}
console.log("OSC3 readback =", m._sid_read(0, 0x1b), "ENV3 max seen =", envSeen);
if (envSeen === 0) {
  console.error("FAIL: ENV3 readback never modulated");
  process.exit(1);
}

// Model switch must not throw.
m._sid_set_model(0, 1);
m._sid_set_model(0, 0);

console.log("OK: raw bus works");