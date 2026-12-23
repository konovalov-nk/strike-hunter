import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parsePsid } from "../music/psid.ts";
import { PsidPlayer, type PsidSidBus } from "../music/psidplayer.ts";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, "fixtures", "psid");

interface BusEvent {
  chip: number;
  offset: number;
  value: number;
}

function makeBus(env3 = 0x42): { bus: PsidSidBus; log: BusEvent[] } {
  const log: BusEvent[] = [];
  return {
    log,
    bus: {
      write: (chip, offset, value) => log.push({ chip, offset, value }),
      read: (_chip, offset) => (offset === 0x1c ? env3 : 0),
    },
  };
}

/** Minimal v2 header around a payload. */
function header(load: number, init: number, play: number, songs: number, payload: Uint8Array): Uint8Array {
  const h = new Uint8Array(0x7c + payload.length);
  const put16 = (off: number, v: number) => { h[off] = (v >> 8) & 0xff; h[off + 1] = v & 0xff; };
  h[0] = 0x50; h[1] = 0x53; h[2] = 0x49; h[3] = 0x44; // PSID
  put16(0x04, 2);
  put16(0x06, 0x7c);
  put16(0x08, load);
  put16(0x0a, init);
  put16(0x0c, play);
  put16(0x0e, songs);
  put16(0x10, 1);
  // speed = 0 -> VBI timing
  h.set(payload, 0x7c);
  return h;
}

// Hand-assembled tune loaded at $1000:
//   init ($1000): zero the frame counter, save song-1 to $03, gate voice 1
//                 (triangle), RTS.
//   play ($100B): counter++, FREQ lo = counter, read ENV3 ($D41C), write it
//                 to FREQ hi — proves both bus directions. RTS.
const INIT = [0x85, 0x03, 0xa9, 0x00, 0x85, 0x02, 0xa9, 0x11, 0x8d, 0x04, 0xd4, 0x60];
const PLAY = [
  0xa5, 0x02, // lda $02
  0x18,      // clc
  0x69, 0x01, // adc #$01
  0x85, 0x02, // sta $02
  0xa5, 0x02, // lda $02
  0x8d, 0x00, 0xd4, // sta $d400 (FREQ lo)
  0xad, 0x1c, 0xd4, // lda $d41c (ENV3 readback)
  0x8d, 0x01, 0xd4, // sta $d401 (FREQ hi = ENV3)
  0x60,      // rts
];
const PAYLOAD = Uint8Array.from([...INIT, ...PLAY]);
const TUNE = header(0x1000, 0x1000, 0x1000 + INIT.length, 4, PAYLOAD);

test("init receives song-1 in A and drives the SID bus", () => {
  const { bus, log } = makeBus();
  const p = new PsidPlayer(parsePsid(TUNE), bus);
  p.init(3);
  assert.equal(p.initialized, true);
  assert.equal(p.song, 3);
  assert.equal(p.cpu.mem[0x03], 2, "A = song-1 must be saved by init");
  assert.equal(p.cpu.mem[0x02], 0);
  assert.ok(
    log.some((e) => e.offset === 0x04 && e.value === 0x11),
    "init must write voice 1 CTRL (gate+triangle)"
  );
  assert.equal(p.bankValue, 0x37, "CHSEN for addresses < $A000");
  assert.equal(p.cpu.mem[0x02a6], 0x01, "$02A6 = PAL by default");
});

test("play counts frames and round-trips ENV3 readback", () => {
  const { bus, log } = makeBus(0x42);
  const p = new PsidPlayer(parsePsid(TUNE), bus);
  p.init(1);
  log.length = 0;
  p.clearWrites();
  for (let i = 0; i < 3; i++) {
    assert.equal(p.play(), true, "play routine must RTS");
  }
  assert.equal(p.frame, 3);
  assert.equal(p.cpu.mem[0x02], 3, "frame counter advanced");
  const freqWrites = log.filter((e) => e.offset === 0x00);
  const envWrites = log.filter((e) => e.offset === 0x01);
  assert.equal(freqWrites.length, 3);
  assert.deepEqual(freqWrites.map((e) => e.value), [1, 2, 3]);
  assert.deepEqual(envWrites.map((e) => e.value), [0x42, 0x42, 0x42],
    "ENV3 readback must reach the tune and be written back");
  assert.equal(p.writes.length, 6, "write log records every SID write");
});

test("drainWrites partitions the log with monotonic cycle stamps", () => {
  const { bus } = makeBus();
  const p = new PsidPlayer(parsePsid(TUNE), bus);
  assert.equal(p.cpuCycles(), 0, "CPU cycles start at 0");
  p.init(1);
  const initWrites = p.drainWrites();
  assert.equal(initWrites.length, 1, "init writes voice 1 CTRL exactly once");
  assert.equal(initWrites[0].offset, 0x04);
  assert.equal(p.drainWrites().length, 0, "second drain is empty");
  for (let i = 0; i < 3; i++) {
    assert.equal(p.play(), true);
    const fw = p.drainWrites();
    assert.equal(fw.length, 2, "each play writes FREQ lo + FREQ hi");
    assert.deepEqual(fw.map((w) => w.offset), [0x00, 0x01]);
    assert.ok(fw[1].cycle > fw[0].cycle, "cycle stamps increase within a frame");
  }
  // Drain cursors are independent of visualization reads of the log.
  assert.equal(p.writes.length, 7, "1 init + 3x2 play writes stay in the log");
  // clearWrites moves the drain cursor with the log.
  p.clearWrites();
  assert.equal(p.drainWrites().length, 0);
  p.play();
  assert.equal(p.drainWrites().length, 2, "post-clear writes drain again");
});

test("frameCycles is the chip-cycle budget of one tune frame", () => {
  const { bus } = makeBus();
  const p = new PsidPlayer(parsePsid(TUNE), bus);
  assert.equal(p.frameCycles(), 19705, "PAL frame = 985248/50 chip cycles");
  const n = new PsidPlayer(parsePsid(TUNE), bus, { pal: false });
  assert.equal(n.frameCycles(), Math.round(985248 / 60), "NTSC frame cycles");
});

test("NTSC option sets $02A6=0 and VBI rate follows the standard", () => {
  const { bus } = makeBus();
  const p = new PsidPlayer(parsePsid(TUNE), bus, { pal: false });
  assert.equal(p.cpu.mem[0x02a6], 0x00);
  assert.equal(p.rateHz(), 60, "VBI on NTSC = 60Hz");
  assert.equal(p.framesPerCall(48000), 800);
  const pal = new PsidPlayer(parsePsid(TUNE), bus);
  assert.equal(pal.rateHz(), 50);
  assert.equal(pal.framesPerCall(48000), 960);
});

test("playAddress=0 is rejected with a clear error", () => {
  const { bus } = makeBus();
  const irqTune = header(0x1000, 0x1000, 0x0000, 1, PAYLOAD);
  const p = new PsidPlayer(parsePsid(irqTune), bus);
  p.init(1);
  assert.throws(() => p.play(), /playAddress=0/);
});

test("play before init throws", () => {
  const { bus } = makeBus();
  const p = new PsidPlayer(parsePsid(TUNE), bus);
  assert.throws(() => p.play(), /init\(\)/);
});

test("real fixture: PixFilter inits and plays", (t) => {
  const path = join(FIX, "pixfilter.sid");
  if (!existsSync(path)) { t.skip("fixture not present"); return; }
  const file = parsePsid(readFileSync(path));
  const { bus, log } = makeBus();
  const p = new PsidPlayer(file, bus);
  p.init(file.startSong);
  assert.ok(log.length > 0, "init must touch the SID");
  log.length = 0;
  for (let i = 0; i < 10; i++) {
    assert.equal(p.play(), true, `play call ${i} must RTS within budget`);
  }
  assert.ok(log.length > 0, "play must produce register writes");
  // A real tune writes voice registers, filter and volume continuously.
  const offsets = new Set(log.map((e) => e.offset));
  assert.ok(offsets.size >= 2, "expected writes to several SID registers");
});

test("real fixture: Distant World intro inits and plays at CIA rate", (t) => {
  const path = join(FIX, "distant-world-intro-1.sid");
  if (!existsSync(path)) { t.skip("fixture not present"); return; }
  const file = parsePsid(readFileSync(path));
  const { bus } = makeBus();
  const p = new PsidPlayer(file, bus);
  p.init(file.startSong);
  assert.equal(p.rateHz(), 60, "speed bit 0 -> CIA 60Hz");
  for (let i = 0; i < 10; i++) {
    assert.equal(p.play(), true, `play call ${i} must RTS within budget`);
  }
});