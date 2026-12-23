// STRIKE HUNTER music lab: a debug component, separate from the game.
// Simulates a 1-5 minute "session" as a mood timeline, drives the Director
// and (optionally) the reSID bridge, and paints what changes: theme lanes,
// intensity curve, step cursors, transition window and param bars.
import { Director, type Mood } from "../../music/director.ts";
import { STEPS, THEMES, THEME_IDS, type ThemeId } from "../../music/themes.ts";
import { parsePsid, speedBit, type PsidFile } from "../../music/psid.ts";
import { PsidPlayer } from "../../music/psidplayer.ts";
import { SidBridge } from "./bridge.ts";

const W = 960;
const H = 640;

interface Key {
  t: number;
  zone: ThemeId;
  i0: number;
  i1: number;
}

// a scripted "session": menu -> VN -> waves -> hunt -> VN -> chess -> over
const TIMELINE: Key[] = [
  { t: 0, zone: "menu", i0: 0.3, i1: 0.3 },
  { t: 12, zone: "vn", i0: 0.2, i1: 0.25 },
  { t: 35, zone: "combat", i0: 0.5, i1: 0.85 },
  { t: 65, zone: "vn", i0: 0.3, i1: 0.3 },
  { t: 80, zone: "combat", i0: 0.6, i1: 0.95 },
  { t: 110, zone: "hunt", i0: 0.9, i1: 1.0 },
  { t: 140, zone: "vn", i0: 0.3, i1: 0.35 },
  { t: 155, zone: "chess", i0: 0.6, i1: 0.85 },
  { t: 180, zone: "gameover", i0: 0.25, i1: 0.2 },
  { t: 200, zone: "menu", i0: 0.3, i1: 0.3 },
];
const T_END = TIMELINE[TIMELINE.length - 1].t;

const ZONE_COLOR: Record<ThemeId, string> = {
  menu: "#ffe9b0",
  vn: "#88aaff",
  combat: "#ff8866",
  hunt: "#ff4444",
  chess: "#66cc66",
  gameover: "#aa88ff",
};

function moodAt(t: number): Mood {
  let k = 0;
  for (let i = 0; i < TIMELINE.length - 1; i++) if (t >= TIMELINE[i].t) k = i;
  const a = TIMELINE[k];
  const b = TIMELINE[Math.min(k + 1, TIMELINE.length - 1)];
  const span = Math.max(0.001, b.t - a.t);
  const u = Math.min(1, Math.max(0, (t - a.t) / span));
  return { zone: a.zone, intensity: a.i0 + (a.i1 - a.i0) * u };
}

const canvas = document.getElementById("lab") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const director = new Director(20261222);
const bridge = new SidBridge();

let playing = false;
let audioOn = false;
let speed = 1;
let simT = 0;
let last = performance.now();
let manual: Mood | null = null;
const flashes: Record<string, number> = { bass: -1, arp: -1, pad: -1, perc: -1 };
const flashStep: Record<string, number> = { bass: -1, arp: -1, pad: -1, perc: -1 };
const log: string[] = [];
let lastTheme = director.themeId;

// ---------------------------------------------------------------- PSID state
interface PsidEntry {
  file: PsidFile;
  song: number; // 1-based
}
let psidList: PsidEntry[] = [];
let psidPlayer: PsidPlayer | null = null;
let psidActive = false;
let lastPsidEntry: PsidEntry | null = null;
const roll: { t: number; offset: number; value: number }[] = [];
const ROLL_MS = 4000;
let lastWriteSeq = 0;
let psidStatus = "";

function stepSeconds(): number {
  return 60 / THEMES[director.themeId].bpm / 4;
}

/** Human-readable timing source: VBI follows the video standard, CIA never does. */
function psidTiming(f: PsidFile): string {
  if (!psidPlayer) return "";
  return speedBit(f, psidPlayer.song) === 1
    ? "CIA 60Hz (std-free)"
    : psidPlayer.pal
      ? "VBI PAL 50Hz"
      : "VBI NTSC 60Hz";
}

function drainPsidRoll(now: number): void {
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

function frame(now: number): void {
  const dtReal = Math.min(0.1, (now - last) / 1000);
  last = now;
  drainPsidRoll(now);
  if (playing && !psidActive) {
    simT = Math.min(T_END, simT + dtReal * speed);
    const mood = manual ?? moodAt(simT);
    director.setMood(mood);
    // substep so the note stream stays sane at high speeds
    const sub = Math.max(1, Math.ceil((dtReal * speed) / (1 / 60)));
    for (let i = 0; i < sub; i++) {
      const f = director.update((dtReal * speed) / sub);
      for (const ev of f.notes) {
        flashes[ev.lane] = now;
        flashStep[ev.lane] = f.stepAbs;
        if (audioOn && speed === 1) bridge.play(ev, stepSeconds());
      }
      if (audioOn && speed === 1) bridge.applyParams(f.params);
      if (f.switched) {
        log.push(
          `[${simT.toFixed(1)}s] ${lastTheme} -> ${f.switched} @bar ${f.bar}` +
            (f.transitionT > 0 ? " (sweep)" : "")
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

function draw(now: number): void {
  const f = {
    theme: director.themeId,
    stepAbs: director.stepAbs,
  };
  ctx.fillStyle = "#050a1c";
  ctx.fillRect(0, 0, W, H);
  // ---- timeline strip
  const ty = 14,
    th = 56;
  ctx.fillStyle = "#0a1430";
  ctx.fillRect(20, ty, W - 40, th);
  for (let i = 0; i < TIMELINE.length - 1; i++) {
    const a = TIMELINE[i];
    const b = TIMELINE[i + 1];
    const x0 = 20 + ((a.t / T_END) * (W - 40));
    const x1 = 20 + ((b.t / T_END) * (W - 40));
    ctx.fillStyle = ZONE_COLOR[a.zone];
    ctx.globalAlpha = 0.25;
    ctx.fillRect(x0, ty, x1 - x0, th);
    ctx.globalAlpha = 1;
    ctx.fillStyle = ZONE_COLOR[a.zone];
    ctx.font = "10px Courier New";
    ctx.fillText(a.zone, x0 + 3, ty + 12);
  }
  // intensity curve
  ctx.strokeStyle = "#ffe9b0";
  ctx.beginPath();
  for (let x = 0; x <= W - 40; x += 4) {
    const m = moodAt((x / (W - 40)) * T_END);
    const y = ty + th - 4 - m.intensity * (th - 16);
    if (x === 0) ctx.moveTo(20 + x, y);
    else ctx.lineTo(20 + x, y);
  }
  ctx.stroke();
  // playhead
  const px = 20 + (simT / T_END) * (W - 40);
  ctx.strokeStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(px, ty);
  ctx.lineTo(px, ty + th);
  ctx.stroke();

  // ---- lanes: current bar pattern + step cursor + flashes
  const theme = THEMES[f.theme];
  const laneCount = theme.bars.bass.length;
  const barIdx = (((Math.floor(f.stepAbs / STEPS) % laneCount) + laneCount) % laneCount);
  const curStep = ((f.stepAbs % STEPS) + STEPS) % STEPS;
  const lanes: ("bass" | "arp" | "pad" | "perc")[] = ["bass", "arp", "pad", "perc"];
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
        ctx.fillRect(x + 4, y + 30 - 4 - Math.min(1, (row[s]! - 24) / 90) * 22, 42, 4 + Math.min(1, (row[s]! - 24) / 90) * 22);
      }
      if (active) {
        ctx.strokeStyle = "#ffffff";
        ctx.strokeRect(x + 0.5, y + 0.5, 49, 29);
      }
    }
  });

  // ---- params + transition window
  const py = ly0 + 4 * 40 + 16;
  const p = director.paramsNow;
  const bars: [string, number, string][] = [
    ["cutoff", p.cutoff, "#66ccff"],
    ["resonance", p.resonance, "#ff99cc"],
    ["volume", p.volume, "#9dff9d"],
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
    const f = psidPlayer.file;
    ctx.fillText(
      `PSID ${f.name} — ${f.author} · song ${psidPlayer.song}/${f.songs} · ${psidTiming(f)} · frame ${psidPlayer.frame} · writes ${psidPlayer.writeSeq} · CHSEN $${psidPlayer.bankValue.toString(16)}`,
      20,
      py + 4 * 22 + 8
    );
  } else {
    ctx.fillText(
      `theme ${f.theme} · bpm ${theme.bpm} · bar ${Math.floor(f.stepAbs / STEPS)} · step ${curStep} · ${
        manual ? "MANUAL" : "timeline"
      }`,
      20,
      py + 4 * 22 + 8
    );
  }

  // ---- PSID register roll (only while a tune is playing)
  if (psidActive) drawRegisterRoll(now);

  // ---- log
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

const REG_COLOR = (off: number): string => {
  if (off < 0x07) return "#66aaff";
  if (off < 0x0e) return "#66ff99";
  if (off < 0x15) return "#ffcc66";
  if (off <= 0x18) return "#ff88cc";
  return "#8899aa";
};

function drawRegisterRoll(now: number): void {
  const rx0 = 80;
  const rx1 = W - 20;
  const ry0 = 386;
  const rh = 124; // 32 registers * ~4px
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
    const x = rx1 - (age / ROLL_MS) * span;
    if (x < rx0) continue;
    const y = ry0 + w.offset * rowH;
    ctx.fillStyle = REG_COLOR(w.offset);
    ctx.globalAlpha = Math.max(0.25, 1 - age / ROLL_MS);
    ctx.fillRect(x, y, 2, Math.max(2, rowH - 1));
    ctx.globalAlpha = 1;
  }
  // "now" edge
  ctx.strokeStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(rx1, ry0 - 2);
  ctx.lineTo(rx1, ry0 + rh + 2);
  ctx.stroke();
}

// ---------------------------------------------------------------- controls
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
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
  manual = $("manual").checked
    ? { zone: $("zone").value as ThemeId, intensity: Number($("intens").value) }
    : null;
});
$("zone").addEventListener("change", () => {
  if (manual) manual = { zone: $("zone").value as ThemeId, intensity: Number($("intens").value) };
});
$("intens").addEventListener("input", () => {
  if (manual) manual = { zone: $("zone").value as ThemeId, intensity: Number($("intens").value) };
});

// ---------------------------------------------------------------- PSID controls
function refreshPsidSongSelect(): void {
  const sel = $("psidSong") as HTMLSelectElement;
  sel.innerHTML = "";
  psidList.forEach((e, i) => {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = `${e.file.name} — song ${e.song}`;
    sel.appendChild(opt);
  });
  ($("psidPlay") as HTMLButtonElement).disabled = psidList.length === 0;
}

function updatePsidInfo(): void {
  const info = $("psidInfo");
  info.textContent = psidActive && psidPlayer
    ? `${psidPlayer.file.name} · ${psidPlayer.file.author} · ${psidPlayer.file.released}`
    : "";
}

async function startPsid(entry: PsidEntry): Promise<void> {
  psidStatus = "";
  lastPsidEntry = entry;
  if (!audioOn) {
    audioOn = true;
    ($("audio") as HTMLInputElement).checked = true;
  }
  await bridge.start();
  // VICE/vsid filter DAC bias: 500 mV for the 6581, 0 for the 8580.
  bridge.enterRawMode(entry.file.sidModel === "8580" ? 0 : 500);
  playing = false;
  ($("start") as HTMLButtonElement).textContent = "play sim";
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
      write: () => {},
      read: (c, o) => bridge.sidRead(c, o),
    },
    { pal: ($("psidPal") as HTMLInputElement).checked }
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
  ($("psidStop") as HTMLButtonElement).disabled = false;
  updatePsidInfo();
}

function stopPsid(): void {
  bridge.psidPlayer = null;
  bridge.exitRawMode();
  psidPlayer = null;
  psidActive = false;
  ($("psidStop") as HTMLButtonElement).disabled = true;
  updatePsidInfo();
}

($("psidFile") as HTMLInputElement).addEventListener("change", async () => {
  const input = $("psidFile") as HTMLInputElement;
  psidStatus = "";
  for (const f of Array.from(input.files ?? [])) {
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const file = parsePsid(bytes);
      if (file.playAddress === 0) {
        // play() would throw (no VIC/CIA IRQ emulation yet); keep them out
        // of the song list instead of crashing the audio callback on play.
        psidStatus = `${f.name}: playAddress=0 (IRQ-driven) — not playable yet`;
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
  const idx = Number(($("psidSong") as HTMLSelectElement).value);
  const entry = psidList[idx];
  if (entry) void startPsid(entry);
});

$("psidStop").addEventListener("click", () => stopPsid());

// The video standard is baked into the player at init ($02A6 + VBI rate),
// so flipping the checkbox mid-tune restarts playback with the new standard.
// CIA-timed tunes keep their 60Hz either way — the restart still re-inits $02A6.
$("psidPal").addEventListener("change", () => {
  if (psidActive && lastPsidEntry) {
    stopPsid();
    void startPsid(lastPsidEntry);
  }
});

(window as unknown as { __lab: unknown }).__lab = {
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
      return psidPlayer
        ? {
            name: psidPlayer.file.name,
            author: psidPlayer.file.author,
            rate: psidPlayer.rateHz(),
            playAddress: psidPlayer.file.playAddress,
            version: psidPlayer.file.version,
          }
        : null;
    },
    get status() {
      return psidStatus;
    },
  },
  /** Smoke hook: parse bytes, load and start playback of the start song. */
  async loadPsid(bytes: number[]): Promise<void> {
    const file = parsePsid(new Uint8Array(bytes));
    psidList = [{ file, song: file.startSong }];
    refreshPsidSongSelect();
    await startPsid(psidList[0]);
  },
  stopPsid,
};

requestAnimationFrame(frame);