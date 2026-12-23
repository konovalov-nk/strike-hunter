// Static tuning tables. Ported from the single-file game so the sim and
// the shipped artifact stay numerically identical.
import type { WeaponId, WaveEventId, ItemId } from "./types.ts";

export const SIM = {
  W: 960,
  H: 640,
  STEP: 1 / 60,
  SHIP_Y: 598, // H - 42: ship centre line
  SHIP_SPD: 460,
  IFRAME: 1.2,
  COOL: 0.3, // heat cooling per second
  OVERHEAT_RELEASE: 0.25, // must cool to this to fire again
  MISSILE_REGEN: 4, // seconds per missile
  MISSILE_MAX: 6,
  COMBO_WINDOW: 3.5,
  DASH_TIME: 0.16,
  DASH_SPEED: 950,
  DASH_CD: 1.2,
  DASH_IFRAME: 0.3,
  BOMB_DMG: 3,
  WAVE_CLEAR_DELAY: 1.0,
} as const;

export interface WeaponDef {
  id: WeaponId;
  name: string;
  heat: number; // heat added per shot
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  vulcan: { id: "vulcan", name: "TEAR VULCAN", heat: 0.05 },
  missile: { id: "missile", name: "SEEKER MISSILE", heat: 0.04 },
  laser: { id: "laser", name: "LANCE BEAM", heat: 0.3 },
};

export const WEAPON_ORDER: WeaponId[] = ["vulcan", "missile", "laser"];

// formation grid
export const GRID = {
  COLS: 12,
  CELLW: 64,
  CELLH: 30,
  GAPX: 8,
  GAPY: 8,
  TOP: 60,
} as const;
export const FIELD_W = GRID.COLS * (GRID.CELLW + GRID.GAPX) - GRID.GAPX;
export const FIELD_X = (SIM.W - FIELD_W) / 2;

export interface BlockDef {
  hpBase: number;
  score: number;
  w: number;
  h: number;
}

export const BLOCK_DEFS: Record<string, BlockDef> = {
  flesh: { hpBase: 1, score: 50, w: GRID.CELLW, h: GRID.CELLH },
  armor: { hpBase: 4, score: 120, w: GRID.CELLW, h: GRID.CELLH },
  core: { hpBase: 8, score: 300, w: GRID.CELLW, h: GRID.CELLH },
  spawner: { hpBase: 3, score: 150, w: GRID.CELLW, h: GRID.CELLH },
  splitter: { hpBase: 3, score: 80, w: GRID.CELLW, h: GRID.CELLH },
  diver: { hpBase: 3, score: 100, w: GRID.CELLW, h: GRID.CELLH },
  regen: { hpBase: 5, score: 120, w: GRID.CELLW, h: GRID.CELLH },
  shard: { hpBase: 1, score: 30, w: 36, h: GRID.CELLH - 8 },
};

export interface BossTypeDef {
  parts: { ox: number; oy: number; type: "core" | "armor" | "flesh" | "spawner" }[];
  speed: number;
  bw: number;
  bh: number;
}

export const BOSS_TYPES: Record<string, BossTypeDef> = {
  wyvern: {
    parts: [
      { ox: 0, oy: -70, type: "core" },
      { ox: -130, oy: -10, type: "armor" },
      { ox: 130, oy: -10, type: "armor" },
      { ox: -70, oy: 40, type: "flesh" },
      { ox: 70, oy: 40, type: "flesh" },
      { ox: 0, oy: 95, type: "spawner" },
    ],
    speed: 0.6,
    bw: 90,
    bh: 55,
  },
  behemoth: {
    parts: [
      { ox: 0, oy: -85, type: "core" },
      { ox: -150, oy: 10, type: "armor" },
      { ox: 150, oy: 10, type: "armor" },
      { ox: -80, oy: 55, type: "flesh" },
      { ox: 80, oy: 55, type: "flesh" },
      { ox: -40, oy: 100, type: "armor" },
      { ox: 40, oy: 100, type: "spawner" },
    ],
    speed: 0.35,
    bw: 150,
    bh: 60,
  },
  tyrant: {
    parts: [
      { ox: 0, oy: -60, type: "core" },
      { ox: -110, oy: 20, type: "armor" },
      { ox: 110, oy: 20, type: "armor" },
      { ox: 0, oy: 10, type: "flesh" },
      { ox: 0, oy: 75, type: "spawner" },
    ],
    speed: 1.05,
    bw: 70,
    bh: 70,
  },
};

export const BOSS_CYCLE: string[] = ["wyvern", "behemoth", "tyrant"];

export interface EventDef {
  id: WaveEventId;
  name: string;
  desc: string;
}

export const EVENTS: EventDef[] = [
  { id: "iron", name: "IRON SKIES", desc: "Armor-heavy formations" },
  { id: "frenzy", name: "FRENZY", desc: "Enemy fire rates doubled" },
  { id: "blackout", name: "BLACKOUT", desc: "Lights fail over the deck" },
  { id: "gale", name: "GALE", desc: "Crosswind drifts your tears" },
];

export interface ItemDef {
  id: ItemId;
  name: string;
  desc: string;
  max: number;
}

export const ITEMS: ItemDef[] = [
  { id: "poly", name: "Polyphemus' Eye", desc: "+2 DMG, slower fire rate", max: 3 },
  { id: "onion", name: "Sad Onion", desc: "+28px wider hull", max: 3 },
  { id: "spider", name: "Mutant Spider", desc: "Extra spread tears", max: 2 },
  { id: "spectral", name: "Spectral Tears", desc: "Tears pierce +2 parts", max: 2 },
  { id: "martyr", name: "Blood of the Martyr", desc: "+1 max heart, full heal", max: 2 },
  { id: "tooth", name: "Monstro's Tooth", desc: "Chance to launch homing rockets", max: 3 },
  { id: "clock", name: "Broken Clock", desc: "Enemy fire 40% slower", max: 2 },
  { id: "wafer", name: "The Wafer", desc: "30% chance to negate damage", max: 2 },
  { id: "aegis", name: "Aegis Core", desc: "Shield absorbs a hit, recharges per wave", max: 2 },
  { id: "glass", name: "Dragon's Blood", desc: "+3 DMG but -1 max heart", max: 1 },
];

export const CHESS = {
  SIZE: 4,
  KNIGHT_START: { x: 0, y: 3, d: 0 },
  MAX_TURN: 14,
  // knight L-moves within a plane
  KNIGHT_MOVES: [
    [1, 2],
    [2, 1],
    [-1, 2],
    [-2, 1],
    [1, -2],
    [2, -1],
    [-1, -2],
    [-2, -1],
  ] as readonly (readonly [number, number])[],
  // enemy pieces step along these [dx, dy, dd] directions
  ENEMY_DIRS: [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] as readonly (readonly [number, number, number])[],
  // steps per enemy-phase move
  ENEMY_STEPS: { drone: 1, lancer: 2, queen: 3 } as Record<string, number>,
  CAPTURE_BUFFS: ["rate", "dmg", "fort", "bomb", "chrono"] as const,
  WARDSTONE_RANGE: [2, 4] as const,
  WARDSTONE_MIN_DIST: 2,
} as const;

// capture buff names shown by the client
export const BUFF_NAMES: Record<string, string> = {
  rate: "Telemetry +15% fire rate",
  dmg: "Overcharge +1 DMG",
  fort: "Fortification +1 max HP",
  bomb: "Aegis +1 bomb",
  chrono: "Chrono-anchor: slower enemy fire",
};