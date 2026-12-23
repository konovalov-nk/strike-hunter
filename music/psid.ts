// PSID/RSID (SID tune) parser — pure, deterministic, no DOM.
//
// Spec: HVSC "SID FILE FORMAT DESCRIPTION (V1-V5)"
// (hvsc.c64.org/download/C64Music/DOCUMENTS/SID_file_format.txt).
// All header fields are big-endian; the C64 payload itself is little-endian
// machine code/data.
//
// Verified by: tests/psid.test.ts (hand-crafted byte streams + the local
// scene-tune fixtures, which are skipped when absent — they are copyrighted
// and must never ship).

export type VideoStd = "unknown" | "pal" | "ntsc" | "both";
export type SidModel = "unknown" | "6581" | "8580" | "both";

export interface PsidFile {
  magic: "PSID" | "RSID";
  version: number; // 1..5
  dataOffset: number; // 0x76 (v1) or 0x7C (v2+)
  /** Effective load address of the C64 payload. */
  loadAddress: number;
  /** True when the payload carried a 2-byte LE load-address prefix that was skipped. */
  loadAddressInData: boolean;
  /** Effective init address (initAddress==0 resolves to loadAddress, unless musPlayer). */
  initAddress: number;
  /** 0 = the tune installs an interrupt handler (not supported by the pilot player). */
  playAddress: number;
  songs: number;
  startSong: number; // clamped into 1..songs
  speed: number; // u32, per-song timing bits
  name: string;
  author: string;
  released: string;
  flags: number; // v1 files report 0
  musPlayer: boolean; // Compute!'s MUS data — unsupported
  playSidSpecific: boolean;
  videoStd: VideoStd;
  sidModel: SidModel;
  startPage: number; // v2+ relocation hints (unused by the pilot)
  pageLength: number;
  /** C64 payload with any load-address prefix removed; v5 song-length table stripped. */
  data: Uint8Array;
  /** v5 bit 10: raw BCD song-length table (songs*4 bytes), or null. */
  songLengths: Uint8Array | null;
}

export class PsidError extends Error {}

// Windows-1252 differs from Latin-1 only in 0x80..0x9F.
const CP1252_HIGH: (string | undefined)[] = [
  "\u20AC", undefined, "\u201A", "\u0192", "\u201E", "\u2026", "\u2020",
  "\u2021", "\u02C6", "\u2030", "\u0160", "\u2039", "\u0152", undefined,
  "\u017D", undefined, undefined, "\u2018", "\u2019", "\u201C", "\u201D",
  "\u2022", "\u2013", "\u2014", "\u02DC", "\u2122", "\u0161", "\u203A",
  "\u0153", undefined, "\u017E", "\u0178",
];

function decodeWin1252(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0) break; // first NUL ends the string; padding is ignored
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b < 0xa0) out += CP1252_HIGH[b - 0x80] ?? "\uFFFD";
    else out += String.fromCharCode(b); // 0xA0..0xFF == Latin-1
  }
  return out;
}

function readString(bytes: Uint8Array, offset: number): string {
  const end = Math.min(offset + 32, bytes.length);
  return decodeWin1252(bytes.subarray(offset, end));
}

function u16be(bytes: Uint8Array, offset: number): number {
  if (offset + 2 > bytes.length) throw new PsidError("truncated header");
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u32be(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) throw new PsidError("truncated header");
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

/**
 * v5 variable-length metadata: name at +16, author/released follow their
 * predecessor's NUL (padding skipped). Returns null when the area does not
 * yield three non-empty fields — the caller then falls back to the fixed
 * 32-byte layout used by v1..v4.
 */
function parseV5Metadata(bytes: Uint8Array): { name: string; author: string; released: string } | null {
  const areaEnd = 0x76; // metadata area: +16..+75
  let pos = 0x10;
  const fields: number[][] = [];
  for (let f = 0; f < 3; f++) {
    // Skip padding NULs to the first non-null byte of the field.
    while (pos < areaEnd && bytes[pos] === 0) pos++;
    if (pos >= areaEnd) return null;
    const start = pos;
    while (pos < areaEnd && bytes[pos] !== 0) pos++;
    if (pos >= areaEnd) {
      // Only the last field may run to the end without a terminator.
      if (f < 2) return null;
      fields.push([start, pos]);
      break;
    }
    fields.push([start, pos]); // bytes[start..pos) plus the NUL at pos
    pos++; // consume the NUL
  }
  if (fields.length !== 3) return null;
  return {
    name: decodeWin1252(bytes.subarray(fields[0][0], fields[0][1])),
    author: decodeWin1252(bytes.subarray(fields[1][0], fields[1][1])),
    released: decodeWin1252(bytes.subarray(fields[2][0], fields[2][1])),
  };
}

export function parsePsid(bytes: Uint8Array): PsidFile {
  if (bytes.length < 6) throw new PsidError("file too short");
  const magicId =
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magicId !== "PSID" && magicId !== "RSID")
    throw new PsidError(`bad magic ${JSON.stringify(magicId)}`);
  const magic = magicId as "PSID" | "RSID";

  const version = u16be(bytes, 0x04);
  if (version < 1 || version > 5)
    throw new PsidError(`bad version ${version}`);
  if (magic === "RSID" && version < 2)
    throw new PsidError("RSID requires version 2..5");

  const dataOffset = u16be(bytes, 0x06);
  const expectedOffset = version === 1 ? 0x76 : 0x7c;
  if (dataOffset !== expectedOffset)
    throw new PsidError(
      `dataOffset ${dataOffset} does not match version ${version} (expected ${expectedOffset})`
    );

  let loadAddress = u16be(bytes, 0x08);
  const rawInit = u16be(bytes, 0x0a);
  const playAddress = u16be(bytes, 0x0c);
  const songs = u16be(bytes, 0x0e);
  if (songs < 1 || songs > 0x100)
    throw new PsidError(`songs out of range: ${songs}`);
  let startSong = u16be(bytes, 0x10);
  if (startSong < 1) startSong = 1; // players clamp, per VICE behavior
  if (startSong > songs) startSong = songs;
  const speed = u32be(bytes, 0x12);

  // --- flags (v2+) ---
  let flags = 0;
  let startPage = 0;
  let pageLength = 0;
  if (version >= 2) {
    if (bytes.length < 0x7c) throw new PsidError("truncated v2 header");
    flags = u16be(bytes, 0x76);
    startPage = bytes[0x78];
    pageLength = bytes[0x79];
    // +7A/+7B: second/third SID addresses (v3/v4) or multi-SID config (v5).
    // The pilot plays a single SID; parsed for completeness, unused.
  }
  const musPlayer = (flags & 0x0001) !== 0;
  const playSidSpecific = (flags & 0x0002) !== 0;
  const videoBits = (flags >> 2) & 0x03;
  const videoStd: VideoStd =
    videoBits === 1 ? "pal" : videoBits === 2 ? "ntsc" : videoBits === 3 ? "both" : "unknown";
  const modelBits = (flags >> 4) & 0x03;
  const sidModel: SidModel =
    modelBits === 1 ? "6581" : modelBits === 2 ? "8580" : modelBits === 3 ? "both" : "unknown";

  // --- strings ---
  let name: string;
  let author: string;
  let released: string;
  if (version === 5) {
    const v5 = parseV5Metadata(bytes);
    if (v5) {
      ({ name, author, released } = v5);
    } else {
      // Fall back to the fixed 32-byte layout.
      name = readString(bytes, 0x16);
      author = readString(bytes, 0x36);
      released = readString(bytes, 0x56);
    }
  } else {
    name = readString(bytes, 0x16);
    author = readString(bytes, 0x36);
    released = readString(bytes, 0x56);
  }

  // --- data section ---
  if (bytes.length < dataOffset) throw new PsidError("dataOffset past EOF");
  let payload = bytes.subarray(dataOffset);
  let loadAddressInData = false;
  if (loadAddress === 0) {
    if (payload.length < 2) throw new PsidError("missing load-address prefix");
    loadAddress = payload[0] | (payload[1] << 8); // little-endian
    loadAddressInData = true;
    payload = payload.subarray(2);
  }
  if (payload.length === 0) throw new PsidError("empty C64 payload");

  // v5 bit 10: song-length table occupies the final songs*4 bytes.
  let songLengths: Uint8Array | null = null;
  if (version === 5 && (flags & 0x0400) !== 0) {
    const tableSize = songs * 4;
    if (payload.length < tableSize)
      throw new PsidError("song-length table truncated");
    songLengths = payload.subarray(payload.length - tableSize);
    payload = payload.subarray(0, payload.length - tableSize);
  }

  // initAddress == 0: MUS data needs an external player; otherwise the
  // effective init address is the load address.
  if (rawInit === 0 && musPlayer)
    throw new PsidError("MUS-format tunes are not supported");
  const initAddress = rawInit === 0 ? loadAddress : rawInit;

  return {
    magic,
    version,
    dataOffset,
    loadAddress,
    loadAddressInData,
    initAddress,
    playAddress,
    songs,
    startSong,
    speed,
    name,
    author,
    released,
    flags,
    musPlayer,
    playSidSpecific,
    videoStd,
    sidModel,
    startPage,
    pageLength,
    data: payload,
    songLengths,
  };
}

/**
 * Speed bit for a song: 0 = VBI timing (50Hz PAL / 60Hz NTSC), 1 = CIA 1
 * timer A (60Hz). v1 and PlaySID-specific files cycle the 32 bits; other
 * v2+ files let bit 31 cover songs 32+.
 */
export function speedBit(file: PsidFile, song: number): 0 | 1 {
  const idx = song - 1;
  if (file.version === 1 || file.playSidSpecific)
    return ((file.speed >>> (idx % 32)) & 1) as 0 | 1;
  if (idx < 32) return ((file.speed >>> idx) & 1) as 0 | 1;
  return ((file.speed >>> 31) & 1) as 0 | 1;
}

/** Playback call rate in Hz for a song, given the machine's video standard. */
export function playRateHz(file: PsidFile, song: number, pal: boolean): number {
  return speedBit(file, song) === 1 ? 60 : pal ? 50 : 60;
}

/** CHSEN value the player MUST write for every init/play call (HVSC spec). */
export function bankForAddress(addr: number): number {
  if (addr < 0xa000) return 0x37; // I/O, Kernal-ROM, Basic-ROM
  if (addr < 0xd000) return 0x36; // I/O, Kernal-ROM
  if (addr >= 0xe000) return 0x35; // I/O only
  return 0x34; // RAM only
}

/** Decode a v5 BCD song-length entry: minutes, seconds, milliseconds. */
export function decodeSongLength(entry: Uint8Array): { mm: number; ss: number; ms: number } {
  const bcd = (b: number) => ((b >> 4) & 0x0f) * 10 + (b & 0x0f);
  return { mm: bcd(entry[0]), ss: bcd(entry[1]), ms: bcd(entry[2]) * 100 + bcd(entry[3]) };
}