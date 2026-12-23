// The play scene: owns the deterministic Run, the VN player, FX and the
// gate orchestration between sim and narrative. debuff Scene contract.
import type { Scene } from "@debuffjp/core";
import { Run } from "../engine/sim.ts";
import { EMPTY_INPUT, type Input, type SimEvent } from "../engine/types.ts";
import { SIM } from "../engine/defs.ts";
import {
  VnPlayer,
  introScene,
  huntBriefing,
  QUEST_CLEAR_SCENE,
  TRIAL_OPEN_SCENE,
  CHESS_WIN_SCENE,
  CHESS_DRAW_SCENE,
  pickTaunt,
  CAPTURE_QUIPS,
  BREAKTHROUGH_QUIP,
  TURN_QUIP,
} from "./vn.ts";
import { Renderer, type Particle, type FloatText, type ViewMode } from "./render.ts";
import { OPTION_ROWS, optionRowRect, type OptionId } from "./render.ts";
import {
  InputHub,
  isTouchDevice,
  orientationAssist,
  type RotatePref,
  type UiActions,
} from "./input.ts";
import { Sfx } from "./audio.ts";

const W = SIM.W;
const H = SIM.H;

export interface PlayDeps {
  canvas: HTMLCanvasElement;
  seed: number;
  sfx?: Sfx;
  /** Called when the run ends so main can persist meta. */
  onGameOver?: (score: number, hunts: number, bestCombo: number) => void;
}

export class PlayScene implements Scene {
  readonly id = "play";
  run: Run;
  vn = new VnPlayer();
  renderer = new Renderer();
  sfx: Sfx;
  private deps: PlayDeps;
  private input: InputHub | null = null;
  private particles: Particle[] = [];
  private texts: FloatText[] = [];
  private bannerTxt = "";
  private bannerSub = "";
  private bannerT = 0;
  private time = 0;
  private paused = false;
  private lighting = true;
  private quip = "";
  private quipT = 0;
  // options menu + manual control overrides (detection is only a default)
  private controlPref: "auto" | "touch" | "keys" = "auto";
  private rotatePref: RotatePref = "auto";
  private touchAuto = false;
  private optionsOpen = false;
  private optSel = 0;
  private vnPending: (() => void) | null = null;
  private huntVnShown = 0;
  best = 0;
  metaBestCombo = 0;
  metaHunts = 0;
  /** Headless/test injection: when set, overrides the keyboard every frame. */
  scriptedInput: Input | null = null;
  /** Set by main after loading meta. */
  setMeta(best: number, bestCombo: number, hunts: number): void {
    this.best = best;
    this.metaBestCombo = bestCombo;
    this.metaHunts = hunts;
  }

  private ctx: CanvasRenderingContext2D | null = null;

  constructor(deps: PlayDeps) {
    this.deps = deps;
    this.run = new Run(deps.seed);
    this.sfx = deps.sfx || new Sfx();
  }

  /** The scene draws through the renderer's 2d backend context (draw.raw). */
  private ensureCtx(draw: unknown): CanvasRenderingContext2D {
    if (!this.ctx) {
      // spryte exposes the raw backend as { kind: "2d", ctx } (or a WebGL2 context)
      const raw = (draw as { raw?: { kind?: string; ctx?: CanvasRenderingContext2D } }).raw;
      if (!raw || raw.kind !== "2d" || !raw.ctx) {
        throw new Error("play scene needs the Canvas 2D backend (renderer: \"2d\")");
      }
      this.ctx = raw.ctx;
    }
    return this.ctx;
  }

  /** Pointer/click in logical coordinates. */
  pointer(x: number, y: number): void {
    if (this.mode === "options") {
      for (let i = 0; i < OPTION_ROWS.length; i++) {
        const r = optionRowRect(i);
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          this.optSel = i;
          this.activateOption(OPTION_ROWS[i].id);
          return;
        }
      }
      return;
    }
    if (this.vn.active) {
      this.advance();
      return;
    }
    switch (this.mode) {
      case "menu":
        this.startRun();
        break;
      case "itempick": {
        const choices = this.run.itemChoices || [];
        for (let i = 0; i < choices.length; i++) {
          const cx = W / 2 + (i - 1) * 260;
          const cy = H / 2;
          if (x >= cx - 110 && x <= cx + 110 && y >= cy - 90 && y <= cy + 90) {
            this.run.chooseItem(i);
            this.processEvents(this.run.drainEvents());
            this.syncMode();
            return;
          }
        }
        break;
      }
      case "chess": {
        const ox = 284;
        const oy = 140;
        const cell = 44;
        const span = 4 * cell + 40;
        const planes: [number, number][] = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ];
        for (let pi = 0; pi < 4; pi++) {
          for (let cy2 = 0; cy2 < 4; cy2++) {
            for (let cx2 = 0; cx2 < 4; cx2++) {
              const rx = ox + planes[pi][0] * span + cx2 * cell;
              const ry = oy + planes[pi][1] * span + cy2 * cell;
              if (x >= rx && x <= rx + cell && y >= ry && y <= ry + cell) {
                this.run.chessMoveTo(cx2, cy2, pi);
                this.processEvents(this.run.drainEvents());
                this.syncMode();
                return;
              }
            }
          }
        }
        break;
      }
      default:
        break;
    }
  }

  enter(): void {
    this.mode = "menu";
    this.touchAuto = isTouchDevice();
    this.loadPrefs();
    orientationAssist.setPref(this.rotatePref);
    orientationAssist.setTouchProvider(() => this.resolvedTouch());
    orientationAssist.init();
    this.input = new InputHub(window, this.uiActions(), {
      canvas: this.deps.canvas,
      isRotated: () => orientationAssist.isRotated(),
      mode: () => this.mode,
      onTap: (x, y) => this.pointer(x, y),
    });
    this.input.setTouchEnabled(this.resolvedTouch());
    try {
      const raw = localStorage.getItem("strikeHunterMeta");
      if (raw) {
        const m = JSON.parse(raw) as { best?: number; bestCombo?: number; hunts?: number };
        this.best = m.best || 0;
        this.metaBestCombo = m.bestCombo || 0;
        this.metaHunts = m.hunts || 0;
      }
    } catch {
      /* private mode */
    }
  }

  private uiActions(): UiActions {
    return {
      advanceVn: () => {
        if (this.vn.active) {
          this.vn.advance();
          this.sfx.beep(1500, 0.03, "square", 0.02);
        } else if (this.mode === "menu") {
          this.startRun();
        }
      },
      cycleWeapon: () => {},
      pause: () => {
        if (this.mode === "play") this.paused = !this.paused;
      },
      toggleRt: () => {
        this.lighting = !this.lighting;
      },
      mute: () => {
        this.sfx.muted = !this.sfx.muted;
      },
      restart: () => {
        if (this.mode === "gameover" || this.mode === "play" || this.mode === "paused") this.startRun();
      },
      startRun: () => {
        if (this.mode === "menu") this.startRun();
      },
      pickItem: (i: number) => {
        if (this.mode === "itempick") {
          this.run.chooseItem(i);
          this.processEvents(this.run.drainEvents());
          this.syncMode();
        }
      },
      toggleTilt: () => {
        this.input?.toggleTilt();
      },
      toggleOptions: () => {
        this.toggleOptions();
      },
      menuKey: (k: string) => {
        this.menuKey(k);
      },
    };
  }

  // ---------------------------------------------------------- options menu
  private resolvedTouch(): boolean {
    return this.controlPref === "touch" || (this.controlPref === "auto" && this.touchAuto);
  }

  private applyControls(): void {
    this.input?.setTouchEnabled(this.resolvedTouch());
  }

  private loadPrefs(): void {
    try {
      const raw = localStorage.getItem("strikeHunterPrefs");
      if (!raw) return;
      const p = JSON.parse(raw) as { controls?: string; rotation?: string };
      if (p.controls === "touch" || p.controls === "keys") this.controlPref = p.controls;
      if (p.rotation === "on" || p.rotation === "off") this.rotatePref = p.rotation;
    } catch {
      /* private mode */
    }
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(
        "strikeHunterPrefs",
        JSON.stringify({ controls: this.controlPref, rotation: this.rotatePref })
      );
    } catch {
      /* private mode */
    }
  }

  toggleOptions(): void {
    if (this.optionsOpen) this.closeOptions();
    else this.openOptions();
  }

  private openOptions(): void {
    if (this.mode === "options") return;
    this.optionsOpen = true;
    this.optSel = 0;
    this.mode = "options";
  }

  private closeOptions(): void {
    if (!this.optionsOpen) return;
    this.optionsOpen = false;
    if (this.vn.active) {
      this.mode = "vn";
      return;
    }
    if (this.run.phase === "idle") {
      this.mode = "menu";
      return;
    }
    this.syncMode();
  }

  /** Every key pressed while the options menu is open. */
  menuKey(k: string): void {
    switch (k) {
      case "escape":
      case "p":
        this.closeOptions();
        break;
      case "arrowup":
      case "w":
        this.optSel = (this.optSel + OPTION_ROWS.length - 1) % OPTION_ROWS.length;
        break;
      case "arrowdown":
      case "s":
        this.optSel = (this.optSel + 1) % OPTION_ROWS.length;
        break;
      case "arrowleft":
      case "a":
      case "arrowright":
      case "d":
      case "enter":
      case " ":
        this.activateOption(OPTION_ROWS[this.optSel].id);
        break;
      case "r":
        this.closeOptions();
        if (this.mode !== "menu") this.startRun();
        break;
      default:
        break;
    }
  }

  activateOption(id: OptionId): void {
    const cycle = <T extends string>(v: T, order: T[]): T =>
      order[(order.indexOf(v) + 1) % order.length];
    switch (id) {
      case "controls":
        this.controlPref = cycle(this.controlPref, ["auto", "touch", "keys"] as const);
        this.applyControls();
        this.savePrefs();
        break;
      case "rotation":
        this.rotatePref = cycle(this.rotatePref, ["auto", "on", "off"] as const);
        orientationAssist.setPref(this.rotatePref);
        this.savePrefs();
        break;
      case "lighting":
        this.lighting = !this.lighting;
        break;
      case "sound":
        this.sfx.muted = !this.sfx.muted;
        break;
      case "resume":
        this.closeOptions();
        break;
      case "restart":
        this.closeOptions();
        this.startRun();
        break;
      case "title":
        this.closeOptions();
        this.mode = "menu";
        break;
    }
  }

  private optionValues(): Record<OptionId, string> {
    return {
      controls: this.controlPref.toUpperCase(),
      rotation: this.rotatePref.toUpperCase(),
      lighting: this.lighting ? "ON" : "OFF",
      sound: this.sfx.muted ? "OFF" : "ON",
      resume: "",
      restart: "",
      title: "",
    };
  }

  /** Public so tests (and the menu) can kick off a run. */
  startRun(): void {
    this.run = new Run(this.deps.seed + (this.run.tick > 0 ? 1 : 0));
    this.particles = [];
    this.texts = [];
    this.quip = "";
    this.quipT = 0;
    this.paused = false;
    this.huntVnShown = 0;
    this.mode = "vn";
    this.vn.start(introScene(), () => {
      this.mode = "play";
      this.run.start();
      this.processEvents(this.run.drainEvents());
      this.syncMode();
    });
  }

  private mode: ViewMode | "vn" = "menu";

  private syncMode(): void {
    if (this.vn.active) {
      this.mode = "vn";
      return;
    }
    if (this.run.phase === "gameover") {
      this.mode = "gameover";
      this.persistMeta();
      return;
    }
    switch (this.run.phase) {
      case "itempick":
        this.mode = "itempick";
        break;
      case "chess":
        this.mode = "chess";
        break;
      default:
        this.mode = this.paused ? "paused" : "play";
    }
  }

  private persistMeta(): void {
    try {
      const m = {
        best: Math.max(this.best, this.run.score),
        bestCombo: Math.max(this.metaBestCombo, this.run.bestCombo),
        hunts: this.metaHunts + this.run.hunts,
      };
      this.best = m.best;
      this.metaBestCombo = m.bestCombo;
      this.metaHunts = m.hunts;
      localStorage.setItem("strikeHunterMeta", JSON.stringify(m));
      localStorage.setItem("strikeHunterBest", String(m.best));
    } catch {
      /* private mode */
    }
    if (this.deps.onGameOver) this.deps.onGameOver(this.run.score, this.run.hunts, this.run.bestCombo);
  }

  // ---------------------------------------------------------------- update
  // Fixed step: the scene advances the sim exactly one tick per update.
  update(_dt: number, _game?: unknown): void {
    const dt = 1 / 60; // fixed step: the scene advances the sim one tick per update
    this.time += dt;
    this.updateFx(dt);
    if (this.quipT > 0) this.quipT -= dt;
    if (this.bannerT > 0 && this.mode === "play") this.bannerT -= dt;

    // the options menu freezes sim and VN alike
    if (this.mode === "options") return;

    if (this.vn.active) {
      this.vn.update(dt);
      return;
    }
    if (this.mode === "menu" || this.mode === "gameover") return;
    if (this.paused) return;

    // gates: the sim waits for the client; drive narrative, then continue
    this.processEvents(this.run.drainEvents());
    if (this.run.gate) {
      this.handleGate();
      return;
    }
    const input = this.scriptedInput ?? (this.input ? this.input.frame() : EMPTY_INPUT);
    this.run.step(input);
    this.processEvents(this.run.drainEvents());
    this.syncMode();
  }

  /** VN overlay advanced by SPACE/ENTER/click. */
  advance(): void {
    if (this.vn.active) {
      this.vn.advance();
      this.sfx.beep(1500, 0.03, "square", 0.02);
      if (!this.vn.active && this.vnPending) {
        const cb = this.vnPending;
        this.vnPending = null;
        cb();
      }
    }
  }

  private playVn(lines: Parameters<VnPlayer["start"]>[0], onDone: () => void): void {
    this.vnPending = onDone;
    this.vn.start(lines, () => {
      this.vnPending = null;
      if (onDone) onDone();
    });
  }

  private handleGate(): void {
    const run = this.run;
    if (run.gate === "waveClear") {
      // rival banter between some waves (never right before a hunt)
      const next = run.wave + 1;
      if (run.wave % 4 !== 0 && next % 4 !== 0 && run.wave % 3 === 0) {
        this.playVn(pickTaunt(run.wave), () => {
          run.continueAfterWaveClear();
          this.processEvents(run.drainEvents());
          this.syncMode();
        });
      } else {
        run.continueAfterWaveClear();
        this.processEvents(run.drainEvents());
        this.syncMode();
      }
      return;
    }
    if (run.gate === "questClear") {
      this.playVn(QUEST_CLEAR_SCENE, () => {
        run.beginItemPick(true);
        this.processEvents(run.drainEvents());
        this.syncMode();
      });
      return;
    }
    if (run.gate === "trial") {
      this.playVn(TRIAL_OPEN_SCENE, () => {
        run.beginChess();
        this.processEvents(run.drainEvents());
        this.syncMode();
      });
      return;
    }
    if (run.gate === "chessEnd") {
      const result = run.chess.result;
      this.playVn(result === "win" ? CHESS_WIN_SCENE : CHESS_DRAW_SCENE, () => {
        run.continueAfterChess();
        this.processEvents(run.drainEvents());
        this.syncMode();
      });
    }
  }

  // ---------------------------------------------------------------- events
  private processEvents(events: SimEvent[]): void {
    for (const e of events) {
      const d = e.data || {};
      switch (e.type) {
        case "waveStart":
          this.banner("WAVE " + d.wave, d.eventName ? "EVENT — " + d.eventName : "Destroy all monster parts");
          break;
        case "huntBegin":
          this.banner("HUNT BEGIN", "Target: " + d.name + " — break every part");
          this.sfx.quest();
          if (this.huntVnShown < Number(d.wave)) {
            this.huntVnShown = Number(d.wave);
            // briefing VN interleaves with the boss entry
            this.playVn(huntBriefing(String(d.name)), () => {});
          }
          break;
        case "blockBroken":
          this.explode(Number(d.score) > 200 ? 26 : 14);
          this.sfx.break_();
          break;
        case "jetKilled":
          this.textAt(Number(d.x), Number(d.y), "+" + d.score, "#ffe28a", 14);
          this.explodeAt(Number(d.x), Number(d.y), 18);
          this.sfx.break_();
          break;
        case "jetSpawn":
          break;
        case "overheat":
          this.textAt(this.run.ship.x, this.run.ship.y - 40, "OVERHEAT!", "#ff6644", 18);
          this.sfx.deny();
          break;
        case "cooled":
          this.textAt(this.run.ship.x, this.run.ship.y - 34, "WEAPONS COOLED", "#9dffb0", 13);
          break;
        case "weaponCycle":
          this.sfx.pick();
          break;
        case "dash":
          this.sfx.beep(300, 0.12, "triangle", 0.06, 500);
          break;
        case "bomb":
          this.renderer.shake(0.4, 8);
          this.explodeAt(this.run.ship.x, this.run.ship.y - 40, 30);
          this.textAt(W / 2, H / 2 - 60, "BOMB!", "#ffcc44", 28);
          this.sfx.bomb();
          break;
        case "hurt":
          this.renderer.shake(0.3, 7);
          this.textAt(this.run.ship.x, this.run.ship.y - 30, String(d.reason || "-1 HP"), "#ff6666", 16);
          this.sfx.hurt();
          break;
        case "shieldAbsorb":
          this.textAt(this.run.ship.x, this.run.ship.y - 30, "AEGIS SHIELD!", "#88aaff", 16);
          this.sfx.pick();
          break;
        case "bossEnrage":
          this.textAt(W / 2, 210, "TARGET ENRAGED!", "#ff4444", 28);
          this.sfx.beep(90, 0.5, "sawtooth", 0.1, -30);
          break;
        case "partDestroyed":
          this.renderer.shake(0.25, 6);
          this.textAt(W / 2, 240, "PART DESTROYED", "#ff8866", 16);
          this.sfx.quest();
          break;
        case "questComplete":
          this.renderer.shake(0.6, 12);
          this.explodeAt(W / 2, 200, 60);
          this.textAt(W / 2, 220, "QUEST COMPLETE", "#7dff9b", 34);
          break;
        case "split":
          this.textAt(Number(d.x), Number(d.y) + 16, "SPLIT!", "#66cc66", 13);
          break;
        case "diverDetached":
          this.textAt(Number(d.x), Number(d.y) + 16, "DIVER DETACHED!", "#bb66ee", 13);
          break;
        case "regenPulse":
          this.textAt(Number(d.x), Number(d.y) - 8, "REGEN PULSE", "#ff99cc", 12);
          break;
        case "shardEscaped":
          this.textAt(Math.min(Math.max(Number(d.x), 50), W - 50), this.run.ship.y - 20, "SHARD ESCAPED", "#5a7aa8", 11);
          break;
        case "chessCapture":
          this.sfx.quest();
          this.quip = CAPTURE_QUIPS[Number(d.captured) % CAPTURE_QUIPS.length];
          this.quipT = 3.5;
          break;
        case "chessBreach":
          this.quip = BREAKTHROUGH_QUIP;
          this.quipT = 3.5;
          break;
        case "chessEnd":
          if (this.quipT <= 0) {
            this.quip = TURN_QUIP;
            this.quipT = 3;
          }
          break;
        case "itemOffer":
          this.sfx.pick();
          break;
        case "itemPicked":
          this.textAt(W / 2, H / 2 + 130, "mutation acquired!", "#9dff9d", 18);
          this.sfx.quest();
          break;
        case "pickup":
          if (d.kind === "heart") this.sfx.heart();
          else if (d.kind === "coin") this.sfx.pick();
          break;
        case "gameOver":
          this.sfx.hurt();
          break;
        case "laser":
          if (!d.hit) this.sfx.beep(1200, 0.09, "sawtooth", 0.05, -700);
          else this.sfx.hit();
          break;
        case "shot":
          this.sfx.shoot();
          break;
        default:
          break;
      }
    }
  }

  private banner(txt: string, sub: string): void {
    this.bannerTxt = txt;
    this.bannerSub = sub;
    this.bannerT = 2.0;
  }

  // -------------------------------------------------------------------- fx
  private explode(n: number): void {
    this.explodeAt(this.run.ship.x, this.run.ship.y, n);
  }
  private explodeAt(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 220;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.3 + Math.random() * 0.5,
        t: 0,
        color: "#ffaa55",
        r: 1.5 + Math.random() * 2.5,
      });
    }
  }
  private textAt(x: number, y: number, txt: string, color: string, size: number): void {
    this.texts.push({ x, y, txt, color, size, t: 0, life: 1.4 });
  }
  private updateFx(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
      if (p.t > p.life) this.particles.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += dt;
      t.y -= 24 * dt;
      if (t.t > t.life) this.texts.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- render
  render(_draw?: unknown, _alpha?: number, _game?: unknown): void {
    const view = {
      mode: this.mode === "vn" ? (this.run.phase === "gameover" ? "gameover" : this.baseMode()) : this.mode,
      run: this.run,
      vn: this.vn,
      vnActive: this.vn.active,
      particles: this.particles,
      texts: this.texts,
      bannerTxt: this.bannerTxt,
      bannerSub: this.bannerSub,
      bannerT: this.bannerT,
      lighting: this.lighting,
      time: this.time,
      quip: this.quip,
      quipT: this.quipT,
      best: this.best,
      metaBestCombo: this.metaBestCombo,
      metaHunts: this.metaHunts,
      touch:
        this.input && (this.mode === "play" || this.mode === "paused")
          ? this.input.touch
          : null,
      options: this.optionsOpen
        ? { sel: this.optSel, values: this.optionValues() }
        : null,
    };
    this.renderer.draw(this.ensureCtx(_draw), view, 1 / 60);
  }

  private baseMode(): ViewMode {
    if (this.run.phase === "gameover") return "gameover";
    switch (this.run.phase) {
      case "itempick":
        return "itempick";
      case "chess":
        return "chess";
      default:
        return this.paused ? "paused" : "play";
    }
  }

  inspect(): unknown {
    return {
      mode: this.mode,
      vn: this.vn.active,
      options: { open: this.optionsOpen, sel: this.optSel, controls: this.controlPref, rotation: this.rotatePref },
      ...this.run.inspect(),
    };
  }
}