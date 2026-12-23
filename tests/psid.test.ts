import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  parsePsid,
  PsidError,
  speedBit,
  playRateHz,
  bankForAddress,
  decodeSongLength,
  type PsidFile,
} from "../music/psid.ts";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, "fixtures", "psid");

/** Build a minimal PSID file (v1 or v2) for hand-crafted tests. */
function buildPsid(opts: {
  version?: 1 | 2;
  magic?: string;
  loadAddress?: number;
  initAddress?: number;
  playAddress?: number;
  songs?: number;
  startSong?: number;
  speed?: number;
  name?: string;
  author?: string;
  released?: string;
  flags?: number;
  startPage?: number;
  pageLength?: number;
  payload?: number[];
  /** Effective address written into the LE prefix when loadAddress===0. */
  effectiveLoadAddress?: number;
}): Uint8Array {
  const version = opts.version ?? 2;
  const headerSize = version === 1 ? 0x76 : 0x7c;
  const buf = new Uint8Array(headerSize + (opts.payload?.length ?? 0));
  const put = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };
  put(0x00, opts.magic ?? "PSID");
  buf[0x04] = 0; buf[0x05] = version;
  buf[0x06] = 0; buf[0x07] = headerSize;
  const load = opts.loadAddress ?? 0x1000;
  buf[0x08] = (load >> 8) & 0xff; buf[0x09] = load & 0xff;
  const init = opts.initAddress ?? load;
  buf[0x0a] = (init >> 8) & 0xff; buf[0x0b] = init & 0xff;
  const play = opts.playAddress ?? 0;
  buf[0x0c] = (play >> 8) & 0xff; buf[0x0d] = play & 0xff;
  const songs = opts.songs ?? 1;
  buf[0x0e] = (songs >> 8) & 0xff; buf[0x0f] = songs & 0xff;
  const start = opts.startSong ?? 1;
  buf[0x10] = (start >> 8) & 0xff; buf[0x11] = start & 0xff;
  const speed = opts.speed ?? 0;
  buf[0x12] = (speed >>> 24) & 0xff; buf[0x13] = (speed >>> 16) & 0xff;
  buf[0x14] = (speed >>> 8) & 0xff; buf[0x15] = speed & 0xff;
  const putStr = (off: number, s: string) => {
    for (let i = 0; i < s.length && i < 32; i++) buf[off + i] = s.charCodeAt(i);
  };
  putStr(0x16, opts.name ?? "Test Tune");
  putStr(0x36, opts.author ?? "Tester");
  putStr(0x56, opts.released ?? "2026");
  if (version >= 2) {
    const flags = opts.flags ?? 0;
    buf[0x76] = (flags >> 8) & 0xff; buf[0x77] = flags & 0xff;
    buf[0x78] = opts.startPage ?? 0;
    buf[0x79] = opts.pageLength ?? 0;
  }
  const payload = opts.payload ?? [0xea, 0xea, 0x60];
  const needPrefix = load === 0;
  const buf2 = new Uint8Array(headerSize + (needPrefix ? 2 : 0) + payload.length);
  buf2.set(buf.subarray(0, headerSize), 0);
  let p = headerSize;
  if (needPrefix) {
    const eff = opts.effectiveLoadAddress ?? 0x1000;
    buf2[p++] = eff & 0xff; // little-endian load address
    buf2[p++] = (eff >> 8) & 0xff;
  }
  for (const b of payload) buf2[p++] = b;
  return buf2;
}

test("v1 header parses with all fields", () => {
  const f = parsePsid(
    buildPsid({
      version: 1,
      loadAddress: 0x0801,
      initAddress: 0x080d,
      playAddress: 0x0810,
      songs: 2,
      startSong: 2,
      speed: 0x0000_0002,
      name: "Old School",
      author: "Someone",
      released: "1992",
      payload: [0x01, 0x02, 0x03],
    })
  );
  assert.equal(f.magic, "PSID");
  assert.equal(f.version, 1);
  assert.equal(f.dataOffset, 0x76);
  assert.equal(f.loadAddress, 0x0801);
  assert.equal(f.loadAddressInData, false);
  assert.equal(f.initAddress, 0x080d);
  assert.equal(f.playAddress, 0x0810);
  assert.equal(f.songs, 2);
  assert.equal(f.startSong, 2);
  assert.equal(f.speed, 0x0000_0002);
  assert.equal(f.name, "Old School");
  assert.equal(f.author, "Someone");
  assert.equal(f.released, "1992");
  assert.equal(f.flags, 0);
  assert.deepEqual(Array.from(f.data), [0x01, 0x02, 0x03]);
});

test("v2 loadAddress=0 reads the LE prefix from the data", () => {
  const bytes = buildPsid({
    version: 2,
    loadAddress: 0,
    initAddress: 0x1000,
    playAddress: 0x1003,
    payload: [0xea, 0x60, 0x4c],
  });
  const f = parsePsid(bytes);
  assert.equal(f.loadAddress, 0x1000);
  assert.equal(f.loadAddressInData, true);
  assert.equal(f.initAddress, 0x1000);
  assert.equal(f.playAddress, 0x1003);
  assert.deepEqual(Array.from(f.data), [0xea, 0x60, 0x4c]);
});

test("v2 flags decode: musPlayer, PlaySID, video std, SID model", () => {
  // bit1 playSID | video=NTSC(2)<<2 | model=8580(2)<<4
  const flags = 0x0002 | (2 << 2) | (2 << 4);
  const f = parsePsid(buildPsid({ version: 2, flags, loadAddress: 0x2000 }));
  assert.equal(f.musPlayer, false);
  assert.equal(f.playSidSpecific, true);
  assert.equal(f.videoStd, "ntsc");
  assert.equal(f.sidModel, "8580");
});

test("initAddress=0 resolves to the load address", () => {
  const f = parsePsid(
    buildPsid({ version: 2, loadAddress: 0x1200, initAddress: 0, playAddress: 0x1205 })
  );
  assert.equal(f.initAddress, 0x1200);
});

test("musPlayer tunes are rejected", () => {
  assert.throws(
    () => parsePsid(buildPsid({ version: 2, flags: 0x0001, initAddress: 0 })),
    PsidError
  );
});

test("bad magic, version and truncation are rejected", () => {
  assert.throws(() => parsePsid(buildPsid({ magic: "XXXX" })), PsidError);
  assert.throws(() => parsePsid(new Uint8Array([0x50])), PsidError);
  const truncated = buildPsid({ version: 2 }).subarray(0, 0x40);
  assert.throws(() => parsePsid(truncated), PsidError);
});

test("startSong is clamped into 1..songs", () => {
  const f = parsePsid(buildPsid({ songs: 3, startSong: 0 }));
  assert.equal(f.startSong, 1);
  const g = parsePsid(buildPsid({ songs: 3, startSong: 99 }));
  assert.equal(g.startSong, 3);
});

test("Windows-1252 strings decode beyond Latin-1", () => {
  const bytes = buildPsid({ version: 1, loadAddress: 0x1000 });
  // name field at +16: "A" + 0x82 (‚ U+201A) + 0x93 (“ U+201C) + NUL
  bytes[0x16] = 0x41;
  bytes[0x17] = 0x82;
  bytes[0x18] = 0x93;
  bytes[0x19] = 0x00;
  const f = parsePsid(bytes);
  assert.equal(f.name, "A\u201A\u201C");
});

test("speedBit: v1/PlaySID cycle 32 bits, v2+ clamp at bit 31", () => {
  const v1 = parsePsid(buildPsid({ version: 1, speed: 0x0000_0001, loadAddress: 0x1000 }));
  assert.equal(speedBit(v1, 1), 1);
  assert.equal(speedBit(v1, 2), 0);
  assert.equal(speedBit(v1, 33), 1); // cycles mod 32

  const v2 = parsePsid(
    buildPsid({ version: 2, speed: 0x8000_0000, loadAddress: 0x1000 })
  );
  assert.equal(speedBit(v2, 1), 0);
  assert.equal(speedBit(v2, 32), 1); // bit 31 covers songs 32+
  assert.equal(speedBit(v2, 100), 1);

  const psid = parsePsid(
    buildPsid({ version: 2, flags: 0x0002, speed: 0x0000_0003, loadAddress: 0x1000 })
  );
  assert.equal(speedBit(psid, 1), 1);
  assert.equal(speedBit(psid, 2), 1);
  assert.equal(speedBit(psid, 33), 1); // PlaySID flag -> cycling
});

test("playRateHz: CIA=60, VBI follows the video standard", () => {
  const cia = parsePsid(buildPsid({ version: 1, speed: 0x0000_0001, loadAddress: 0x1000 }));
  assert.equal(playRateHz(cia, 1, true), 60);
  assert.equal(playRateHz(cia, 1, false), 60);
  const vbi = parsePsid(buildPsid({ version: 1, speed: 0, loadAddress: 0x1000 }));
  assert.equal(playRateHz(vbi, 1, true), 50);
  assert.equal(playRateHz(vbi, 1, false), 60);
});

test("bankForAddress follows the HVSC per-call rule", () => {
  assert.equal(bankForAddress(0x0801), 0x37);
  assert.equal(bankForAddress(0x9fff), 0x37);
  assert.equal(bankForAddress(0xa000), 0x36);
  assert.equal(bankForAddress(0xcfff), 0x36);
  assert.equal(bankForAddress(0xd000), 0x34);
  assert.equal(bankForAddress(0xdfff), 0x34);
  assert.equal(bankForAddress(0xe000), 0x35);
  assert.equal(bankForAddress(0xfffc), 0x35);
});

test("decodeSongLength reads BCD MM:SS.mmm", () => {
  const e = Uint8Array.from([0x02, 0x44, 0x05, 0x54]);
  assert.deepEqual(decodeSongLength(e), { mm: 2, ss: 44, ms: 554 });
});

// --- Local fixtures (copyrighted scene tunes; skipped when absent) --------

function loadFixture(name: string): PsidFile | null {
  const path = join(FIX, name);
  if (!existsSync(path)) return null;
  return parsePsid(readFileSync(path));
}

test("fixture: ViRiLiTY - PixFilter parses", (t) => {
  const f = loadFixture("pixfilter.sid");
  if (!f) { t.skip("fixture not present"); return; }
  assert.equal(f.magic, "PSID");
  assert.equal(f.version, 2);
  assert.equal(f.loadAddress, 0x1000); // from the LE data prefix
  assert.equal(f.loadAddressInData, true);
  assert.equal(f.initAddress, 0x1d01);
  assert.equal(f.playAddress, 0x1d06);
  assert.equal(f.songs, 1);
  assert.equal(f.startSong, 1);
  assert.equal(speedBit(f, 1), 0); // VBI timing
  assert.ok(f.data.length > 0x100);
  assert.equal(f.name, "Draztic Art");
  assert.equal(f.author, "Leif Claesson (Liket)");
  assert.ok(f.released.includes("1994"));
});

test("fixture: SKiD ROW - Distant World intro parses", (t) => {
  const f1 = loadFixture("distant-world-intro-1.sid");
  if (!f1) { t.skip("fixture not present"); return; }
  assert.equal(f1.version, 2);
  assert.equal(f1.initAddress, 0x5000);
  assert.equal(f1.playAddress, 0x5475);
  assert.equal(f1.songs, 1);
  assert.equal(speedBit(f1, 1), 1); // CIA timing
  assert.ok(f1.data.length > 0x400);

  const f2 = loadFixture("distant-world-intro-2.sid");
  if (!f2) { t.skip("fixture not present"); return; }
  assert.equal(f2.initAddress, 0x1000);
  assert.equal(f2.playAddress, 0x1006);
  assert.ok(f2.data.length > 0x100);
});