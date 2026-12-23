// Input: keyboard, touch (drag-to-move + buttons) and tilt (device gamma).
// Pure helpers are exported so tests can drive them without a DOM.
import { SIM } from "../engine/defs.ts";
import { EMPTY_INPUT, type Input } from "../engine/types.ts";

export interface UiActions {
  advanceVn: () => void;
  cycleWeapon: () => void;
  pause: () => void;
  toggleRt: () => void;
  mute: () => void;
  restart: () => void;
  startRun: () => void;
  pickItem: (i: number) => void;
  /** Optional: only wired when touch UI is active. */
  toggleTilt?: () => void;
  /** Optional: options menu (ESC on desktop, MENU button on touch). */
  toggleOptions?: () => void;
  /** Optional: every key while the options menu is open. */
  menuKey?: (k: string) => void;
}

/** True when the primary input is a finger (phone/tablet). */
export function isTouchDevice(): boolean {
  return (
    (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches) ||
    (typeof navigator !== "undefined" && (navigator.maxTouchPoints || 0) > 0)
  );
}

export type RotatePref = "auto" | "on" | "off";

/**
 * Portrait-phone rotation assist: toggles body.rotated so the landscape game
 * can be shown rotated 90deg (CSS) on portrait touch devices. The scene and
 * the bootstrap share one instance; pointer mapping asks it for the state.
 */
export class OrientationAssist {
  private pref: RotatePref = "auto";
  private touchProvider: () => boolean = () => isTouchDevice();
  private inited = false;
  private rotated = false;
  private listeners: (() => void)[] = [];

  init(): void {
    if (this.inited || typeof window === "undefined") return;
    this.inited = true;
    const update = (): void => this.apply();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    this.apply();
  }

  setPref(p: RotatePref): void {
    this.pref = p;
    this.apply();
  }

  setTouchProvider(fn: () => boolean): void {
    this.touchProvider = fn;
    this.apply();
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  isRotated(): boolean {
    return this.rotated;
  }

  private apply(): void {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const portrait = window.innerHeight > window.innerWidth;
    const want =
      this.pref === "on" ? true : this.pref === "off" ? false : portrait && this.touchProvider();
    if (want === this.rotated) return;
    this.rotated = want;
    document.body.classList.toggle("rotated", want);
    for (const l of this.listeners) l();
  }
}

export const orientationAssist = new OrientationAssist();

export interface KeyState {
  [key: string]: boolean;
}

/** Map a held-key snapshot to a movement direction. */
export function mapMove(keys: KeyState): -1 | 0 | 1 {
  const left = keys["arrowleft"] || keys["a"];
  const right = keys["arrowright"] || keys["d"];
  if (left && !right) return -1;
  if (right && !left) return 1;
  return 0;
}

export function sampleInput(keys: KeyState): Input {
  return {
    move: mapMove(keys),
    fire: !!keys[" "],
    bomb: false, // bomb/dash/cycle are edge-triggered
    dash: false,
    cycleWeapon: false,
  };
}

// ------------------------------------------------------------ pointer math
/**
 * Client coords -> logical game coords. Handles the portrait-rotation CSS
 * (stage rotated 90deg) and the canvas letterbox (object-fit: contain).
 */
export function mapPointerToLogical(
  rect: { left: number; top: number; width: number; height: number; right: number; bottom: number },
  clientX: number,
  clientY: number,
  rotated: boolean
): { x: number; y: number } {
  // in the rotated frame the canvas bbox axes are swapped
  const cw = rotated ? rect.height : rect.width;
  const ch = rotated ? rect.width : rect.height;
  let lx: number;
  let ly: number;
  if (rotated) {
    lx = rect.bottom - clientY; // canvas width axis points up the screen
    ly = clientX - rect.left;
  } else {
    lx = clientX - rect.left;
    ly = clientY - rect.top;
  }
  const scale = Math.min(cw / SIM.W, ch / SIM.H);
  const ox = (cw - SIM.W * scale) / 2;
  const oy = (ch - SIM.H * scale) / 2;
  return { x: (lx - ox) / scale, y: (ly - oy) / scale };
}

// ------------------------------------------------------------- touch layout
export type TouchButtonId = "fire" | "wpn" | "dash" | "bomb" | "tilt" | "menu";

export interface TouchButton {
  id: TouchButtonId;
  x: number;
  y: number;
  r: number;
  label: string;
}

export const TOUCH_BUTTONS: TouchButton[] = [
  { id: "fire", x: SIM.W - 84, y: SIM.H - 118, r: 58, label: "FIRE" },
  { id: "wpn", x: SIM.W - 208, y: SIM.H - 96, r: 30, label: "Q" },
  { id: "dash", x: SIM.W - 84, y: SIM.H - 246, r: 30, label: "DSH" },
  { id: "bomb", x: SIM.W - 208, y: SIM.H - 224, r: 30, label: "BMB" },
  { id: "tilt", x: SIM.W - 46, y: 74, r: 26, label: "TILT" },
  { id: "menu", x: 46, y: 74, r: 26, label: "MENU" },
];

export function touchButtonAt(x: number, y: number): TouchButton | null {
  for (const b of TOUCH_BUTTONS) {
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy <= (b.r + 10) * (b.r + 10)) return b;
  }
  return null;
}

/** Left-half drag zone (below the HUD bar, away from the button cluster). */
export function inDragZone(x: number, y: number): boolean {
  return x < SIM.W * 0.55 && y > 44;
}

export interface TouchUiState {
  enabled: boolean;
  tiltOn: boolean;
  tiltAvailable: boolean;
  dragging: boolean;
  anchorX: number;
  anchorY: number;
  posX: number;
  posY: number;
  pressed: Record<TouchButtonId, boolean>;
}

const TILT_DEADZONE = 6; // degrees
const TILT_FULL = 20;

export function tiltMove(gamma: number | null): -1 | 0 | 1 {
  if (gamma === null) return 0;
  if (gamma > TILT_DEADZONE) return gamma > TILT_FULL ? 1 : 1;
  if (gamma < -TILT_DEADZONE) return -1;
  return 0;
}

export function dragMove(dx: number): -1 | 0 | 1 {
  if (dx > 10) return 1;
  if (dx < -10) return -1;
  return 0;
}

// ---------------------------------------------------------------- the hub
export class InputHub {
  keys: KeyState = {};
  queued: Input = { ...EMPTY_INPUT };
  touch: TouchUiState = {
    enabled: false,
    tiltOn: false,
    tiltAvailable: false,
    dragging: false,
    anchorX: 0,
    anchorY: 0,
    posX: 0,
    posY: 0,
    pressed: { fire: false, wpn: false, dash: false, bomb: false, tilt: false, menu: false },
  };
  private gamma: number | null = null;
  private tiltListener: ((e: DeviceOrientationEvent) => void) | null = null;
  private pointers = new Map<number, { role: "drag" | TouchButtonId }>();
  private el: HTMLElement | Window;
  private canvas: HTMLCanvasElement | null = null;
  private actions: UiActions;
  private isRotated: () => boolean = () => false;
  private mode: () => string = () => "play";
  private onTap: (x: number, y: number) => void = () => {};
  private onKeyDown: (e: Event) => void;
  private onKeyUp: (e: Event) => void;
  private onPointerDown: (e: Event) => void;
  private onPointerMove: (e: Event) => void;
  private onPointerUp: (e: Event) => void;

  constructor(
    el: HTMLElement | Window,
    actions: UiActions,
    opts: {
      canvas?: HTMLCanvasElement;
      isRotated?: () => boolean;
      mode?: () => string;
      onTap?: (x: number, y: number) => void;
    } = {}
  ) {
    this.el = el;
    this.actions = actions;
    this.canvas = opts.canvas || null;
    this.isRotated = opts.isRotated || (() => false);
    this.mode = opts.mode || (() => "play");
    this.onTap = opts.onTap || (() => {});
    this.touch.enabled =
      (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches) ||
      (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);
    this.touch.tiltAvailable = typeof DeviceOrientationEvent !== "undefined";

    this.onKeyDown = (e: Event) => this.keyDown(e as KeyboardEvent);
    this.onKeyUp = (e: Event) => this.keyUp(e as KeyboardEvent);
    this.onPointerDown = (e: Event) => this.pointerDown(e as PointerEvent);
    this.onPointerMove = (e: Event) => this.pointerMove(e as PointerEvent);
    this.onPointerUp = (e: Event) => this.pointerUp(e as PointerEvent);
    el.addEventListener("keydown", this.onKeyDown);
    el.addEventListener("keyup", this.onKeyUp);
    if (this.canvas) {
      this.canvas.addEventListener("pointerdown", this.onPointerDown);
      this.canvas.addEventListener("pointermove", this.onPointerMove);
      this.canvas.addEventListener("pointerup", this.onPointerUp);
      this.canvas.addEventListener("pointercancel", this.onPointerUp);
    }
  }

  dispose(): void {
    this.el.removeEventListener("keydown", this.onKeyDown);
    this.el.removeEventListener("keyup", this.onKeyUp);
    if (this.canvas) {
      this.canvas.removeEventListener("pointerdown", this.onPointerDown);
      this.canvas.removeEventListener("pointermove", this.onPointerMove);
      this.canvas.removeEventListener("pointerup", this.onPointerUp);
      this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    }
    this.detachTilt();
  }

  /** The options menu (or the device) decides whether touch UI is live. */
  setTouchEnabled(on: boolean): void {
    this.touch.enabled = on;
  }

  // ------------------------------------------------------------- keyboard
  private keyDown(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    if ([" ", "arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)) e.preventDefault();
    // while the options menu is open every key belongs to it
    if (this.mode() === "options") {
      if (!e.repeat) this.actions.menuKey?.(k);
      return;
    }
    if (k === "escape") {
      this.actions.toggleOptions?.();
      return;
    }
    if (e.repeat) {
      this.keys[k] = true;
      return;
    }
    this.keys[k] = true;
    switch (k) {
      case "q":
        this.queued.cycleWeapon = true;
        break;
      case "shift":
        this.queued.dash = true;
        break;
      case "x":
      case "b":
        this.queued.bomb = true;
        break;
      case " ":
      case "enter":
        this.actions.advanceVn();
        break;
      case "p":
        this.actions.pause();
        break;
      case "t":
      case "l":
        this.actions.toggleRt();
        break;
      case "m":
        this.actions.mute();
        break;
      case "r":
        this.actions.restart();
        break;
      case "1":
      case "2":
      case "3":
        this.actions.pickItem(Number(k) - 1);
        break;
    }
  }

  private keyUp(e: KeyboardEvent): void {
    this.keys[e.key.toLowerCase()] = false;
  }

  // -------------------------------------------------------------- pointer
  private logical(e: PointerEvent): { x: number; y: number } {
    if (!this.canvas) return { x: 0, y: 0 };
    return mapPointerToLogical(this.canvas.getBoundingClientRect(), e.clientX, e.clientY, this.isRotated());
  }

  private pointerDown(e: PointerEvent): void {
    const p = this.logical(e);
    // overlays (menu / VN / item pick / chess) eat taps
    if (this.mode() !== "play" && this.mode() !== "paused") {
      this.onTap(p.x, p.y);
      return;
    }
    if (!this.touch.enabled) return;
    const btn = touchButtonAt(p.x, p.y);
    if (btn) {
      this.pointers.set(e.pointerId, { role: btn.id });
      this.touch.pressed[btn.id] = true;
      if (btn.id === "wpn") this.queued.cycleWeapon = true;
      if (btn.id === "dash") this.queued.dash = true;
      if (btn.id === "bomb") this.queued.bomb = true;
      if (btn.id === "tilt") this.actions.toggleTilt?.();
      if (btn.id === "menu") this.actions.toggleOptions?.();
      try {
        (e.target as Element).setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events */
      }
      return;
    }
    if (this.mode() === "play" && inDragZone(p.x, p.y)) {
      this.pointers.set(e.pointerId, { role: "drag" });
      this.touch.dragging = true;
      this.touch.anchorX = p.x;
      this.touch.anchorY = p.y;
      this.touch.posX = p.x;
      this.touch.posY = p.y;
      try {
        (e.target as Element).setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events */
      }
    }
  }

  private pointerMove(e: PointerEvent): void {
    const role = this.pointers.get(e.pointerId);
    if (!role || role.role !== "drag") return;
    const p = this.logical(e);
    this.touch.posX = p.x;
    this.touch.posY = p.y;
  }

  private pointerUp(e: PointerEvent): void {
    const role = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!role) return;
    if (role.role === "drag") this.touch.dragging = false;
    else this.touch.pressed[role.role] = false;
  }

  // ----------------------------------------------------------------- tilt
  toggleTilt(): void {
    if (!this.touch.tiltAvailable) return;
    if (this.touch.tiltOn) {
      this.touch.tiltOn = false;
      this.detachTilt();
      return;
    }
    const attach = (): void => {
      this.touch.tiltOn = true;
      if (!this.tiltListener) {
        this.tiltListener = (ev: DeviceOrientationEvent) => {
          this.gamma = typeof ev.gamma === "number" ? ev.gamma : null;
        };
        window.addEventListener("deviceorientation", this.tiltListener);
      }
    };
    // Attach optimistically: on platforms without a permission gate the
    // events simply start flowing. iOS-style requestPermission is honoured
    // too — only an explicit "denied" (or a rejection) turns us back off.
    attach();
    const DOE = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    if (typeof DOE.requestPermission === "function") {
      const giveUp = (): void => {
        if (this.touch.tiltOn) {
          this.touch.tiltOn = false;
          this.detachTilt();
        }
      };
      DOE.requestPermission()
        .then((res: string) => {
          if (res === "denied") giveUp();
        })
        .catch(giveUp);
    }
  }

  private detachTilt(): void {
    if (this.tiltListener) {
      window.removeEventListener("deviceorientation", this.tiltListener);
      this.tiltListener = null;
    }
    this.gamma = null;
  }

  // ---------------------------------------------------------------- frame
  /** Combine keyboard, touch drag and tilt; clear the one-shot queue. */
  frame(): Input {
    const held = sampleInput(this.keys);
    let move = held.move;
    if (move === 0 && this.touch.tiltOn) move = tiltMove(this.gamma);
    if (move === 0 && this.touch.dragging) move = dragMove(this.touch.posX - this.touch.anchorX);
    const out: Input = {
      move,
      fire: held.fire || this.touch.pressed.fire,
      bomb: this.queued.bomb,
      dash: this.queued.dash,
      cycleWeapon: this.queued.cycleWeapon,
    };
    this.queued = { ...EMPTY_INPUT };
    return out;
  }
}