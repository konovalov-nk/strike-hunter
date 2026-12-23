// Canvas renderer for the restructured build. Draws the deterministic sim
// state; owns no game logic. Simplified GI (additive glow + ambient veil)
// replaces the shipped game's half-res raytraced light buffer.
import { SIM } from "../engine/defs.ts";
import type { Run } from "../engine/sim.ts";
import type { VnPlayer } from "./vn.ts";
import { drawChar, roundRectPath } from "./sprites.ts";
import { TOUCH_BUTTONS, type TouchUiState } from "./input.ts";

const W = SIM.W;
const H = SIM.H;

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  t: number;
  color: string;
  r: number;
}
export interface FloatText {
  x: number;
  y: number;
  txt: string;
  color: string;
  size: number;
  t: number;
  life: number;
}

export type ViewMode = "menu" | "play" | "itempick" | "chess" | "paused" | "gameover" | "options";

// ---------------------------------------------------------- options menu
export type OptionId =
  | "controls"
  | "rotation"
  | "lighting"
  | "sound"
  | "resume"
  | "restart"
  | "title";
export interface OptionRowDef {
  id: OptionId;
  label: string;
}
export const OPTION_ROWS: OptionRowDef[] = [
  { id: "controls", label: "CONTROLS" },
  { id: "rotation", label: "ROTATION" },
  { id: "lighting", label: "LIGHTING" },
  { id: "sound", label: "SOUND" },
  { id: "resume", label: "RESUME" },
  { id: "restart", label: "RESTART" },
  { id: "title", label: "TO TITLE" },
];
export const OPTION_PANEL = { x: W / 2 - 250, y: 110, w: 500, top: 84, rowH: 46 };
/** Row i's hit rect (shared by the renderer and the pointer hit-test). */
export function optionRowRect(i: number): { x: number; y: number; w: number; h: number } {
  return {
    x: OPTION_PANEL.x + 26,
    y: OPTION_PANEL.y + OPTION_PANEL.top + i * OPTION_PANEL.rowH,
    w: OPTION_PANEL.w - 52,
    h: OPTION_PANEL.rowH - 6,
  };
}
export function optionPanelHeight(): number {
  return OPTION_PANEL.top + OPTION_ROWS.length * OPTION_PANEL.rowH + 46;
}

export interface RenderView {
  mode: ViewMode;
  run: Run;
  vn: VnPlayer;
  vnActive: boolean;
  particles: Particle[];
  texts: FloatText[];
  bannerTxt: string;
  bannerSub: string;
  bannerT: number;
  lighting: boolean;
  time: number;
  quip: string;
  quipT: number;
  best: number;
  metaBestCombo: number;
  metaHunts: number;
  /** Touch UI state; null when touch controls are off (desktop). */
  touch: TouchUiState | null;
  /** Options menu state; null when closed. */
  options: { sel: number; values: Record<OptionId, string> } | null;
}

const BLOCK_COLORS: Record<string, string> = {
  flesh: "#c4574e",
  armor: "#7d8ca3",
  core: "#ffb340",
  spawner: "#7dc95e",
  splitter: "#66cc66",
  diver: "#bb66ee",
  regen: "#ff99cc",
  shard: "#8fd66e",
};

export class Renderer {
  private stars: { x: number; y: number; s: number; v: number }[] = [];
  private shakeT = 0;
  private shakeM = 0;

  constructor() {
    for (let i = 0; i < 90; i++) {
      this.stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        s: 0.5 + Math.random() * 1.5,
        v: 12 + Math.random() * 48,
      });
    }
  }

  shake(t: number, m: number): void {
    this.shakeT = Math.max(this.shakeT, t);
    this.shakeM = Math.max(this.shakeM, m);
  }

  draw(ctx: CanvasRenderingContext2D, view: RenderView, dt: number): void {
    const run = view.run;
    ctx.save();
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      ctx.translate(
        (Math.random() * 2 - 1) * this.shakeM * this.shakeT,
        (Math.random() * 2 - 1) * this.shakeM * this.shakeT
      );
    }
    // background
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#050a1c");
    g.addColorStop(0.6, "#0a1430");
    g.addColorStop(1, "#101c40");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    for (const s of this.stars) {
      s.y += s.v * dt;
      if (s.y > H) {
        s.y = -2;
        s.x = Math.random() * W;
      }
      ctx.globalAlpha = 0.3 + s.s * 0.3;
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    if (view.mode === "menu") {
      this.drawMenu(ctx, view);
      ctx.restore();
      return;
    }

    this.drawBlocks(ctx, run);
    if (run.boss) this.drawBoss(ctx, run);
    this.drawJets(ctx, run);
    this.drawPickups(ctx, run);
    this.drawShip(ctx, run, view.time);
    this.drawBullets(ctx, run);
    this.drawParticles(ctx, view);
    this.drawTexts(ctx, view);
    if (view.lighting) this.drawLighting(ctx, run, view.time, view.particles);
    this.drawHud(ctx, view);
    if (view.touch) this.drawTouchUi(ctx, view.touch);

    if (view.bannerT > 0 && view.mode === "play") this.drawBanner(ctx, view);
    if (view.mode === "itempick") this.drawItemPick(ctx, run);
    if (view.mode === "chess") this.drawChess(ctx, view);
    if (view.mode === "paused") this.overlayText(ctx, "PAUSED", "press P to resume");
    if (view.mode === "gameover") this.drawGameOver(ctx, view);
    if (view.vnActive) this.drawVn(ctx, view);
    if (view.mode === "options" && view.options) this.drawOptions(ctx, view);
    ctx.restore();
  }

  // ------------------------------------------------------------- touch ui
  private drawTouchUi(ctx: CanvasRenderingContext2D, t: TouchUiState): void {
    if (!t.enabled) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const b of TOUCH_BUTTONS) {
      const tiltActive = b.id === "tilt" && t.tiltOn;
      const pressed = t.pressed[b.id];
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = tiltActive
        ? "rgba(255,220,120,0.32)"
        : pressed
          ? "rgba(140,190,255,0.42)"
          : "rgba(90,122,168,0.16)";
      ctx.fill();
      ctx.strokeStyle = tiltActive ? "#ffdc78" : "rgba(140,190,255,0.5)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = tiltActive ? "#ffe9b0" : "#cfe3ff";
      ctx.font = `bold ${b.id === "fire" ? 16 : 11}px "Courier New", monospace`;
      ctx.fillText(tiltActive ? "TILT·ON" : b.label, b.x, b.y);
    }
    if (t.dragging) {
      // drag anchor: where the finger first touched
      ctx.beginPath();
      ctx.arc(t.anchorX, t.anchorY, 7, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(207,227,255,0.55)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ------------------------------------------------------------- entities
  private drawBlocks(ctx: CanvasRenderingContext2D, run: Run): void {
    for (const b of run.blocks) {
      if (b.hp <= 0) continue;
      ctx.fillStyle = b.flash > 0 ? "#ffffff" : BLOCK_COLORS[b.type] || "#fff";
      ctx.globalAlpha = 0.9;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
      // hp pips
      const ratio = b.hp / b.maxhp;
      if (ratio < 1) {
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(b.x + 3, b.y + b.h - 6, (b.w - 6) * ratio, 3);
      }
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      if (b.type === "spawner") {
        ctx.fillStyle = "#2c5c1e";
        ctx.fillRect(cx - 4, cy - 4, 8, 8);
      }
      if (b.type === "splitter") {
        ctx.fillStyle = "#2c5c1e";
        for (const gx of [-12, 0, 12]) ctx.fillRect(cx + gx - 2, cy - 2, 4, 4);
      }
      if (b.type === "diver") {
        ctx.fillStyle = "#5a2a7a";
        ctx.beginPath();
        ctx.moveTo(cx - 9, b.y + 7);
        ctx.lineTo(cx + 9, b.y + 7);
        ctx.lineTo(cx, b.y + b.h - 6);
        ctx.closePath();
        ctx.fill();
        if (b.detached) {
          ctx.strokeStyle = "rgba(187,102,238,0.6)";
          ctx.beginPath();
          ctx.moveTo(cx - 6, b.y - 4);
          ctx.lineTo(cx - 6, b.y - 16);
          ctx.moveTo(cx + 6, b.y - 4);
          ctx.lineTo(cx + 6, b.y - 20);
          ctx.stroke();
        }
      }
      if (b.type === "regen") {
        ctx.fillStyle = "#aa4477";
        ctx.fillRect(cx - 3, b.y + 6, 6, b.h - 12);
        ctx.fillRect(cx - 10, cy - 3, 20, 6);
      }
      if (b.isPart) {
        ctx.strokeStyle = "rgba(255,80,60,0.8)";
        ctx.lineWidth = 2;
        ctx.strokeRect(b.x - 1.5, b.y - 1.5, b.w + 3, b.h + 3);
        ctx.lineWidth = 1;
      }
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D, run: Run): void {
    const b = run.boss!;
    const T = {
      wyvern: { bw: 90, bh: 55, color: "#5a2f3a", wing: "#78323c", horns: true },
      behemoth: { bw: 150, bh: 60, color: "#4a4232", wing: "#5c5240", horns: false },
      tyrant: { bw: 70, bh: 70, color: "#324a5a", wing: "#3d5a70", horns: true },
    }[b.type];
    ctx.save();
    ctx.translate(b.x, b.y);
    const hurt = b.hurtT > 0;
    const col = hurt ? "#ffffff" : b.enraged ? "#7a2f2f" : T.color;
    ctx.fillStyle = hurt ? "#ffffff" : T.wing;
    const flap = Math.sin(b.t * 4) * 14;
    ctx.beginPath();
    ctx.moveTo(-T.bw * 0.9, 0);
    ctx.lineTo(-T.bw * 2.1, -40 + flap);
    ctx.lineTo(-T.bw * 1.3, 40);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(T.bw * 0.9, 0);
    ctx.lineTo(T.bw * 2.1, -40 - flap);
    ctx.lineTo(T.bw * 1.3, 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 20, T.bw, T.bh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -40, T.bw * 0.52, T.bh * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    if (T.horns) {
      ctx.strokeStyle = "#e8d8b0";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-T.bw * 0.33, -T.bh * 0.9);
      ctx.lineTo(-T.bw * 0.58, -T.bh * 1.55);
      ctx.moveTo(T.bw * 0.33, -T.bh * 0.9);
      ctx.lineTo(T.bw * 0.58, -T.bh * 1.55);
      ctx.stroke();
      ctx.lineWidth = 1;
    } else {
      ctx.strokeStyle = "#d8cbb0";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-T.bw * 0.3, -T.bh * 0.5);
      ctx.quadraticCurveTo(-T.bw * 0.45, -T.bh * 1.1, -T.bw * 0.2, -T.bh * 1.2);
      ctx.moveTo(T.bw * 0.3, -T.bh * 0.5);
      ctx.quadraticCurveTo(T.bw * 0.45, -T.bh * 1.1, T.bw * 0.2, -T.bh * 1.2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.fillStyle = b.enraged ? "#ff5533" : "#ffdd44";
    ctx.beginPath();
    ctx.arc(-T.bw * 0.18, -T.bh * 0.75, 6, 0, Math.PI * 2);
    ctx.arc(T.bw * 0.18, -T.bh * 0.75, 6, 0, Math.PI * 2);
    ctx.fill();
    if (b.enraged) {
      ctx.fillStyle = "rgba(255,60,40," + (0.25 + 0.15 * Math.sin(b.t * 10)) + ")";
      ctx.beginPath();
      ctx.ellipse(0, 0, T.bw * 1.4, T.bh * 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = b.enraged ? "#ff8877" : "#ffb0a0";
    ctx.font = "bold 15px Courier New";
    ctx.textAlign = "center";
    ctx.fillText(
      b.name + " [" + b.type.toUpperCase() + "]  — parts left: " + b.partsLeft + (b.enraged ? "  [ENRAGED]" : ""),
      W / 2,
      26
    );
    ctx.textAlign = "left";
  }

  private drawJets(ctx: CanvasRenderingContext2D, run: Run): void {
    for (const j of run.jets) {
      if (j.hp <= 0) continue;
      ctx.save();
      ctx.translate(j.x, j.y);
      ctx.scale(j.dir, 1);
      ctx.fillStyle = j.flash > 0 ? "#ffffff" : "#8a3a3a";
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-20, -4);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-20, 4);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#3a1a1a";
      ctx.stroke();
      ctx.fillStyle = "#ffcc66";
      ctx.beginPath();
      ctx.ellipse(6, -2, 5, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,120,60," + (0.5 + Math.random() * 0.4) + ")";
      ctx.beginPath();
      ctx.moveTo(-20, -3);
      ctx.lineTo(-30 - Math.random() * 6, 0);
      ctx.lineTo(-20, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (j.hp < j.maxhp) {
        ctx.fillStyle = "#3a1a1a";
        ctx.fillRect(j.x - 20, j.y - 18, 40, 4);
        ctx.fillStyle = "#ff6655";
        ctx.fillRect(j.x - 20, j.y - 18, (40 * j.hp) / j.maxhp, 4);
      }
    }
  }

  private drawShip(ctx: CanvasRenderingContext2D, run: Run, time: number): void {
    const s = run.ship;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.iframe > 0 && Math.floor(time * 20) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.fillStyle = "#8fd6ff";
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(-s.w / 2, 8);
    ctx.lineTo(-s.w / 2 + 10, 12);
    ctx.lineTo(0, 4);
    ctx.lineTo(s.w / 2 - 10, 12);
    ctx.lineTo(s.w / 2, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1e3f66";
    ctx.stroke();
    ctx.fillStyle = "#1e3f66";
    ctx.beginPath();
    ctx.ellipse(0, -6, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (run.shields > 0) {
      ctx.strokeStyle = "rgba(136,170,255," + (0.45 + 0.3 * Math.sin(time * 5)) + ")";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -4, s.w / 2 + 12, 22, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.restore();
  }

  private drawBullets(ctx: CanvasRenderingContext2D, run: Run): void {
    for (const bm of run.beams) {
      const a = Math.max(0, Math.min(1, bm.ttl / 0.14));
      const g = ctx.createLinearGradient(bm.x - 10, 0, bm.x + 10, 0);
      g.addColorStop(0, "rgba(100,220,255,0)");
      g.addColorStop(0.5, "rgba(170,240,255," + 0.8 * a + ")");
      g.addColorStop(1, "rgba(100,220,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(bm.x - 10, 0, 20, run.ship.y - 8);
      ctx.fillStyle = "rgba(255,255,255," + 0.55 * a + ")";
      ctx.fillRect(bm.x - 2, 0, 4, run.ship.y - 8);
    }
    for (const bl of run.bullets) {
      ctx.fillStyle = bl.homing ? "#ffcc66" : "#bfe9ff";
      ctx.beginPath();
      ctx.arc(bl.x, bl.y, bl.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const e of run.ebullets) {
      ctx.fillStyle = "#ff7766";
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, run: Run): void {
    for (const p of run.pickups) {
      const col = p.kind === "heart" ? "#ff6e96" : p.kind === "coin" ? "#ffd250" : "#be78ff";
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.4)";
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 10px Courier New";
      ctx.textAlign = "center";
      ctx.fillText(p.kind === "heart" ? "+" : p.kind === "coin" ? "g" : "?", p.x, p.y + 3.5);
      ctx.textAlign = "left";
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, view: RenderView): void {
    for (const p of view.particles) {
      const a = 1 - p.t / p.life;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawTexts(ctx: CanvasRenderingContext2D, view: RenderView): void {
    ctx.textAlign = "center";
    for (const t of view.texts) {
      const a = 1 - t.t / t.life;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = t.color;
      ctx.font = "bold " + t.size + "px Courier New";
      ctx.fillText(t.txt, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }

  // -------------------------------------------------------------- lighting
  private drawLighting(
    ctx: CanvasRenderingContext2D,
    run: Run,
    time: number,
    particles: Particle[]
  ): void {
    const blackout = run.waveEvent && run.waveEvent.id === "blackout";
    // ambient veil
    ctx.fillStyle = blackout ? "rgba(10,14,30,0.42)" : "rgba(10,14,30,0.18)";
    ctx.fillRect(0, 0, W, H);
    // additive glows from entities
    ctx.globalCompositeOperation = "lighter";
    const glow = (x: number, y: number, r: number, color: string, i: number): void => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(" + color + "," + i + ")");
      g.addColorStop(1, "rgba(" + color + ",0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    glow(run.ship.x, run.ship.y, 120, "140,200,255", 0.22);
    for (const bl of run.bullets) glow(bl.x, bl.y, 40, "160,220,255", 0.25);
    for (const e of run.ebullets) glow(e.x, e.y, 44, "255,110,90", 0.3);
    for (const j of run.jets) if (j.hp > 0) glow(j.x, j.y, 55, "255,90,70", 0.35);
    for (const b of run.blocks) {
      if (b.hp <= 0) continue;
      if (b.type === "core") glow(b.x + b.w / 2, b.y + b.h / 2, 70, "255,180,80", 0.3);
      if (b.flash > 0) glow(b.x + b.w / 2, b.y + b.h / 2, 60, "255,225,160", 0.4);
    }
    if (run.boss) glow(run.boss.x, run.boss.y, 200, run.boss.enraged ? "255,70,50" : "255,150,90", 0.3);
    for (const bm of run.beams) glow(bm.x, run.ship.y - 200, 90, "100,220,255", 0.4);
    for (const p of particles) glow(p.x, p.y, p.r * 6, "255,160,80", 0.3 * (1 - p.t / p.life));
    if (blackout) {
      // pulsing emergency light around the ship
      glow(run.ship.x, run.ship.y - 20, 160 + Math.sin(time * 3) * 20, "90,120,255", 0.25);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // ------------------------------------------------------------------- HUD
  private drawHud(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const run = view.run;
    // top bar
    ctx.fillStyle = "rgba(4,8,20,0.72)";
    ctx.fillRect(0, 0, W, 40);
    ctx.fillStyle = "#cfe3ff";
    ctx.font = "bold 16px Courier New";
    ctx.fillText("SCORE " + run.score, 12, 26);
    ctx.fillText("WAVE " + run.wave, 220, 26);
    ctx.fillText("GOLD " + run.gold, 360, 26);
    // hearts
    const maxhp = run.maxHP();
    for (let i = 0; i < maxhp; i++) {
      const hx = W - 30 - i * 26;
      ctx.fillStyle = i < run.ship.hp ? "#ff5577" : "#3a1a26";
      ctx.beginPath();
      ctx.arc(hx, 20, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    // lattice buffs
    const buffs: string[] = [];
    if (run.chessBuffs.rate) buffs.push("RATE+" + run.chessBuffs.rate);
    if (run.chessBuffs.dmg) buffs.push("DMG+" + run.chessBuffs.dmg);
    if (run.chessBuffs.fort) buffs.push("HP+" + run.chessBuffs.fort);
    if (run.chessBuffs.chrono) buffs.push("SLO+" + run.chessBuffs.chrono);
    if (buffs.length) {
      ctx.fillStyle = "#9dffb0";
      ctx.font = "12px Courier New";
      ctx.fillText("LATTICE: " + buffs.join(" "), 480, 26);
    }
    // weapon panel
    const weapons = ["TEAR VULCAN", "SEEKER MISSILE", "LANCE BEAM"] as const;
    const wcolors = ["#ffcc66", "#ff8855", "#66ddff"] as const;
    const w = weapons[run.weaponIdx];
    const px = 12;
    const py = H - 70;
    ctx.fillStyle = "rgba(4,8,20,0.72)";
    roundRectPath(ctx, px - 6, py - 18, 224, 62, 8);
    ctx.fill();
    ctx.fillStyle = run.overheated ? "#ff4433" : wcolors[run.weaponIdx];
    ctx.font = "bold 15px Courier New";
    ctx.fillText(w + (run.overheated ? " [OVERHEAT]" : "  [Q]"), px, py);
    ctx.fillStyle = "#22304a";
    ctx.fillRect(px, py + 8, 140, 8);
    ctx.fillStyle = run.overheated ? "#ff4433" : run.heat > 0.7 ? "#ffaa33" : "#66ddff";
    ctx.fillRect(px, py + 8, 140 * Math.min(1, run.heat), 8);
    ctx.strokeStyle = "#3a5a8a";
    ctx.strokeRect(px + 0.5, py + 8.5, 140, 8);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i < run.missileAmmo ? "#ffaa33" : "#3a2c18";
      ctx.fillRect(px + 150 + i * 8, py + 7, 6, 10);
    }
    ctx.font = "12px Courier New";
    ctx.fillStyle = run.ship.dashCd > 0 ? "#5a7aa8" : "#9dffb0";
    ctx.fillText("DASH " + (run.ship.dashCd > 0 ? run.ship.dashCd.toFixed(1) : "RDY"), px, py + 32);
    if (run.shields > 0) {
      ctx.fillStyle = "#88aaff";
      ctx.fillText("SHIELD x" + run.shields, px + 86, py + 32);
    }
    if (run.wind) {
      ctx.fillStyle = "#cfe3ff";
      ctx.fillText("WIND " + (run.wind > 0 ? ">>" : "<<"), px + 168, py + 32);
    }
    // combo
    if (run.combo >= 2) {
      ctx.fillStyle = "#ffe28a";
      ctx.font = "bold 17px Courier New";
      ctx.textAlign = "right";
      ctx.fillText("COMBO x" + run.combo + " — " + run.scoreMult().toFixed(1) + "x SCORE", W - 14, H - 56);
      ctx.textAlign = "left";
    }
    // active event
    if (run.waveEvent) {
      ctx.fillStyle = "#ffcc66";
      ctx.font = "bold 13px Courier New";
      ctx.textAlign = "right";
      ctx.fillText("EVENT: " + run.waveEvent.name, W - 12, 58);
      ctx.textAlign = "left";
    }
  }

  private drawBanner(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const a = Math.min(1, view.bannerT / 0.5);
    ctx.globalAlpha = a;
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe9b0";
    ctx.font = "bold 40px Courier New";
    ctx.fillText(view.bannerTxt, W / 2, H / 2 - 40);
    if (view.bannerSub) {
      ctx.fillStyle = "#cfe3ff";
      ctx.font = "16px Courier New";
      ctx.fillText(view.bannerSub, W / 2, H / 2 - 8);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }

  // -------------------------------------------------------------- overlays
  private overlayText(ctx: CanvasRenderingContext2D, title: string, sub: string): void {
    ctx.fillStyle = "rgba(4,6,15,0.7)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#cfe3ff";
    ctx.font = "bold 42px Courier New";
    ctx.fillText(title, W / 2, H / 2);
    ctx.font = "16px Courier New";
    ctx.fillText(sub, W / 2, H / 2 + 34);
    ctx.textAlign = "left";
  }

  private drawItemPick(ctx: CanvasRenderingContext2D, run: Run): void {
    ctx.fillStyle = "rgba(4,6,15,0.82)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe9b0";
    ctx.font = "bold 26px Courier New";
    ctx.fillText(run.pendingAfterBoss ? "QUEST REWARD — CHOOSE A MUTATION" : "ORB — CHOOSE A MUTATION", W / 2, 140);
    const choices = run.itemChoices || [];
    for (let i = 0; i < choices.length; i++) {
      const cx = W / 2 + (i - 1) * 260;
      const cy = H / 2;
      ctx.fillStyle = "rgba(20,30,60,0.95)";
      roundRectPath(ctx, cx - 110, cy - 90, 220, 180, 10);
      ctx.fill();
      ctx.strokeStyle = "#5a7aa8";
      ctx.stroke();
      ctx.fillStyle = "#9dffb0";
      ctx.font = "bold 17px Courier New";
      ctx.fillText("[" + (i + 1) + "] " + choices[i].name, cx, cy - 50);
      ctx.fillStyle = "#cfe3ff";
      ctx.font = "13px Courier New";
      const words = choices[i].desc.split(" ");
      let line = "";
      let yy = cy - 16;
      for (const word of words) {
        if ((line + " " + word).trim().length > 26 && line) {
          ctx.fillText(line, cx, yy);
          yy += 18;
          line = word;
        } else line = (line + " " + word).trim();
      }
      if (line) ctx.fillText(line, cx, yy);
      ctx.fillStyle = "#5a7aa8";
      ctx.fillText("lv " + (run.itemLevel(choices[i].id) + 1) + " / " + choices[i].max, cx, cy + 70);
    }
    ctx.textAlign = "left";
  }

  private drawChess(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const run = view.run;
    const c = run.chess;
    ctx.fillStyle = "rgba(4,6,15,0.86)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#d8d8e0";
    ctx.font = "bold 24px Courier New";
    ctx.fillText("THE 4D LATTICE — TURN " + c.turn + " / " + c.maxTurn, W / 2, 60);
    ctx.font = "14px Courier New";
    ctx.fillStyle = "#9dffb0";
    ctx.fillText(c.msg, W / 2, 86);
    if (view.quipT > 0 && view.quip) {
      ctx.fillStyle = "#ff8899";
      ctx.font = "italic 15px Courier New";
      ctx.fillText('THE ARBITER: "' + view.quip + '"', W / 2, 110);
    }
    // 4 planes in a 2x2 arrangement
    const ox = 284;
    const oy = 140;
    const cell = 44;
    const planeW = 4;
    const planes: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    const valid = run.chessValidMoves();
    for (let pi = 0; pi < 4; pi++) {
      const p = planes[pi];
      const bx = ox + p[0] * (planeW * cell + 40);
      const by = oy + p[1] * (planeW * cell + 40);
      ctx.strokeStyle = "#3a4a6a";
      ctx.strokeRect(bx - 4.5, by - 4.5, planeW * cell + 9, planeW * cell + 9);
      ctx.fillStyle = "#8aa0c8";
      ctx.font = "12px Courier New";
      ctx.textAlign = "left";
      ctx.fillText("PLANE d=" + pi, bx, by - 10);
      for (let cy2 = 0; cy2 < 4; cy2++) {
        for (let cx2 = 0; cx2 < 4; cx2++) {
          const r = { x: bx + cx2 * cell, y: by + cy2 * cell, w: cell, h: cell };
          ctx.fillStyle = (cx2 + cy2) % 2 === 0 ? "rgba(30,42,72,0.9)" : "rgba(22,32,56,0.9)";
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeStyle = "#2a3a5a";
          ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
          if (valid.some((m) => m.x === cx2 && m.y === cy2 && m.d === pi)) {
            ctx.fillStyle = "rgba(120,255,160,0.18)";
            ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
          }
          if (run.rockAt(cx2, cy2, pi)) {
            ctx.fillStyle = "#5a6478";
            ctx.beginPath();
            ctx.arc(r.x + r.w / 2, r.y + r.h / 2, 11, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#2a3040";
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.lineWidth = 1;
            ctx.fillStyle = "#8a94a8";
            ctx.beginPath();
            ctx.arc(r.x + r.w / 2 - 3, r.y + r.h / 2 - 3, 3, 0, Math.PI * 2);
            ctx.fill();
          }
          const en = run.enemyAt(cx2, cy2, pi);
          if (en) {
            ctx.fillStyle = en.type === "drone" ? "#ffcc55" : en.type === "lancer" ? "#ff7755" : "#ff44aa";
            ctx.beginPath();
            ctx.arc(r.x + r.w / 2, r.y + r.h / 2, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#141418";
            ctx.font = "bold 12px Courier New";
            ctx.textAlign = "center";
            ctx.fillText(en.type[0].toUpperCase(), r.x + r.w / 2, r.y + r.h / 2 + 4);
            ctx.textAlign = "left";
          }
          if (c.kx === cx2 && c.ky === cy2 && c.kd === pi) {
            ctx.fillStyle = "#9dffb0";
            ctx.beginPath();
            ctx.arc(r.x + r.w / 2, r.y + r.h / 2, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#0a2014";
            ctx.font = "bold 14px Courier New";
            ctx.textAlign = "center";
            ctx.fillText("K", r.x + r.w / 2, r.y + r.h / 2 + 5);
            ctx.textAlign = "left";
          }
        }
      }
    }
    ctx.textAlign = "left";
  }

  private drawGameOver(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const run = view.run;
    ctx.fillStyle = "rgba(4,6,15,0.85)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ff6666";
    ctx.font = "bold 46px Courier New";
    ctx.fillText("HUNT LOST", W / 2, H / 2 - 60);
    ctx.fillStyle = "#cfe3ff";
    ctx.font = "18px Courier New";
    ctx.fillText("Score: " + run.score + "    Wave: " + run.wave + "    Gold: " + run.gold, W / 2, H / 2 - 20);
    ctx.fillText("Best combo: " + view.metaBestCombo + "    Hunts completed: " + view.metaHunts, W / 2, H / 2 + 10);
    ctx.fillText(
      "Best: " + view.best + (run.score >= view.best && run.score > 0 ? "  (NEW RECORD)" : ""),
      W / 2,
      H / 2 + 40
    );
    ctx.fillText("Press R to launch a new operation", W / 2, H / 2 + 90);
    ctx.textAlign = "left";
  }

  private drawMenu(ctx: CanvasRenderingContext2D, view: RenderView): void {
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe9b0";
    ctx.font = "bold 54px Courier New";
    ctx.fillText("STRIKE HUNTER", W / 2, 150);
    ctx.fillStyle = "#8aa0c8";
    ctx.font = "16px Courier New";
    ctx.fillText("ACE COMBAT × MONSTER HUNTER × ARKANOID × Isaac × 4D CHESS", W / 2, 190);
    ctx.fillStyle = "#cfe3ff";
    ctx.font = "15px Courier New";
    // controls block: fixed monospace columns so the dot leaders line up
    const LEAD = 14; // key field
    const COL1 = 32; // left description column
    const COL2K = 50; // right key field starts here
    const COL2D = 73; // right description column
    const ROWW = 84; // every controls row is padded to this width
    const leader = (k: string, len: number): string =>
      k.padEnd(LEAD) + " " + ".".repeat(Math.max(1, len - LEAD - 1));
    const ctl = (a: [string, string], b?: [string, string]): string => {
      let s = leader(a[0], COL1) + a[1];
      if (b) s = s.padEnd(COL2K) + leader(b[0], COL2D - COL2K) + b[1];
      return s.padEnd(ROWW);
    };
    const rows = [
      ctl(["ARROWS / A-D", "move hull"], ["SPACE (hold)", "fire tears"]),
      ctl(["Q", "cycle weapon (VULCAN / MISSILE / LASER)"]),
      ctl(["SHIFT", "dash (i-frames)"], ["B or X", "bomb"]),
      ctl(["1 / 2 / 3", "pick mutation"], ["P", "pause"]),
      ctl(["M", "mute"], ["L", "lighting"]),
      ctl(["ESC / MENU", "options: controls, rotation, sound"]),
      ctl(["TOUCH", "drag left half = steer · buttons right · TILT = gyro"]),
    ];
    const charW = ctx.measureText("M").width;
    const x0 = (W - ROWW * charW) / 2;
    ctx.textAlign = "left";
    let y = 250;
    for (const l of rows) {
      ctx.fillText(l, x0, y);
      y += 22;
    }
    y += 14;
    ctx.textAlign = "center";
    const lines = [
      "Every 4th wave: a HUNT. Break every part to complete the quest,",
      "claim a mutation, then duel the Arbiter on the 4D LATTICE (chess):",
      "capture pieces for permanent buffs — but dodge their advance.",
      "",
      "Story interludes play Danganronpa-style: SPACE / ENTER / CLICK",
      "to advance dialogue. The Arbiter is watching. Hehehe...",
      "",
      "BEST SCORE: " + view.best + "   BEST COMBO: " + view.metaBestCombo + "   HUNTS: " + view.metaHunts,
      "",
      "PRESS SPACE TO LIFT OFF",
    ];
    for (const l of lines) {
      ctx.fillText(l, W / 2, y);
      y += 22;
    }
    ctx.textAlign = "left";
  }

  // --------------------------------------------------------- options menu
  private drawOptions(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const opt = view.options!;
    ctx.fillStyle = "rgba(4,6,15,0.82)";
    ctx.fillRect(0, 0, W, H);
    const ph = optionPanelHeight();
    ctx.fillStyle = "rgba(10,14,26,0.97)";
    roundRectPath(ctx, OPTION_PANEL.x, OPTION_PANEL.y, OPTION_PANEL.w, ph, 10);
    ctx.fill();
    ctx.strokeStyle = "#5a7aa8";
    ctx.lineWidth = 2;
    roundRectPath(ctx, OPTION_PANEL.x, OPTION_PANEL.y, OPTION_PANEL.w, ph, 10);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe9b0";
    ctx.font = "bold 30px Courier New";
    ctx.fillText("MENU", W / 2, OPTION_PANEL.y + 50);
    ctx.font = "16px Courier New";
    for (let i = 0; i < OPTION_ROWS.length; i++) {
      const row = OPTION_ROWS[i];
      const r = optionRowRect(i);
      const sel = i === opt.sel;
      if (sel) {
        ctx.fillStyle = "rgba(140,190,255,0.16)";
        roundRectPath(ctx, r.x, r.y, r.w, r.h, 6);
        ctx.fill();
      }
      const cy = r.y + r.h / 2 + 6;
      ctx.textAlign = "left";
      ctx.fillStyle = sel ? "#ffffff" : "#cfe3ff";
      ctx.fillText((sel ? "▶ " : "    ") + row.label, r.x + 14, cy);
      const v = opt.values[row.id];
      if (v) {
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffe9b0";
        ctx.fillText(v, r.x + r.w - 14, cy);
      }
    }
    ctx.textAlign = "center";
    ctx.fillStyle = "#5a7aa8";
    ctx.font = "12px Courier New";
    ctx.fillText(
      "ESC / MENU button closes · ARROWS + ENTER navigate · sim frozen",
      W / 2,
      OPTION_PANEL.y + ph - 18
    );
    ctx.textAlign = "left";
  }

  // -------------------------------------------------------------------- VN
  private drawVn(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const vn = view.vn;
    const line = vn.line;
    if (!line) return;
    ctx.fillStyle = "rgba(4,6,15,0.88)";
    ctx.fillRect(0, 0, W, H);
    // pop-art diagonal stripes in the speaker's colour
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = vn.meta.color;
    ctx.lineWidth = 26;
    for (let i = -6; i < 20; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 90 + ((view.time * 30) % 90), -20);
      ctx.lineTo(i * 90 - 260 + ((view.time * 30) % 90), H + 20);
      ctx.stroke();
    }
    ctx.restore();
    // cast
    const cast = [...new Set(vn.scene ? vn.scene.map((l) => l.who) : [])];
    const others = cast.filter((w) => w !== line.who);
    let side = 0;
    for (const w of others) {
      const sx = side === 0 ? 170 : W - 170;
      side++;
      ctx.save();
      ctx.globalAlpha = 0.45;
      drawChar(ctx, w, sx, H - 250, 1.5, "neutral", view.time);
      ctx.restore();
    }
    const anim = Math.max(0, Math.min(1, vn.animT / 0.18));
    ctx.save();
    ctx.globalAlpha = anim;
    const sy = (1 - anim) * 40;
    drawChar(ctx, line.who, W / 2, H - 235 + sy, 2.7, line.pose, view.time);
    ctx.restore();
    // name plate
    ctx.font = "bold italic 21px Courier New";
    const nw = ctx.measureText(vn.meta.name).width + 36;
    ctx.fillStyle = vn.meta.color;
    roundRectPath(ctx, 120, H - 196, nw, 34, 6);
    ctx.fill();
    ctx.fillStyle = "#0a0e1a";
    ctx.fillText(vn.meta.name, 138, H - 172);
    // text box
    ctx.fillStyle = "rgba(10,14,26,0.95)";
    roundRectPath(ctx, 60, H - 150, W - 120, 120, 8);
    ctx.fill();
    ctx.strokeStyle = vn.meta.color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = "#e8ecf4";
    ctx.font = "17px Courier New";
    const text = vn.visibleText();
    const words = text.split(" ");
    let li = "";
    let ty = H - 118;
    for (const word of words) {
      if ((li + " " + word).trim().length > 68 && li) {
        ctx.fillText(li, 84, ty);
        ty += 24;
        li = word;
      } else li = (li + " " + word).trim();
    }
    if (li) ctx.fillText(li, 84, ty);
    if (vn.state() === "line") {
      ctx.fillStyle = "#ffe9b0";
      ctx.font = "14px Courier New";
      ctx.fillText("▼", W - 90, H - 44);
    }
  }
}

