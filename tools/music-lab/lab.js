"use strict";
(() => {
  // music/themes.ts
  var STEPS = 16;
  var n = (pattern) => {
    if (pattern.length !== STEPS) throw new Error("lane bar must have 16 steps");
    return pattern;
  };
  var rep = (bar, times) => Array.from({ length: times }, () => [...bar]);
  var R = null;
  var THEMES = {
    menu: {
      id: "menu",
      bpm: 120,
      bars: {
        bass: rep(n([45, R, 45, R, 52, R, 45, R, 43, R, 43, R, 50, R, 43, R]), 2),
        arp: rep(
          n([
            57,
            60,
            64,
            67,
            64,
            60,
            57,
            60,
            62,
            65,
            69,
            72,
            69,
            65,
            62,
            65
          ]),
          2
        ),
        pad: rep(n([57, R, R, R, R, R, R, R, 55, R, R, R, R, R, R, R]), 2),
        perc: rep(n([R, R, 76, R, R, R, 76, R, R, R, 76, R, R, R, 79, R]), 2)
      },
      base: { cutoff: 0.55, resonance: 0.25, volume: 0.6, attack: 3, release: 6, arp: 0.6, drum: 0.4 }
    },
    vn: {
      id: "vn",
      bpm: 84,
      bars: {
        bass: rep(n([41, R, R, R, R, R, R, R, 48, R, R, R, R, R, R, R]), 2),
        arp: rep(
          n([
            R,
            R,
            R,
            R,
            77,
            R,
            R,
            R,
            R,
            R,
            R,
            R,
            72,
            R,
            R,
            R
          ]),
          2
        ),
        pad: rep(n([53, R, R, R, R, R, R, R, 57, R, R, R, R, R, R, R]), 2),
        perc: rep(n([R, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2)
      },
      base: { cutoff: 0.35, resonance: 0.1, volume: 0.45, attack: 8, release: 12, arp: 0.25, drum: 0 }
    },
    combat: {
      id: "combat",
      bpm: 140,
      bars: {
        bass: rep(n([45, 45, 57, 45, 45, 57, 45, 57, 43, 43, 55, 43, 43, 55, 43, 55]), 2),
        arp: rep(
          n([
            69,
            72,
            76,
            72,
            69,
            72,
            76,
            79,
            67,
            71,
            74,
            71,
            67,
            71,
            74,
            76
          ]),
          2
        ),
        pad: rep(n([57, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2),
        perc: rep(n([R, R, 81, R, 76, R, 81, R, R, R, 81, R, 76, R, 84, R]), 2)
      },
      base: { cutoff: 0.7, resonance: 0.4, volume: 0.75, attack: 1, release: 3, arp: 0.85, drum: 0.7 }
    },
    hunt: {
      id: "hunt",
      bpm: 168,
      bars: {
        // phrygian gallop on D with the flat-second bite
        bass: rep(n([38, 38, 50, 38, 39, 39, 51, 39, 38, 38, 50, 38, 43, 43, 55, 43]), 2),
        arp: rep(
          n([
            62,
            65,
            69,
            65,
            62,
            65,
            69,
            74,
            60,
            64,
            67,
            64,
            60,
            64,
            67,
            72
          ]),
          2
        ),
        pad: rep(n([50, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2),
        perc: rep(n([84, R, 84, R, 79, R, 84, R, 84, R, 84, R, 79, R, 86, R]), 2)
      },
      base: { cutoff: 0.8, resonance: 0.55, volume: 0.85, attack: 0, release: 2, arp: 1, drum: 0.85 }
    },
    chess: {
      id: "chess",
      bpm: 112,
      bars: {
        // modal ostinato with the minor-2nd tension of the lattice
        bass: rep(n([40, R, 40, 46, R, 40, R, 46, R, 40, 40, 46, R, 40, R, 46]), 2),
        arp: rep(
          n([
            R,
            64,
            R,
            65,
            R,
            64,
            R,
            71,
            R,
            64,
            R,
            65,
            R,
            72,
            R,
            71
          ]),
          2
        ),
        pad: rep(n([52, R, R, R, R, R, R, R, 53, R, R, R, R, R, R, R]), 2),
        perc: rep(n([R, R, R, R, 78, R, R, R, R, R, R, R, 78, R, R, R]), 2)
      },
      base: { cutoff: 0.5, resonance: 0.6, volume: 0.65, attack: 4, release: 8, arp: 0.5, drum: 0.35 }
    },
    gameover: {
      id: "gameover",
      bpm: 70,
      bars: {
        bass: rep(n([45, R, R, R, R, R, R, R, 43, R, R, R, R, R, R, R]), 2),
        arp: rep(
          n([
            69,
            R,
            R,
            R,
            67,
            R,
            R,
            R,
            65,
            R,
            R,
            R,
            62,
            R,
            R,
            R
          ]),
          2
        ),
        pad: rep(n([45, R, R, R, R, R, R, R, 43, R, R, R, R, R, R, R]), 2),
        perc: rep(n([R, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2)
      },
      base: { cutoff: 0.3, resonance: 0.15, volume: 0.5, attack: 10, release: 14, arp: 0.2, drum: 0 }
    }
  };

  // music/director.ts
  var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
  var clampi = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
  var Director = class {
    theme = THEMES.menu;
    pending = null;
    pos = 0;
    // musical position in 16th steps (float)
    lastStep = -1;
    bar = 0;
    transitionT = 0;
    intensity = 0.4;
    targetIntensity = 0.4;
    params;
    rng;
    constructor(seed = 1) {
      this.rng = seed >>> 0 || 1;
      this.params = this.rawParams(0.4);
    }
    setMood(m) {
      this.targetIntensity = clamp01(m.intensity);
      this.pending = m.zone !== this.theme.id ? m.zone : null;
    }
    get themeId() {
      return this.theme.id;
    }
    /** Absolute 16th-step clock (monotonic across theme switches). */
    get stepAbs() {
      return this.lastStep;
    }
    /** Currently smoothed params (for visualizers). */
    get paramsNow() {
      return { ...this.params };
    }
    /** Transition window progress: 1 right after a switch, 0 when settled. */
    get transition() {
      return this.transitionT;
    }
    /** Deterministic xorshift32 for fill/density gates. */
    nextRand() {
      let x = this.rng;
      x ^= x << 13;
      x >>>= 0;
      x ^= x >> 17;
      x ^= x << 5;
      x >>>= 0;
      this.rng = x;
      return x / 4294967296;
    }
    rawParams(intensity) {
      const b = this.theme.base;
      const i = clamp01(intensity);
      return {
        cutoff: clamp01(b.cutoff + i * 0.3),
        resonance: clamp01(b.resonance + i * 0.35),
        volume: clamp01(b.volume + i * 0.25),
        attack: clampi(Math.round(b.attack * (1 - i * 0.5)), 0, 15),
        release: clampi(Math.round(b.release * (1 - i * 0.4)), 0, 15)
      };
    }
    smoothParams(dt) {
      const tgt = this.rawParams(this.intensity);
      if (this.transitionT > 0) {
        const sweep = Math.sin(this.transitionT * Math.PI) * 0.25;
        tgt.cutoff = clamp01(tgt.cutoff + sweep);
        tgt.resonance = clamp01(tgt.resonance + sweep * 0.5);
      }
      const k = 1 - Math.exp(-dt * 6);
      this.params = {
        cutoff: this.params.cutoff + (tgt.cutoff - this.params.cutoff) * k,
        resonance: this.params.resonance + (tgt.resonance - this.params.resonance) * k,
        volume: this.params.volume + (tgt.volume - this.params.volume) * k,
        attack: this.params.attack + (tgt.attack - this.params.attack) * k,
        release: this.params.release + (tgt.release - this.params.release) * k
      };
    }
    /** Advance the musical clock by dt seconds and emit what happened. */
    update(dt) {
      const sps = this.theme.bpm / 60 * 4;
      this.pos += dt * sps;
      this.intensity += (this.targetIntensity - this.intensity) * (1 - Math.exp(-dt * 2));
      if (this.transitionT > 0) this.transitionT = Math.max(0, this.transitionT - dt * sps / STEPS);
      const notes = [];
      let switched = null;
      while (Math.floor(this.pos) > this.lastStep) {
        this.lastStep = Math.floor(this.pos);
        const step = this.lastStep % STEPS;
        if (step === 0 && this.pending) {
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
        transitionT: this.transitionT
      };
    }
    /** Notes triggered on one 16th step, shaped by intensity + density gates. */
    stepNotes(step, abs) {
      const t = this.theme;
      const i = this.intensity;
      const bar = Math.floor(abs / STEPS) % t.bars.bass.length;
      const out = [];
      const push = (lane, pitch, velBase, steps) => {
        if (pitch == null) return;
        out.push({ lane, pitch, vel: clampi(Math.round(velBase), 1, 127), steps });
      };
      push("bass", t.bars.bass[bar][step], 70 + i * 40, 1);
      const arpDiv = t.base.arp * (0.5 + i * 0.5);
      if (step % 2 === 0 || this.nextRand() < arpDiv) {
        push("arp", t.bars.arp[bar][step], 60 + i * 45, 1);
      }
      const padNote = t.bars.pad[bar][step];
      if (padNote != null) push("pad", padNote, 45 + i * 25, STEPS);
      const dens = t.base.drum * (0.4 + i * 0.6);
      if (dens > 0 && t.bars.perc[bar][step] != null) {
        if (step % 4 === 0 || this.nextRand() < dens) {
          push("perc", t.bars.perc[bar][step], 55 + i * 50, 1);
        }
      }
      return out;
    }
  };

  // music/psid.ts
  var PsidError = class extends Error {
  };
  var CP1252_HIGH = [
    "\u20AC",
    void 0,
    "\u201A",
    "\u0192",
    "\u201E",
    "\u2026",
    "\u2020",
    "\u2021",
    "\u02C6",
    "\u2030",
    "\u0160",
    "\u2039",
    "\u0152",
    void 0,
    "\u017D",
    void 0,
    void 0,
    "\u2018",
    "\u2019",
    "\u201C",
    "\u201D",
    "\u2022",
    "\u2013",
    "\u2014",
    "\u02DC",
    "\u2122",
    "\u0161",
    "\u203A",
    "\u0153",
    void 0,
    "\u017E",
    "\u0178"
  ];
  function decodeWin1252(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b === 0) break;
      if (b < 128) out += String.fromCharCode(b);
      else if (b < 160) out += CP1252_HIGH[b - 128] ?? "\uFFFD";
      else out += String.fromCharCode(b);
    }
    return out;
  }
  function readString(bytes, offset) {
    const end = Math.min(offset + 32, bytes.length);
    return decodeWin1252(bytes.subarray(offset, end));
  }
  function u16be(bytes, offset) {
    if (offset + 2 > bytes.length) throw new PsidError("truncated header");
    return bytes[offset] << 8 | bytes[offset + 1];
  }
  function u32be(bytes, offset) {
    if (offset + 4 > bytes.length) throw new PsidError("truncated header");
    return (bytes[offset] << 24 | bytes[offset + 1] << 16 | bytes[offset + 2] << 8 | bytes[offset + 3]) >>> 0;
  }
  function parseV5Metadata(bytes) {
    const areaEnd = 118;
    let pos = 16;
    const fields = [];
    for (let f = 0; f < 3; f++) {
      while (pos < areaEnd && bytes[pos] === 0) pos++;
      if (pos >= areaEnd) return null;
      const start = pos;
      while (pos < areaEnd && bytes[pos] !== 0) pos++;
      if (pos >= areaEnd) {
        if (f < 2) return null;
        fields.push([start, pos]);
        break;
      }
      fields.push([start, pos]);
      pos++;
    }
    if (fields.length !== 3) return null;
    return {
      name: decodeWin1252(bytes.subarray(fields[0][0], fields[0][1])),
      author: decodeWin1252(bytes.subarray(fields[1][0], fields[1][1])),
      released: decodeWin1252(bytes.subarray(fields[2][0], fields[2][1]))
    };
  }
  function parsePsid(bytes) {
    if (bytes.length < 6) throw new PsidError("file too short");
    const magicId = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magicId !== "PSID" && magicId !== "RSID")
      throw new PsidError(`bad magic ${JSON.stringify(magicId)}`);
    const magic = magicId;
    const version = u16be(bytes, 4);
    if (version < 1 || version > 5)
      throw new PsidError(`bad version ${version}`);
    if (magic === "RSID" && version < 2)
      throw new PsidError("RSID requires version 2..5");
    const dataOffset = u16be(bytes, 6);
    const expectedOffset = version === 1 ? 118 : 124;
    if (dataOffset !== expectedOffset)
      throw new PsidError(
        `dataOffset ${dataOffset} does not match version ${version} (expected ${expectedOffset})`
      );
    let loadAddress = u16be(bytes, 8);
    const rawInit = u16be(bytes, 10);
    const playAddress = u16be(bytes, 12);
    const songs = u16be(bytes, 14);
    if (songs < 1 || songs > 256)
      throw new PsidError(`songs out of range: ${songs}`);
    let startSong = u16be(bytes, 16);
    if (startSong < 1) startSong = 1;
    if (startSong > songs) startSong = songs;
    const speed2 = u32be(bytes, 18);
    let flags = 0;
    let startPage = 0;
    let pageLength = 0;
    if (version >= 2) {
      if (bytes.length < 124) throw new PsidError("truncated v2 header");
      flags = u16be(bytes, 118);
      startPage = bytes[120];
      pageLength = bytes[121];
    }
    const musPlayer = (flags & 1) !== 0;
    const playSidSpecific = (flags & 2) !== 0;
    const videoBits = flags >> 2 & 3;
    const videoStd = videoBits === 1 ? "pal" : videoBits === 2 ? "ntsc" : videoBits === 3 ? "both" : "unknown";
    const modelBits = flags >> 4 & 3;
    const sidModel = modelBits === 1 ? "6581" : modelBits === 2 ? "8580" : modelBits === 3 ? "both" : "unknown";
    let name;
    let author;
    let released;
    if (version === 5) {
      const v5 = parseV5Metadata(bytes);
      if (v5) {
        ({ name, author, released } = v5);
      } else {
        name = readString(bytes, 22);
        author = readString(bytes, 54);
        released = readString(bytes, 86);
      }
    } else {
      name = readString(bytes, 22);
      author = readString(bytes, 54);
      released = readString(bytes, 86);
    }
    if (bytes.length < dataOffset) throw new PsidError("dataOffset past EOF");
    let payload = bytes.subarray(dataOffset);
    let loadAddressInData = false;
    if (loadAddress === 0) {
      if (payload.length < 2) throw new PsidError("missing load-address prefix");
      loadAddress = payload[0] | payload[1] << 8;
      loadAddressInData = true;
      payload = payload.subarray(2);
    }
    if (payload.length === 0) throw new PsidError("empty C64 payload");
    let songLengths = null;
    if (version === 5 && (flags & 1024) !== 0) {
      const tableSize = songs * 4;
      if (payload.length < tableSize)
        throw new PsidError("song-length table truncated");
      songLengths = payload.subarray(payload.length - tableSize);
      payload = payload.subarray(0, payload.length - tableSize);
    }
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
      speed: speed2,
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
      songLengths
    };
  }
  function speedBit(file, song) {
    const idx = song - 1;
    if (file.version === 1 || file.playSidSpecific)
      return file.speed >>> idx % 32 & 1;
    if (idx < 32) return file.speed >>> idx & 1;
    return file.speed >>> 31 & 1;
  }
  function playRateHz(file, song, pal) {
    return speedBit(file, song) === 1 ? 60 : pal ? 50 : 60;
  }
  function bankForAddress(addr) {
    if (addr < 40960) return 55;
    if (addr < 53248) return 54;
    if (addr >= 57344) return 53;
    return 52;
  }

  // music/cpu6502.ts
  var ST_C = 1;
  var ST_Z = 2;
  var ST_I = 4;
  var ST_D = 8;
  var ST_B = 16;
  var ST_U = 32;
  var ST_V = 64;
  var ST_N = 128;
  var M_IMP = 0;
  var M_IMM = 1;
  var M_ZP = 2;
  var M_ZPX = 3;
  var M_ZPY = 4;
  var M_ABS = 5;
  var M_ABSX = 6;
  var M_ABSY = 7;
  var M_INDX = 8;
  var M_INDY = 9;
  var M_IND = 10;
  var M_REL = 11;
  var M_ACC = 12;
  var K_NOP = 0;
  var K_JAM = 1;
  var K_LDA = 2;
  var K_LDX = 3;
  var K_LDY = 4;
  var K_STA = 5;
  var K_STX = 6;
  var K_STY = 7;
  var K_SAX = 8;
  var K_TAX = 9;
  var K_TAY = 10;
  var K_TSX = 11;
  var K_TXA = 12;
  var K_TYA = 13;
  var K_TXS = 14;
  var K_INX = 15;
  var K_DEX = 16;
  var K_INY = 17;
  var K_DEY = 18;
  var K_ADC = 19;
  var K_SBC = 20;
  var K_CMP = 21;
  var K_CPX = 22;
  var K_CPY = 23;
  var K_AND = 24;
  var K_ORA = 25;
  var K_EOR = 26;
  var K_INC = 27;
  var K_DEC = 28;
  var K_ASL = 29;
  var K_LSR = 30;
  var K_ROL = 31;
  var K_ROR = 32;
  var K_BIT = 33;
  var K_JMP = 34;
  var K_JSR = 35;
  var K_RTS = 36;
  var K_RTI = 37;
  var K_BRK = 38;
  var K_BPL = 39;
  var K_BMI = 40;
  var K_BVC = 41;
  var K_BVS = 42;
  var K_BCC = 43;
  var K_BCS = 44;
  var K_BNE = 45;
  var K_BEQ = 46;
  var K_PHP = 47;
  var K_PLP = 48;
  var K_PHA = 49;
  var K_PLA = 50;
  var K_CLC = 51;
  var K_SEC = 52;
  var K_CLI = 53;
  var K_SEI = 54;
  var K_CLV = 55;
  var K_CLD = 56;
  var K_SED = 57;
  var K_SLO = 58;
  var K_RLA = 59;
  var K_SRE = 60;
  var K_RRA = 61;
  var K_DCP = 62;
  var K_ISB = 63;
  var K_LAX = 64;
  var K_ANC = 65;
  var K_ALR = 66;
  var K_ARR = 67;
  var K_AXS = 68;
  var K_USBC = 69;
  var K_LAS = 70;
  var K_XAA = 71;
  var K_LXA = 72;
  var K_SHXHI = 73;
  var MODES = Uint8Array.from([
    // 0x
    0,
    8,
    0,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    12,
    1,
    5,
    5,
    5,
    5,
    // 1x
    11,
    9,
    0,
    9,
    3,
    3,
    3,
    3,
    0,
    7,
    1,
    7,
    6,
    6,
    6,
    6,
    // 2x
    5,
    8,
    0,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    12,
    1,
    5,
    5,
    5,
    5,
    // 3x
    11,
    9,
    0,
    9,
    3,
    3,
    3,
    3,
    0,
    7,
    1,
    7,
    6,
    6,
    6,
    6,
    // 4x
    0,
    8,
    0,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    12,
    1,
    5,
    5,
    5,
    5,
    // 5x
    11,
    9,
    0,
    9,
    3,
    3,
    3,
    3,
    0,
    7,
    1,
    7,
    6,
    6,
    6,
    6,
    // 6x
    0,
    8,
    0,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    12,
    1,
    10,
    5,
    5,
    5,
    // 7x
    11,
    9,
    0,
    9,
    3,
    3,
    3,
    3,
    0,
    7,
    1,
    7,
    6,
    6,
    6,
    6,
    // 8x
    1,
    8,
    1,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    0,
    1,
    5,
    5,
    5,
    5,
    // 9x
    11,
    9,
    0,
    9,
    3,
    3,
    4,
    4,
    0,
    7,
    0,
    7,
    6,
    6,
    6,
    6,
    // Ax
    1,
    8,
    1,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    0,
    1,
    5,
    5,
    5,
    5,
    // Bx
    11,
    9,
    0,
    9,
    3,
    3,
    4,
    4,
    0,
    7,
    0,
    7,
    6,
    6,
    7,
    6,
    // Cx
    1,
    8,
    1,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    0,
    1,
    5,
    5,
    5,
    5,
    // Dx
    11,
    9,
    0,
    9,
    3,
    3,
    3,
    3,
    0,
    7,
    1,
    7,
    6,
    6,
    6,
    6,
    // Ex
    1,
    8,
    1,
    8,
    2,
    2,
    2,
    2,
    0,
    1,
    0,
    1,
    5,
    5,
    5,
    5,
    // Fx
    11,
    9,
    0,
    9,
    3,
    3,
    3,
    3,
    0,
    7,
    1,
    7,
    6,
    6,
    6,
    6
  ]);
  var KINDS = Uint8Array.from([
    // 0x: brk, ora(ix), jam, slo(ix), nop zp, ora zp, asl zp, slo zp, php, ora#, asl a, anc#, nop abs, ora abs, asl abs, slo abs
    38,
    25,
    1,
    58,
    0,
    25,
    29,
    58,
    47,
    25,
    29,
    65,
    0,
    25,
    29,
    58,
    // 1x: bpl, ora(iy), jam, slo(iy), nop zx, ora zx, asl zx, slo zx, clc, ora ay, nop#imm, slo ay, nop ax, ora ax, asl ax, slo ax
    39,
    25,
    1,
    58,
    0,
    25,
    29,
    58,
    51,
    25,
    0,
    58,
    0,
    25,
    29,
    58,
    // 2x: jsr, and(ix), jam, rla(ix), bit zp, and zp, rol zp, rla zp, plp, and#, rol a, anc#, bit abs, and abs, rol abs, rla abs
    35,
    24,
    1,
    59,
    33,
    24,
    31,
    59,
    48,
    24,
    31,
    65,
    33,
    24,
    31,
    59,
    // 3x: bmi, and(iy), jam, rla(iy), nop zx, and zx, rol zx, rla zx, sec, and ay, nop#imm, rla ay, nop ax, and ax, rol ax, rla ax
    40,
    24,
    1,
    59,
    0,
    24,
    31,
    59,
    52,
    24,
    0,
    59,
    0,
    24,
    31,
    59,
    // 4x: rti, eor(ix), jam, sre(ix), nop zp, eor zp, lsr zp, sre zp, pha, eor#, lsr a, alr#, jmp abs, eor abs, lsr abs, sre abs
    37,
    26,
    1,
    60,
    0,
    26,
    30,
    60,
    49,
    26,
    30,
    66,
    34,
    26,
    30,
    60,
    // 5x: bvc, eor(iy), jam, sre(iy), nop zx, eor zx, lsr zx, sre zx, cli, eor ay, nop#imm, sre ay, nop ax, eor ax, lsr ax, sre ax
    41,
    26,
    1,
    60,
    0,
    26,
    30,
    60,
    53,
    26,
    0,
    60,
    0,
    26,
    30,
    60,
    // 6x: rts, adc(ix), jam, rra(ix), nop zp, adc zp, ror zp, rra zp, pla, adc#, ror a, arr#, jmp (ind), adc abs, ror abs, rra abs
    36,
    19,
    1,
    61,
    0,
    19,
    32,
    61,
    50,
    19,
    32,
    67,
    34,
    19,
    32,
    61,
    // 7x: bvs, adc(iy), jam, rra(iy), nop zx, adc zx, ror zx, rra zx, sei, adc ay, nop#imm, rra ay, nop ax, adc ax, ror ax, rra ax
    42,
    19,
    1,
    61,
    0,
    19,
    32,
    61,
    54,
    19,
    0,
    61,
    0,
    19,
    32,
    61,
    // 8x: nop#imm, sta(ix), nop#imm, sax(ix), sty zp, sta zp, stx zp, sax zp, dey, nop#imm, txa, xaa#, sty abs, sta abs, stx abs, sax abs
    0,
    5,
    0,
    8,
    7,
    5,
    6,
    8,
    18,
    0,
    12,
    71,
    7,
    5,
    6,
    8,
    // 9x: bcc, sta(iy), jam, sha(iy), sty zx, sta zx, stx zy, sax zy, tya, sta ay, txs, shs ay, shy ay, sta ax, shx ax, shs ay
    43,
    5,
    1,
    73,
    7,
    5,
    6,
    8,
    13,
    5,
    14,
    73,
    73,
    5,
    73,
    73,
    // Ax: ldy#, lda(ix), ldx#, lax(ix), ldy zp, lda zp, ldx zp, lax zp, tay, lda#, tax, lxa#, ldy abs, lda abs, ldx abs, lax abs
    4,
    2,
    3,
    64,
    4,
    2,
    3,
    64,
    10,
    2,
    9,
    72,
    4,
    2,
    3,
    64,
    // Bx: bcs, lda(iy), jam, lax(iy), ldy zx, lda zx, ldx zy, lax zy, clv, lda ay, tsx, las ay, ldy ax, lda ax, ldx ay, lax ax
    44,
    2,
    1,
    64,
    4,
    2,
    3,
    64,
    55,
    2,
    11,
    70,
    4,
    2,
    3,
    64,
    // Cx: cpy#, cmp(ix), nop#imm, dcp(ix), cpy zp, cmp zp, dec zp, dcp zp, iny, cmp#, dex, axs#, cpy abs, cmp abs, dec abs, dcp abs
    23,
    21,
    0,
    62,
    23,
    21,
    28,
    62,
    17,
    21,
    16,
    68,
    23,
    21,
    28,
    62,
    // Dx: bne, cmp(iy), jam, dcp(iy), nop zx, cmp zx, dec zx, dcp zx, cld, cmp ay, nop#imm, dcp ay, nop ax, cmp ax, dec ax, dcp ax
    45,
    21,
    1,
    62,
    0,
    21,
    28,
    62,
    56,
    21,
    0,
    62,
    0,
    21,
    28,
    62,
    // Ex: cpx#, sbc(ix), nop#imm, isb(ix), cpx zp, sbc zp, inc zp, isb zp, inx, sbc#, nop, usbc#, cpx abs, sbc abs, inc abs, isb abs
    22,
    20,
    0,
    63,
    22,
    20,
    27,
    63,
    15,
    20,
    0,
    69,
    22,
    20,
    27,
    63,
    // Fx: beq, sbc(iy), jam, isb(iy), nop zx, sbc zx, inc zx, isb zx, sed, sbc ay, nop#imm, isb ay, nop ax, sbc ax, inc ax, isb ax
    46,
    20,
    1,
    63,
    0,
    20,
    27,
    63,
    57,
    20,
    0,
    63,
    0,
    20,
    27,
    63
  ]);
  var CPU6502 = class {
    mem;
    a = 0;
    x = 0;
    y = 0;
    pc = 0;
    sp = 253;
    status = ST_I | ST_U;
    halted = false;
    cycles = 0;
    io = null;
    irqPending = false;
    nmiPending = false;
    pageCross = false;
    constructor(mem) {
      this.mem = new Uint8Array(65536);
      if (mem) this.mem.set(mem.subarray(0, 65536));
    }
    // -- memory ------------------------------------------------------------
    read8(addr) {
      const v = this.io?.read?.(addr & 65535);
      if (v !== void 0) return v & 255;
      return this.mem[addr & 65535];
    }
    write8(addr, value) {
      if (this.io?.write?.(addr & 65535, value & 255)) return;
      this.mem[addr & 65535] = value & 255;
    }
    read16(addr) {
      return this.read8(addr) | this.read8(addr + 1 & 65535) << 8;
    }
    push(value) {
      this.mem[256 + this.sp] = value & 255;
      this.sp = this.sp - 1 & 255;
    }
    pull() {
      this.sp = this.sp + 1 & 255;
      return this.mem[256 + this.sp];
    }
    // -- flags -------------------------------------------------------------
    setNZ(value) {
      this.status = this.status & ~(ST_N | ST_Z) | value & ST_N | (value === 0 ? ST_Z : 0);
    }
    setCarry(on) {
      this.status = on ? this.status | ST_C : this.status & ~ST_C;
    }
    get carry() {
      return this.status & ST_C;
    }
    // -- addressing --------------------------------------------------------
    zp() {
      return this.read8(this.pc++);
    }
    abs() {
      const lo = this.read8(this.pc++);
      return lo | this.read8(this.pc++) << 8;
    }
    absX() {
      const base = this.abs();
      const addr = base + this.x & 65535;
      if ((base & 65280) !== (addr & 65280)) this.pageCross = true;
      return addr;
    }
    absY() {
      const base = this.abs();
      const addr = base + this.y & 65535;
      if ((base & 65280) !== (addr & 65280)) this.pageCross = true;
      return addr;
    }
    /** (zp,X): zero-page pointer + X, then 16-bit indirect read. */
    preIndX() {
      const ptr = this.zp() + this.x & 255;
      return this.read8(ptr) | this.read8(ptr + 1 & 255) << 8;
    }
    /** (zp),Y: 16-bit indirect read from zp, then + Y. */
    postIndY() {
      const z = this.zp();
      const base = this.read8(z) | this.read8(z + 1 & 255) << 8;
      const addr = base + this.y & 65535;
      if ((base & 65280) !== (addr & 65280)) this.pageCross = true;
      return addr;
    }
    /**
     * ($xxxx): 16-bit indirect. The 6502 wraps the high-byte fetch within the
     * pointer's page (the famous $xxFF boundary quirk): ptr $37FF reads $37FF
     * and $3700, NOT $3800.
     */
    absInd() {
      const ptr = this.abs();
      const hiPtr = ptr & 65280 | ptr + 1 & 255;
      return this.read8(ptr) | this.read8(hiPtr) << 8;
    }
    // -- ALU ---------------------------------------------------------------
    adc(value) {
      if (this.status & ST_D) {
        const c2 = this.carry;
        let lo = (this.a & 15) + (value & 15) + c2;
        let hi = (this.a >> 4) + (value >> 4);
        if (lo > 9) {
          lo -= 10;
          hi += 1;
        }
        let carry = false;
        if (hi > 9) {
          hi -= 10;
          carry = true;
        }
        const result2 = (hi << 4 | lo) & 255;
        const v2 = ~(this.a ^ value) & (this.a ^ result2) & 128 ? ST_V : 0;
        this.a = result2;
        this.setNZ(result2);
        this.setCarry(carry);
        this.status = this.status & ~ST_V | v2;
        return;
      }
      const c = this.carry;
      const sum = this.a + value + c;
      const result = sum & 255;
      const v = ~(this.a ^ value) & (this.a ^ result) & 128 ? ST_V : 0;
      this.a = result;
      this.setNZ(result);
      this.setCarry(sum > 255);
      this.status = this.status & ~ST_V | v;
    }
    sbc(value) {
      if (this.status & ST_D) {
        const borrow2 = this.carry ? 0 : 1;
        let lo = (this.a & 15) - (value & 15) - borrow2;
        let hi = (this.a >> 4) - (value >> 4);
        if (lo < 0) {
          lo += 10;
          hi -= 1;
        }
        let under = false;
        if (hi < 0) {
          hi += 10;
          under = true;
        }
        const result2 = (hi << 4 | lo) & 255;
        const v2 = (this.a ^ value) & (this.a ^ result2) & 128 ? ST_V : 0;
        this.a = result2;
        this.setNZ(result2);
        this.setCarry(!under);
        this.status = this.status & ~ST_V | v2;
        return;
      }
      const borrow = this.carry ? 0 : 1;
      const sum = this.a - value - borrow;
      const result = sum & 255;
      const v = (this.a ^ value) & (this.a ^ result) & 128 ? ST_V : 0;
      this.a = result;
      this.setNZ(result);
      this.setCarry(sum >= 0);
      this.status = this.status & ~ST_V | v;
    }
    compare(left, value) {
      const r = left - value & 255;
      this.setNZ(r);
      this.setCarry(left >= value);
    }
    // -- read-modify-write helpers ------------------------------------------
    rmw(addr, op) {
      const old = this.read8(addr);
      this.write8(addr, old);
      const value = op(old) & 255;
      this.write8(addr, value);
      return value;
    }
    aslM(value) {
      this.setCarry((value & 128) !== 0);
      return value << 1 & 255;
    }
    lsrM(value) {
      this.setCarry((value & 1) !== 0);
      return value >> 1;
    }
    rolM(value) {
      const out = (value << 1 | this.carry) & 255;
      this.setCarry((value & 128) !== 0);
      return out;
    }
    rorM(value) {
      const out = (value >> 1 | this.carry << 7) & 255;
      this.setCarry((value & 1) !== 0);
      return out;
    }
    // -- interrupts / reset ---------------------------------------------------
    requestIrq() {
      this.irqPending = true;
    }
    requestNmi() {
      this.nmiPending = true;
    }
    doInterrupt(vector, maskI) {
      this.push(this.pc >> 8 & 255);
      this.push(this.pc & 255);
      this.push(this.status | ST_B | ST_U);
      if (maskI) this.status |= ST_I;
      this.pc = this.read16(vector);
      this.cycles += 7;
    }
    reset() {
      this.halted = false;
      this.irqPending = false;
      this.nmiPending = false;
      this.status = ST_I | ST_U;
      this.pc = this.read16(65532);
    }
    // -- one instruction -----------------------------------------------------
    /** Execute one instruction; returns its cycle count. */
    step() {
      if (this.halted) return 0;
      if (this.nmiPending) {
        this.nmiPending = false;
        this.doInterrupt(65530, false);
        return 13;
      }
      if (this.irqPending && !(this.status & ST_I)) {
        this.irqPending = false;
        this.doInterrupt(65534, true);
        return 10;
      }
      const before = this.cycles;
      this.pageCross = false;
      const op = this.read8(this.pc++);
      const mode = MODES[op];
      const kind = KINDS[op];
      let addr = 0;
      let immValue = 0;
      let pageCrossed = false;
      switch (mode) {
        case M_IMP:
        case M_ACC:
        case M_IND:
          break;
        case M_IMM:
          immValue = this.read8(this.pc++);
          break;
        case M_ZP:
          addr = this.zp();
          break;
        case M_ZPX:
          addr = this.zp() + this.x & 255;
          break;
        case M_ZPY:
          addr = this.zp() + this.y & 255;
          break;
        case M_ABS:
          addr = this.abs();
          break;
        case M_ABSX:
          addr = this.absX();
          pageCrossed = this.pageCross;
          break;
        case M_ABSY:
          addr = this.absY();
          pageCrossed = this.pageCross;
          break;
        case M_INDX:
          addr = this.preIndX();
          break;
        case M_INDY:
          addr = this.postIndY();
          pageCrossed = this.pageCross;
          break;
        case M_REL: {
          const off = this.read8(this.pc++) << 24 >> 24;
          let taken = false;
          switch (kind) {
            case K_BPL:
              taken = !(this.status & ST_N);
              break;
            case K_BMI:
              taken = !!(this.status & ST_N);
              break;
            case K_BVC:
              taken = !(this.status & ST_V);
              break;
            case K_BVS:
              taken = !!(this.status & ST_V);
              break;
            case K_BCC:
              taken = !(this.status & ST_C);
              break;
            case K_BCS:
              taken = !!(this.status & ST_C);
              break;
            case K_BNE:
              taken = !(this.status & ST_Z);
              break;
            case K_BEQ:
              taken = !!(this.status & ST_Z);
              break;
          }
          const target = this.pc + off & 65535;
          if (taken) {
            if ((this.pc & 65280) !== (target & 65280)) this.cycles += 1;
            this.cycles += 1;
            this.pc = target;
          } else {
            this.cycles += 2;
          }
          return this.cycles - before;
        }
      }
      const operand = mode === M_IMM ? immValue : this.read8(addr);
      switch (kind) {
        case K_NOP:
          break;
        case K_JAM:
          this.halted = true;
          break;
        case K_LDA:
          this.a = operand;
          this.setNZ(this.a);
          break;
        case K_LDX:
          this.x = operand;
          this.setNZ(this.x);
          break;
        case K_LDY:
          this.y = operand;
          this.setNZ(this.y);
          break;
        case K_STA:
          this.write8(addr, this.a);
          break;
        case K_STX:
          this.write8(addr, this.x);
          break;
        case K_STY:
          this.write8(addr, this.y);
          break;
        case K_SAX:
          this.write8(addr, this.a & this.x);
          break;
        case K_TAX:
          this.x = this.a;
          this.setNZ(this.x);
          break;
        case K_TAY:
          this.y = this.a;
          this.setNZ(this.y);
          break;
        case K_TSX:
          this.x = this.sp;
          this.setNZ(this.x);
          break;
        case K_TXA:
          this.a = this.x;
          this.setNZ(this.a);
          break;
        case K_TYA:
          this.a = this.y;
          this.setNZ(this.a);
          break;
        case K_TXS:
          this.sp = this.x;
          break;
        case K_INX:
          this.x = this.x + 1 & 255;
          this.setNZ(this.x);
          break;
        case K_DEX:
          this.x = this.x - 1 & 255;
          this.setNZ(this.x);
          break;
        case K_INY:
          this.y = this.y + 1 & 255;
          this.setNZ(this.y);
          break;
        case K_DEY:
          this.y = this.y - 1 & 255;
          this.setNZ(this.y);
          break;
        case K_ADC:
          this.adc(operand);
          break;
        case K_SBC:
        case K_USBC:
          this.sbc(operand);
          break;
        case K_CMP:
          this.compare(this.a, operand);
          break;
        case K_CPX:
          this.compare(this.x, operand);
          break;
        case K_CPY:
          this.compare(this.y, operand);
          break;
        case K_AND:
          this.a &= operand;
          this.setNZ(this.a);
          break;
        case K_ORA:
          this.a |= operand;
          this.setNZ(this.a);
          break;
        case K_EOR:
          this.a ^= operand;
          this.setNZ(this.a);
          break;
        case K_BIT: {
          const r = this.a & operand;
          this.status = this.status & ~(ST_N | ST_V | ST_Z) | operand & ST_N | operand & ST_V | (r === 0 ? ST_Z : 0);
          break;
        }
        case K_INC: {
          const v = this.rmw(addr, (m) => m + 1 & 255);
          this.setNZ(v);
          break;
        }
        case K_DEC: {
          const v = this.rmw(addr, (m) => m - 1 & 255);
          this.setNZ(v);
          break;
        }
        case K_ASL:
          if (mode === M_ACC) {
            this.setCarry((this.a & 128) !== 0);
            this.a = this.a << 1 & 255;
            this.setNZ(this.a);
          } else {
            const v = this.rmw(addr, (m) => this.aslM(m));
            this.setNZ(v);
          }
          break;
        case K_LSR:
          if (mode === M_ACC) {
            this.setCarry((this.a & 1) !== 0);
            this.a >>= 1;
            this.setNZ(this.a);
          } else {
            const v = this.rmw(addr, (m) => this.lsrM(m));
            this.setNZ(v);
          }
          break;
        case K_ROL:
          if (mode === M_ACC) {
            const out = (this.a << 1 | this.carry) & 255;
            this.setCarry((this.a & 128) !== 0);
            this.a = out;
            this.setNZ(out);
          } else {
            const v = this.rmw(addr, (m) => this.rolM(m));
            this.setNZ(v);
          }
          break;
        case K_ROR:
          if (mode === M_ACC) {
            const out = (this.a >> 1 | this.carry << 7) & 255;
            this.setCarry((this.a & 1) !== 0);
            this.a = out;
            this.setNZ(out);
          } else {
            const v = this.rmw(addr, (m) => this.rorM(m));
            this.setNZ(v);
          }
          break;
        case K_JMP:
          this.pc = mode === M_IND ? this.absInd() : addr;
          break;
        case K_JSR:
          this.push(this.pc - 1 >> 8 & 255);
          this.push(this.pc - 1 & 255);
          this.pc = addr;
          break;
        case K_RTS: {
          const lo = this.pull();
          const hi = this.pull();
          this.pc = (hi << 8 | lo) + 1 & 65535;
          break;
        }
        case K_RTI: {
          const pulled = this.pull();
          this.status = pulled & ~(ST_B | ST_U) | ST_U;
          const lo = this.pull();
          const hi = this.pull();
          this.pc = hi << 8 | lo;
          break;
        }
        case K_BRK:
          this.pc++;
          this.push(this.pc >> 8 & 255);
          this.push(this.pc & 255);
          this.push(this.status | ST_B | ST_U);
          this.status |= ST_I;
          this.pc = this.read16(65534);
          break;
        case K_PHP:
          this.push(this.status | ST_B | ST_U);
          break;
        case K_PLP: {
          const p = this.pull();
          this.status = p & ~(ST_B | ST_U) | ST_U;
          break;
        }
        case K_PHA:
          this.push(this.a);
          break;
        case K_PLA:
          this.a = this.pull();
          this.setNZ(this.a);
          break;
        case K_CLC:
          this.setCarry(false);
          break;
        case K_SEC:
          this.setCarry(true);
          break;
        case K_CLI:
          this.status &= ~ST_I;
          break;
        case K_SEI:
          this.status |= ST_I;
          break;
        case K_CLV:
          this.status &= ~ST_V;
          break;
        case K_CLD:
          this.status &= ~ST_D;
          break;
        case K_SED:
          this.status |= ST_D;
          break;
        // -- undocumented but stable (C64 players use these constantly) --
        case K_SLO:
          this.rmw(addr, (m) => {
            const r2 = this.aslM(m);
            const o = this.a | r2;
            this.a = o;
            this.setNZ(o);
            return r2;
          });
          break;
        case K_RLA:
          this.rmw(addr, (m) => {
            const r2 = this.rolM(m);
            const o = this.a & r2;
            this.a = o;
            this.setNZ(o);
            return r2;
          });
          break;
        case K_SRE:
          this.rmw(addr, (m) => {
            const r2 = this.lsrM(m);
            const o = this.a ^ r2;
            this.a = o;
            this.setNZ(o);
            return r2;
          });
          break;
        case K_RRA:
          this.rmw(addr, (m) => {
            const r2 = this.rorM(m);
            this.adc(r2);
            return r2;
          });
          break;
        case K_DCP:
          this.rmw(addr, (m) => {
            const r2 = m - 1 & 255;
            this.compare(this.a, r2);
            return r2;
          });
          break;
        case K_ISB:
          this.rmw(addr, (m) => {
            const r2 = m + 1 & 255;
            this.sbc(r2);
            return r2;
          });
          break;
        case K_LAX:
          this.a = operand;
          this.x = operand;
          this.setNZ(this.a);
          break;
        case K_ANC:
          this.a &= immValue;
          this.setNZ(this.a);
          this.setCarry((this.a & 128) !== 0);
          break;
        case K_ALR: {
          const t = this.a & immValue;
          this.setCarry((t & 1) !== 0);
          this.a = t >> 1;
          this.setNZ(this.a);
          break;
        }
        case K_ARR: {
          let t = this.a & immValue;
          const cin = this.carry;
          t = t >> 1 | cin << 7;
          this.a = t;
          this.setCarry((t & 64) !== 0);
          const v = (t & 64) !== 0 !== ((t & 32) !== 0) ? ST_V : 0;
          this.status = this.status & ~ST_V | v;
          this.setNZ(t);
          break;
        }
        case K_AXS: {
          const t = this.a & this.x;
          const r = t - immValue & 255;
          this.setCarry(t >= immValue);
          this.x = r;
          this.setNZ(r);
          break;
        }
        case K_LAS: {
          const m = operand & this.sp;
          this.a = m;
          this.x = m;
          this.sp = m;
          this.setNZ(m);
          break;
        }
        // -- unstable conventions (documented in the file header) --
        case K_XAA:
          this.a = (this.a | 238) & this.x & immValue;
          this.setNZ(this.a);
          break;
        case K_LXA: {
          const v = (this.a | 238) & immValue;
          this.a = v;
          this.x = v;
          this.setNZ(v);
          break;
        }
        case K_SHXHI: {
          const hi = addr >> 8 & 255;
          let v;
          if (op === 156) v = this.y & hi;
          else if (op === 158) v = this.x & hi;
          else v = this.a & this.x & hi;
          this.write8(addr, v);
          break;
        }
      }
      this.cycles += this.cyclesFor(mode, kind, pageCrossed);
      return this.cycles - before;
    }
    cyclesFor(mode, kind, pageCrossed) {
      if (kind === K_JMP) return mode === M_IND ? 5 : 3;
      if (mode === M_IMM) return 2;
      if (mode === M_IMP || mode === M_ACC) {
        switch (kind) {
          case K_JSR:
          case K_RTS:
          case K_RTI:
            return 6;
          case K_BRK:
            return 7;
          case K_PHA:
          case K_PHP:
            return 3;
          case K_PLA:
          case K_PLP:
            return 4;
          default:
            return 2;
        }
      }
      if (kind >= K_INC && kind <= K_ROR || kind >= K_SLO && kind <= K_ISB) {
        switch (mode) {
          case M_ZP:
            return 5;
          case M_ZPX:
            return 6;
          case M_ABS:
            return 6;
          case M_ABSX:
          case M_ABSY:
            return 7 + (pageCrossed ? 1 : 0);
          case M_INDX:
            return 8;
          case M_INDY:
            return 8 + (pageCrossed ? 1 : 0);
          default:
            return 5;
        }
      }
      switch (mode) {
        case M_ZP:
          return 3;
        case M_ZPX:
          return 4;
        case M_ZPY:
          return 4;
        case M_ABS:
          return kind === K_NOP ? 3 : 4;
        case M_ABSX:
          return 4 + (pageCrossed ? 1 : 0);
        case M_ABSY:
          return 4 + (pageCrossed ? 1 : 0);
        case M_INDX:
          return 6;
        case M_INDY:
          return 5 + (pageCrossed ? 1 : 0);
        default:
          return 3;
      }
    }
    // -- subroutine-style run (init/play of PSID tunes) ----------------------
    /**
     * Push `returnAddr - 1` as the return address, jump to `startAddr` and
     * step until the routine RTSes back (or the budget/halt stops us).
     */
    runUntilRet(startAddr, returnAddr, maxSteps = 4e6) {
      const ret = returnAddr & 65535;
      this.push(ret - 1 >> 8 & 255);
      this.push(ret - 1 & 255);
      this.pc = startAddr & 65535;
      let steps = 0;
      let cycles = 0;
      while (steps < maxSteps) {
        if (this.pc === ret) {
          return { steps, cycles, halted: false, returned: true };
        }
        cycles += this.step();
        steps++;
        if (this.halted) break;
      }
      return { steps, cycles, halted: this.halted, returned: false };
    }
  };

  // music/psidplayer.ts
  var SID_BASE = 54272;
  var SID_WINDOW = 1024;
  var RETURN_SENTINEL = 65504;
  var PsidPlayer = class {
    file;
    cpu;
    bus;
    chip;
    pal;
    maxInitSteps;
    maxPlaySteps;
    song = 1;
    initialized = false;
    /** Number of play() calls executed so far. */
    frame = 0;
    /** Last N SID register writes (ring buffer) for visualization/debug. */
    writes = [];
    /** Monotonic counter of all writes since construction. */
    writeSeq = 0;
    maxWrites = 1024;
    /** Drain cursor for drainWrites() (bridge-owned; independent of readers). */
    drainSeq = 0;
    /** Last CHSEN value written by the tune (tracked, not enforced). */
    bankValue = 55;
    constructor(file, bus, opts = {}) {
      this.file = file;
      this.bus = bus;
      this.chip = opts.chip ?? 0;
      this.pal = opts.pal ?? true;
      this.maxInitSteps = opts.maxInitSteps ?? 4e6;
      this.maxPlaySteps = opts.maxPlaySteps ?? 2e6;
      this.cpu = new CPU6502();
      const end = Math.min(
        file.loadAddress + file.data.length,
        65536
      );
      this.cpu.mem.set(
        file.data.subarray(0, end - file.loadAddress),
        file.loadAddress
      );
      this.cpu.mem[678] = this.pal ? 1 : 0;
      this.cpu.io = {
        write: (addr, value) => this.onCpuWrite(addr, value),
        read: (addr) => this.onCpuRead(addr)
      };
    }
    onCpuWrite(addr, value) {
      if (addr === 1) {
        this.bankValue = value;
        return true;
      }
      if (addr >= SID_BASE && addr < SID_BASE + SID_WINDOW) {
        const offset = addr - SID_BASE & 31;
        this.bus.write(this.chip, offset, value);
        this.logWrite(offset, value);
        return true;
      }
      return false;
    }
    onCpuRead(addr) {
      if (addr >= SID_BASE && addr < SID_BASE + SID_WINDOW) {
        const offset = addr - SID_BASE & 31;
        return this.bus.read(this.chip, offset);
      }
      return void 0;
    }
    logWrite(offset, value) {
      this.writeSeq++;
      this.writes.push({
        seq: this.writeSeq,
        frame: this.frame,
        offset,
        value,
        cycle: this.cpu.cycles
      });
      if (this.writes.length > this.maxWrites)
        this.writes.splice(0, this.writes.length - this.maxWrites);
    }
    setBankFor(addr) {
      this.cpu.write8(1, bankForAddress(addr));
    }
    /** Playback rate for the current song, in Hz. */
    rateHz() {
      return playRateHz(this.file, this.song, this.pal);
    }
    /** Audio frames to render between play() calls at a given sample rate. */
    framesPerCall(sampleRate) {
      return sampleRate / this.rateHz();
    }
    /** CPU cycles at the current playback position (monotonic, from 0). */
    cpuCycles() {
      return this.cpu.cycles;
    }
    /**
     * Chip cycles consumed by one tune frame, in the chip's clock domain.
     * The wrapper clocks every chip at the PAL rate (985248 Hz), so a 50Hz
     * frame is 19705 cycles and a 60Hz frame is 985248/60 — a cycle-accurate
     * injector advances exactly this many cycles per play() call (the VICE
     * raster model).
     */
    frameCycles() {
      return Math.round(985248 / this.rateHz());
    }
    /**
     * Writes produced since the last drain, in order (cycle stamps included).
     * The caller keeps its own drain cursor, so visualization reads of
     * `writes` are unaffected. Callers must drain after every play() (and
     * after init()): the rolling window evicts the oldest events once it
     * exceeds maxWrites, and undrained events would be lost.
     */
    drainWrites() {
      const out = [];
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
    init(song = this.file.startSong) {
      if (song < 1 || song > this.file.songs)
        throw new Error(`song ${song} out of range 1..${this.file.songs}`);
      if (this.file.musPlayer)
        throw new Error("MUS-format tunes are not supported");
      this.song = song;
      this.cpu.a = song - 1 & 255;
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
    play() {
      if (!this.initialized)
        throw new Error("init() must be called before play()");
      if (this.file.playAddress === 0)
        throw new Error(
          "interrupt-driven tunes (playAddress=0) need VIC/CIA IRQ emulation \u2014 not supported yet"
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
    clearWrites() {
      this.writes = [];
      this.drainSeq = this.writeSeq;
    }
  };

  // tools/music-lab/vendor/resid.js
  var import_meta = {};
  async function createReSID(moduleArg = {}) {
    var Module = moduleArg;
    var _scriptName = import_meta.url;
    var scriptDirectory = "";
    function locateFile(path) {
      if (Module["locateFile"]) return Module["locateFile"](path, scriptDirectory);
      return scriptDirectory + path;
    }
    var readAsync;
    if (true) {
      try {
        scriptDirectory = new URL(".", _scriptName).href;
      } catch {
      }
      readAsync = async (url) => {
        var response = await fetch(url, { credentials: "same-origin" });
        if (response.ok) return response.arrayBuffer();
        throw new Error(response.status + " : " + response.url);
      };
    }
    console.log.bind(console);
    var err = console.error.bind(console);
    var ABORT = false;
    function getMemoryBuffer() {
      return wasmMemory.buffer;
    }
    function updateMemoryViews() {
      if (HEAP8?.buffer?.resizable) return;
      var b = getMemoryBuffer();
      HEAP8 = new Int8Array(b);
      Module["HEAP16"] = new Int16Array(b);
      HEAPU8 = new Uint8Array(b);
    }
    function preRun() {
      var preRun2 = Module["preRun"];
      if (preRun2) {
        if (typeof preRun2 === "function") preRun2 = [preRun2];
        onPreRuns.push(...preRun2);
      }
      callRuntimeCallbacks(onPreRuns);
    }
    function initRuntime() {
      0;
      wasmExports["d"]();
    }
    function postRun() {
      var postRun2 = Module["postRun"];
      if (postRun2) {
        if (typeof postRun2 === "function") postRun2 = [postRun2];
        onPostRuns.push(...postRun2);
      }
      callRuntimeCallbacks(onPostRuns);
    }
    function abort(what) {
      Module["onAbort"]?.(what);
      what = `Aborted(${what})`;
      err(what);
      ABORT = true;
      what += ". Build with -sASSERTIONS for more info.";
      throw new WebAssembly.RuntimeError(what);
    }
    var wasmBinaryFile;
    function findWasmBinary() {
      if (Module["locateFile"]) return locateFile("resid.wasm");
      return new URL("resid.wasm", import_meta.url).href;
    }
    function getBinarySync(file) {
      if (void 0) return (void 0)(file);
      throw "both async and sync fetching of the wasm failed";
    }
    async function getWasmBinary(binaryFile) {
      if (true) try {
        return await readAsync(binaryFile);
      } catch {
      }
      return getBinarySync(binaryFile);
    }
    async function instantiateArrayBuffer(binaryFile, imports) {
      try {
        var binary = await getWasmBinary(binaryFile);
        var instance = await WebAssembly.instantiate(binary, imports);
        return instance;
      } catch (reason) {
        err(`failed to asynchronously prepare wasm: ${reason}`);
        abort(reason);
      }
    }
    async function instantiateAsync(binary, binaryFile, imports) {
      if (!binary) try {
        var response = fetch(binaryFile, { credentials: "same-origin" });
        var instantiationResult = await WebAssembly.instantiateStreaming(response, imports);
        return instantiationResult;
      } catch (reason) {
        err(`wasm streaming compile failed: ${reason}`);
        err("falling back to ArrayBuffer instantiation");
      }
      return instantiateArrayBuffer(binaryFile, imports);
    }
    function getWasmImports() {
      var imports = { a: wasmImports };
      return imports;
    }
    var HEAP8;
    var callRuntimeCallbacks = (callbacks) => {
      while (callbacks.length > 0) callbacks.shift()(Module);
    };
    var onPostRuns = [];
    var onPreRuns = [];
    var HEAPU8;
    var alignMemory = (size, alignment) => Math.ceil(size / alignment) * alignment;
    var getHeapMax = () => 2147483648;
    var growMemory = (size) => {
      var oldHeapSize = wasmMemory.buffer.byteLength;
      var pages = (size - oldHeapSize + 65535) / 65536 | 0;
      try {
        wasmMemory.grow(pages);
        updateMemoryViews();
        return 1;
      } catch (e) {
      }
    };
    if (Module["noExitRuntime"]) Module["noExitRuntime"];
    if (Module["print"]) Module["print"];
    if (Module["printErr"]) err = Module["printErr"];
    if (Module["arguments"]) Module["arguments"];
    if (Module["thisProgram"]) Module["thisProgram"];
    var preInit = Module["preInit"];
    if (preInit) {
      if (typeof preInit === "function") Module["preInit"] = preInit = [preInit];
      while (preInit.length > 0) preInit.shift()();
    }
    var wasmMemory;
    function assignWasmExports(wasmExports2) {
      Module["_sid_init"] = wasmExports2["e"];
      Module["_sid_note_on"] = wasmExports2["f"];
      Module["_sid_note_off"] = wasmExports2["g"];
      Module["_sid_all_notes_off"] = wasmExports2["h"];
      Module["_sid_pitch_bend"] = wasmExports2["i"];
      Module["_sid_set_param"] = wasmExports2["j"];
      Module["_sid_render"] = wasmExports2["k"];
      Module["_sid_render_cycles"] = wasmExports2["l"];
      Module["_sid_render_count"] = wasmExports2["m"];
      Module["_sid_voice_note"] = wasmExports2["n"];
      Module["_sid_version"] = wasmExports2["o"];
      Module["_sid_write"] = wasmExports2["p"];
      Module["_sid_read"] = wasmExports2["q"];
      Module["_sid_set_model"] = wasmExports2["r"];
      Module["_sid_set_filter_bias"] = wasmExports2["s"];
      Module["_sid_set_passband"] = wasmExports2["t"];
      Module["_sid_set_raw_mode"] = wasmExports2["u"];
      wasmMemory = wasmExports2["c"];
      wasmExports2["__indirect_function_table"];
    }
    var wasmImports = { a: () => abort(""), b: (requestedSize) => {
      var oldSize = HEAPU8.length;
      requestedSize >>>= 0;
      var maxHeapSize = getHeapMax();
      if (requestedSize > maxHeapSize) return false;
      for (var cutDown = 1; cutDown <= 4; cutDown *= 2) {
        var overGrownHeapSize = oldSize * (1 + 0.2 / cutDown);
        overGrownHeapSize = Math.min(overGrownHeapSize, requestedSize + 100663296);
        var newSize = Math.min(maxHeapSize, alignMemory(Math.max(requestedSize, overGrownHeapSize), 65536));
        var replacement = growMemory(newSize);
        if (replacement) return true;
      }
      return false;
    } };
    var wasmExports;
    wasmExports = await (async function() {
      function receiveInstance(instance) {
        wasmExports = instance.exports;
        assignWasmExports(wasmExports);
        updateMemoryViews();
        return wasmExports;
      }
      var info = getWasmImports();
      var instantiateWasm = Module["instantiateWasm"];
      if (instantiateWasm) return new Promise((resolve) => {
        instantiateWasm(info, (inst, mod) => {
          0;
          resolve(receiveInstance(inst));
        });
      });
      wasmBinaryFile ??= findWasmBinary();
      var result = await instantiateAsync(void 0, wasmBinaryFile, info);
      result.module;
      return receiveInstance(result.instance);
    })();
    await (async function() {
      preRun();
      var setStatus = Module["setStatus"];
      if (setStatus) {
        setStatus("Running...");
        await new Promise((resolve) => setTimeout(resolve, 1));
        setTimeout(setStatus, 1, "");
      }
      if (ABORT) return;
      initRuntime();
      Module["onRuntimeInitialized"]?.();
      postRun();
    })();
    ;
    return Module;
  }
  var resid_default = createReSID;

  // tools/music-lab/bridge.ts
  var P_ATTACK = 2;
  var P_RELEASE = 5;
  var P_CUTOFF = 6;
  var P_RESONANCE = 7;
  var P_VOLUME = 8;
  var P_POLYPHONY = 15;
  var SidBridge = class {
    mod = null;
    ctx = null;
    gain = null;
    offQ = [];
    /** When set, the audio callback drives cycle-accurate PSID playback. */
    psidPlayer = null;
    /** PSID replay state machine: init writes -> per-frame play() -> stopped. */
    psidPhase = "init";
    /** Sample FIFO between the frame renderer and the audio callback. */
    pend = new Float32Array(16384);
    pendLen = 0;
    // DC blocker state for raw-bus playback (SID filter bias would thump).
    dcIn = 0;
    dcOut = 0;
    ready = false;
    async start() {
      if (this.ready) return;
      const mod = await resid_default({
        locateFile: (p) => "vendor/" + p
      });
      const Ctor = window.AudioContext || window.webkitAudioContext;
      const ctx2 = new Ctor({ sampleRate: 48e3 });
      await ctx2.resume();
      mod._sid_init(48e3, 0, 12);
      mod._sid_set_param(P_POLYPHONY, 12);
      const proc = ctx2.createScriptProcessor(4096, 0, 1);
      proc.onaudioprocess = (e) => {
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
        const now = ctx2.currentTime;
        for (let i = this.offQ.length - 1; i >= 0; i--) {
          if (this.offQ[i].at <= now) {
            mod._sid_note_off(this.offQ[i].note);
            this.offQ.splice(i, 1);
          }
        }
      };
      this.gain = ctx2.createGain();
      this.gain.gain.value = 0.7;
      proc.connect(this.gain);
      this.gain.connect(ctx2.destination);
      this.mod = mod;
      this.ctx = ctx2;
      this.ready = true;
    }
    setVolume(v) {
      if (this.gain) this.gain.gain.value = v;
    }
    /** Step length in seconds for the currently active theme tempo. */
    play(note, stepSeconds2) {
      if (!this.mod || !this.ctx) return;
      this.mod._sid_note_on(note.pitch, note.vel);
      this.offQ.push({ note: note.pitch, at: this.ctx.currentTime + note.steps * stepSeconds2 });
    }
    applyParams(p) {
      if (!this.mod) return;
      this.mod._sid_set_param(P_CUTOFF, Math.round(p.cutoff * 2047));
      this.mod._sid_set_param(P_RESONANCE, Math.round(p.resonance * 15));
      this.mod._sid_set_param(P_VOLUME, Math.round(p.volume * 15));
      this.mod._sid_set_param(P_ATTACK, Math.round(p.attack));
      this.mod._sid_set_param(P_RELEASE, Math.round(p.release));
    }
    allOff() {
      this.offQ = [];
      this.mod?._sid_all_notes_off();
    }
    // -- raw register bus (PSID / tracker mode) --------------------------
    sidWrite(chip, offset, value) {
      this.mod?._sid_write(chip, offset, value);
    }
    sidRead(chip, offset) {
      return this.mod?._sid_read(chip, offset) ?? 0;
    }
    setSidModel(chip, model) {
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
    enterRawMode(filterBiasMV = 500) {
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
    exitRawMode() {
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
    renderPsid(out, frames) {
      let filled = this.drainPending(out, 0, frames);
      let guard = 0;
      while (filled < frames && this.psidPhase !== "ended" && guard++ < 16) {
        this.renderOneFrame();
        filled = this.drainPending(out, filled, frames);
      }
      for (let i = filled; i < frames; i++) out[i] = 0;
    }
    /**
     * Render one tune frame with cycle-accurate injection: play() the frame,
     * then walk its writes, advancing the chip by the exact cycle gap before
     * each one (_sid_render_cycles) and applying the write at that instant.
     */
    renderOneFrame() {
      const mod = this.mod;
      const p = this.psidPlayer;
      if (!mod || !p) return;
      const fc = p.frameCycles();
      const chip = p.chip;
      let cpu0 = 0;
      let writes;
      if (this.psidPhase === "init") {
        this.psidPhase = "play";
        writes = p.drainWrites();
      } else {
        try {
          cpu0 = p.cpuCycles();
          if (!p.play()) this.psidPhase = "ended";
        } catch {
          this.psidPhase = "ended";
          return;
        }
        writes = p.drainWrites();
      }
      let seg = 0;
      const push = (cyc) => {
        if (cyc <= 0) return;
        const ptr = mod._sid_render_cycles(cyc);
        if (!ptr) return;
        const cnt = mod._sid_render_count();
        const base = ptr >> 1;
        const heap = mod.HEAP16;
        const n2 = Math.min(cnt, this.pend.length - this.pendLen);
        for (let i = 0; i < n2; i++)
          this.pend[this.pendLen + i] = heap[base + i] / 32768;
        this.pendLen += n2;
      };
      for (const w of writes) {
        const rel = Math.max(0, Math.min(fc, w.cycle - cpu0));
        push(rel - seg);
        seg = rel;
        mod._sid_write(chip, w.offset, w.value);
      }
      push(fc - seg);
    }
    /** Copy FIFO samples into `out[start..limit)` through the DC blocker. */
    drainPending(out, start, limit) {
      let filled = start;
      let r = 0;
      while (filled < limit && r < this.pendLen) {
        const x = this.pend[r++];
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
  };

  // tools/music-lab/main.ts
  var W = 960;
  var H = 640;
  var TIMELINE = [
    { t: 0, zone: "menu", i0: 0.3, i1: 0.3 },
    { t: 12, zone: "vn", i0: 0.2, i1: 0.25 },
    { t: 35, zone: "combat", i0: 0.5, i1: 0.85 },
    { t: 65, zone: "vn", i0: 0.3, i1: 0.3 },
    { t: 80, zone: "combat", i0: 0.6, i1: 0.95 },
    { t: 110, zone: "hunt", i0: 0.9, i1: 1 },
    { t: 140, zone: "vn", i0: 0.3, i1: 0.35 },
    { t: 155, zone: "chess", i0: 0.6, i1: 0.85 },
    { t: 180, zone: "gameover", i0: 0.25, i1: 0.2 },
    { t: 200, zone: "menu", i0: 0.3, i1: 0.3 }
  ];
  var T_END = TIMELINE[TIMELINE.length - 1].t;
  var ZONE_COLOR = {
    menu: "#ffe9b0",
    vn: "#88aaff",
    combat: "#ff8866",
    hunt: "#ff4444",
    chess: "#66cc66",
    gameover: "#aa88ff"
  };
  function moodAt(t) {
    let k = 0;
    for (let i = 0; i < TIMELINE.length - 1; i++) if (t >= TIMELINE[i].t) k = i;
    const a = TIMELINE[k];
    const b = TIMELINE[Math.min(k + 1, TIMELINE.length - 1)];
    const span = Math.max(1e-3, b.t - a.t);
    const u = Math.min(1, Math.max(0, (t - a.t) / span));
    return { zone: a.zone, intensity: a.i0 + (a.i1 - a.i0) * u };
  }
  var canvas = document.getElementById("lab");
  var ctx = canvas.getContext("2d");
  var director = new Director(20261222);
  var bridge = new SidBridge();
  var playing = false;
  var audioOn = false;
  var speed = 1;
  var simT = 0;
  var last = performance.now();
  var manual = null;
  var flashes = { bass: -1, arp: -1, pad: -1, perc: -1 };
  var flashStep = { bass: -1, arp: -1, pad: -1, perc: -1 };
  var log = [];
  var lastTheme = director.themeId;
  var psidList = [];
  var psidPlayer = null;
  var psidActive = false;
  var lastPsidEntry = null;
  var roll = [];
  var ROLL_MS = 4e3;
  var lastWriteSeq = 0;
  var psidStatus = "";
  function stepSeconds() {
    return 60 / THEMES[director.themeId].bpm / 4;
  }
  function psidTiming(f) {
    if (!psidPlayer) return "";
    return speedBit(f, psidPlayer.song) === 1 ? "CIA 60Hz (std-free)" : psidPlayer.pal ? "VBI PAL 50Hz" : "VBI NTSC 60Hz";
  }
  function drainPsidRoll(now) {
    if (!psidPlayer) return;
    for (const w of psidPlayer.writes) {
      if (w.seq > lastWriteSeq) {
        lastWriteSeq = w.seq;
        roll.push({ t: now, offset: w.offset, value: w.value });
      }
    }
    const cutoff = now - ROLL_MS;
    while (roll.length && roll[0].t < cutoff) roll.shift();
  }
  function frame(now) {
    const dtReal = Math.min(0.1, (now - last) / 1e3);
    last = now;
    drainPsidRoll(now);
    if (playing && !psidActive) {
      simT = Math.min(T_END, simT + dtReal * speed);
      const mood = manual ?? moodAt(simT);
      director.setMood(mood);
      const sub = Math.max(1, Math.ceil(dtReal * speed / (1 / 60)));
      for (let i = 0; i < sub; i++) {
        const f = director.update(dtReal * speed / sub);
        for (const ev of f.notes) {
          flashes[ev.lane] = now;
          flashStep[ev.lane] = f.stepAbs;
          if (audioOn && speed === 1) bridge.play(ev, stepSeconds());
        }
        if (audioOn && speed === 1) bridge.applyParams(f.params);
        if (f.switched) {
          log.push(
            `[${simT.toFixed(1)}s] ${lastTheme} -> ${f.switched} @bar ${f.bar}` + (f.transitionT > 0 ? " (sweep)" : "")
          );
          if (log.length > 9) log.shift();
        }
        lastTheme = f.theme;
      }
      if (simT >= T_END) playing = false;
    }
    draw(now);
    requestAnimationFrame(frame);
  }
  function draw(now) {
    const f = {
      theme: director.themeId,
      stepAbs: director.stepAbs
    };
    ctx.fillStyle = "#050a1c";
    ctx.fillRect(0, 0, W, H);
    const ty = 14, th = 56;
    ctx.fillStyle = "#0a1430";
    ctx.fillRect(20, ty, W - 40, th);
    for (let i = 0; i < TIMELINE.length - 1; i++) {
      const a = TIMELINE[i];
      const b = TIMELINE[i + 1];
      const x0 = 20 + a.t / T_END * (W - 40);
      const x1 = 20 + b.t / T_END * (W - 40);
      ctx.fillStyle = ZONE_COLOR[a.zone];
      ctx.globalAlpha = 0.25;
      ctx.fillRect(x0, ty, x1 - x0, th);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ZONE_COLOR[a.zone];
      ctx.font = "10px Courier New";
      ctx.fillText(a.zone, x0 + 3, ty + 12);
    }
    ctx.strokeStyle = "#ffe9b0";
    ctx.beginPath();
    for (let x = 0; x <= W - 40; x += 4) {
      const m = moodAt(x / (W - 40) * T_END);
      const y = ty + th - 4 - m.intensity * (th - 16);
      if (x === 0) ctx.moveTo(20 + x, y);
      else ctx.lineTo(20 + x, y);
    }
    ctx.stroke();
    const px = 20 + simT / T_END * (W - 40);
    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(px, ty);
    ctx.lineTo(px, ty + th);
    ctx.stroke();
    const theme = THEMES[f.theme];
    const laneCount = theme.bars.bass.length;
    const barIdx = (Math.floor(f.stepAbs / STEPS) % laneCount + laneCount) % laneCount;
    const curStep = (f.stepAbs % STEPS + STEPS) % STEPS;
    const lanes = ["bass", "arp", "pad", "perc"];
    const ly0 = 92;
    ctx.font = "12px Courier New";
    lanes.forEach((lane, li) => {
      const y = ly0 + li * 40;
      ctx.fillStyle = "#8aa0c8";
      ctx.fillText(lane, 20, y + 22);
      const row = theme.bars[lane][barIdx];
      for (let s = 0; s < STEPS; s++) {
        const x = 80 + s * 54;
        const on = row[s] != null;
        const active = s === curStep;
        const flash = flashes[lane] > 0 && now - flashes[lane] < 180 && flashStep[lane] >= f.stepAbs - 1;
        ctx.fillStyle = active ? "rgba(140,190,255,0.25)" : on ? "rgba(90,122,168,0.18)" : "rgba(90,122,168,0.06)";
        ctx.fillRect(x, y, 50, 30);
        if (on) {
          ctx.fillStyle = flash ? "#ffffff" : ZONE_COLOR[f.theme];
          ctx.fillRect(x + 4, y + 30 - 4 - Math.min(1, (row[s] - 24) / 90) * 22, 42, 4 + Math.min(1, (row[s] - 24) / 90) * 22);
        }
        if (active) {
          ctx.strokeStyle = "#ffffff";
          ctx.strokeRect(x + 0.5, y + 0.5, 49, 29);
        }
      }
    });
    const py = ly0 + 4 * 40 + 16;
    const p = director.paramsNow;
    const bars = [
      ["cutoff", p.cutoff, "#66ccff"],
      ["resonance", p.resonance, "#ff99cc"],
      ["volume", p.volume, "#9dff9d"]
    ];
    ctx.font = "12px Courier New";
    bars.forEach(([name, v, col], i) => {
      const y = py + i * 22;
      ctx.fillStyle = "#8aa0c8";
      ctx.fillText(name, 20, y + 12);
      ctx.fillStyle = "rgba(90,122,168,0.18)";
      ctx.fillRect(110, y, 300, 16);
      ctx.fillStyle = col;
      ctx.fillRect(110, y, 300 * v, 16);
    });
    const tt = director.transition;
    ctx.fillStyle = "#8aa0c8";
    ctx.fillText("transition", 440, py + 12);
    ctx.fillStyle = "rgba(90,122,168,0.18)";
    ctx.fillRect(540, py, 200, 16);
    ctx.fillStyle = "#ffe9b0";
    ctx.fillRect(540, py, 200 * tt, 16);
    ctx.fillStyle = "#cfe3ff";
    ctx.font = "13px Courier New";
    if (psidActive && psidPlayer) {
      const f2 = psidPlayer.file;
      ctx.fillText(
        `PSID ${f2.name} \u2014 ${f2.author} \xB7 song ${psidPlayer.song}/${f2.songs} \xB7 ${psidTiming(f2)} \xB7 frame ${psidPlayer.frame} \xB7 writes ${psidPlayer.writeSeq} \xB7 CHSEN $${psidPlayer.bankValue.toString(16)}`,
        20,
        py + 4 * 22 + 8
      );
    } else {
      ctx.fillText(
        `theme ${f.theme} \xB7 bpm ${theme.bpm} \xB7 bar ${Math.floor(f.stepAbs / STEPS)} \xB7 step ${curStep} \xB7 ${manual ? "MANUAL" : "timeline"}`,
        20,
        py + 4 * 22 + 8
      );
    }
    if (psidActive) drawRegisterRoll(now);
    ctx.font = "12px Courier New";
    ctx.fillStyle = "#5a7aa8";
    log.forEach((l, i) => ctx.fillText(l, 20, H - 120 + i * 14));
    ctx.fillStyle = "#8aa0c8";
    ctx.fillText(
      audioOn ? "audio: reSID WASM live" : "audio: off (visual only)",
      540,
      H - 120
    );
    if (psidStatus) {
      ctx.fillStyle = "#ff8866";
      ctx.fillText(psidStatus, 20, H - 12);
    }
  }
  var REG_COLOR = (off) => {
    if (off < 7) return "#66aaff";
    if (off < 14) return "#66ff99";
    if (off < 21) return "#ffcc66";
    if (off <= 24) return "#ff88cc";
    return "#8899aa";
  };
  function drawRegisterRoll(now) {
    const rx0 = 80;
    const rx1 = W - 20;
    const ry0 = 386;
    const rh = 124;
    const rowH = rh / 32;
    ctx.fillStyle = "#0a1430";
    ctx.fillRect(rx0 - 4, ry0 - 4, rx1 - rx0 + 8, rh + 8);
    ctx.font = "9px Courier New";
    for (let off = 0; off < 32; off += 8) {
      const y = ry0 + off * rowH;
      ctx.fillStyle = "#5a7aa8";
      ctx.fillText("$" + off.toString(16).padStart(2, "0"), 24, y + rowH);
      ctx.strokeStyle = "rgba(90,122,168,0.25)";
      ctx.beginPath();
      ctx.moveTo(rx0, y + rowH);
      ctx.lineTo(rx1, y + rowH);
      ctx.stroke();
    }
    ctx.fillStyle = "#8aa0c8";
    ctx.fillText("SID register roll (4s window): voice1 blue, voice2 green, voice3 yellow, filter pink", rx0, ry0 - 8);
    const span = rx1 - rx0;
    for (const w of roll) {
      const age = now - w.t;
      const x = rx1 - age / ROLL_MS * span;
      if (x < rx0) continue;
      const y = ry0 + w.offset * rowH;
      ctx.fillStyle = REG_COLOR(w.offset);
      ctx.globalAlpha = Math.max(0.25, 1 - age / ROLL_MS);
      ctx.fillRect(x, y, 2, Math.max(2, rowH - 1));
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(rx1, ry0 - 2);
    ctx.lineTo(rx1, ry0 + rh + 2);
    ctx.stroke();
  }
  var $ = (id) => document.getElementById(id);
  $("start").addEventListener("click", async () => {
    playing = !playing;
    $("start").textContent = playing ? "pause sim" : "play sim";
    if (playing && !audioOn && $("audio").checked) {
      audioOn = true;
      await bridge.start();
    }
  });
  $("audio").addEventListener("change", async () => {
    audioOn = $("audio").checked;
    if (audioOn) await bridge.start();
  });
  $("vol").addEventListener("input", () => bridge.setVolume(Number($("vol").value)));
  $("speed").addEventListener("change", () => {
    speed = Number($("speed").value);
  });
  $("manual").addEventListener("change", () => {
    manual = $("manual").checked ? { zone: $("zone").value, intensity: Number($("intens").value) } : null;
  });
  $("zone").addEventListener("change", () => {
    if (manual) manual = { zone: $("zone").value, intensity: Number($("intens").value) };
  });
  $("intens").addEventListener("input", () => {
    if (manual) manual = { zone: $("zone").value, intensity: Number($("intens").value) };
  });
  function refreshPsidSongSelect() {
    const sel = $("psidSong");
    sel.innerHTML = "";
    psidList.forEach((e, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = `${e.file.name} \u2014 song ${e.song}`;
      sel.appendChild(opt);
    });
    $("psidPlay").disabled = psidList.length === 0;
  }
  function updatePsidInfo() {
    const info = $("psidInfo");
    info.textContent = psidActive && psidPlayer ? `${psidPlayer.file.name} \xB7 ${psidPlayer.file.author} \xB7 ${psidPlayer.file.released}` : "";
  }
  async function startPsid(entry) {
    psidStatus = "";
    lastPsidEntry = entry;
    if (!audioOn) {
      audioOn = true;
      $("audio").checked = true;
    }
    await bridge.start();
    bridge.enterRawMode(entry.file.sidModel === "8580" ? 0 : 500);
    playing = false;
    $("start").textContent = "play sim";
    roll.length = 0;
    lastWriteSeq = 0;
    if (entry.file.sidModel === "8580") bridge.setSidModel(0, 1);
    const player = new PsidPlayer(
      entry.file,
      {
        // Writes are NOT forwarded here: the player logs every write with its
        // CPU cycle stamp, and the bridge replays them into the chip with
        // cycle-accurate injection (the VICE model). Forwarding as well would
        // apply each write twice — once collapsed, once interleaved.
        write: () => {
        },
        read: (c, o) => bridge.sidRead(c, o)
      },
      { pal: $("psidPal").checked }
    );
    try {
      player.init(entry.song);
    } catch (err) {
      bridge.exitRawMode();
      psidStatus = `init failed: ${err instanceof Error ? err.message : String(err)}`;
      return;
    }
    psidPlayer = player;
    psidActive = true;
    bridge.psidPlayer = player;
    $("psidStop").disabled = false;
    updatePsidInfo();
  }
  function stopPsid() {
    bridge.psidPlayer = null;
    bridge.exitRawMode();
    psidPlayer = null;
    psidActive = false;
    $("psidStop").disabled = true;
    updatePsidInfo();
  }
  $("psidFile").addEventListener("change", async () => {
    const input = $("psidFile");
    psidStatus = "";
    for (const f of Array.from(input.files ?? [])) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const file = parsePsid(bytes);
        if (file.playAddress === 0) {
          psidStatus = `${f.name}: playAddress=0 (IRQ-driven) \u2014 not playable yet`;
          continue;
        }
        const songCount = Math.min(file.songs, 32);
        for (let s = 1; s <= songCount; s++) psidList.push({ file, song: s });
      } catch (err) {
        psidStatus = `${f.name}: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
    refreshPsidSongSelect();
  });
  $("psidPlay").addEventListener("click", () => {
    const idx = Number($("psidSong").value);
    const entry = psidList[idx];
    if (entry) void startPsid(entry);
  });
  $("psidStop").addEventListener("click", () => stopPsid());
  $("psidPal").addEventListener("change", () => {
    if (psidActive && lastPsidEntry) {
      stopPsid();
      void startPsid(lastPsidEntry);
    }
  });
  window.__lab = {
    director,
    bridge,
    get simT() {
      return simT;
    },
    get playing() {
      return playing;
    },
    get theme() {
      return director.themeId;
    },
    psid: {
      get active() {
        return psidActive;
      },
      get frame() {
        return psidPlayer ? psidPlayer.frame : -1;
      },
      get writes() {
        return psidPlayer ? psidPlayer.writeSeq : 0;
      },
      get info() {
        return psidPlayer ? {
          name: psidPlayer.file.name,
          author: psidPlayer.file.author,
          rate: psidPlayer.rateHz(),
          playAddress: psidPlayer.file.playAddress,
          version: psidPlayer.file.version
        } : null;
      },
      get status() {
        return psidStatus;
      }
    },
    /** Smoke hook: parse bytes, load and start playback of the start song. */
    async loadPsid(bytes) {
      const file = parsePsid(new Uint8Array(bytes));
      psidList = [{ file, song: file.startSong }];
      refreshPsidSongSelect();
      await startPsid(psidList[0]);
    },
    stopPsid
  };
  requestAnimationFrame(frame);
})();
