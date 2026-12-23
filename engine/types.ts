// Core types for the deterministic combat simulation.
// The engine owns NOTHING browser-related: no canvas, no DOM, no audio.

export type WeaponId = "vulcan" | "missile" | "laser";

export type BlockType =
  | "flesh"
  | "armor"
  | "core"
  | "spawner"
  | "splitter"
  | "diver"
  | "regen"
  | "shard";

export type BossType = "wyvern" | "behemoth" | "tyrant";

export interface Block {
  id: number;
  type: BlockType;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  hp: number;
  maxhp: number;
  flash: number;
  dropT: number; // countdown: diver detach / regen pulse / spawner shot
  detached: boolean;
  isPart: boolean;
  bossId: number;
  offX: number;
  offY: number;
}

export interface Bullet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  pierce: number;
  homing: boolean;
  splash: number; // explosion radius, 0 = none
  life: number;
  from: "ship" | "enemy";
}

export interface Jet {
  id: number;
  x: number;
  y: number;
  baseY: number;
  vx: number;
  vy: number;
  hp: number;
  maxhp: number;
  dir: 1 | -1;
  mode: "patrol" | "dive" | "climb";
  t: number;
  fireT: number;
  diveT: number;
  shotT: number;
  flash: number;
}

export interface Pickup {
  x: number;
  y: number;
  vy: number;
  kind: "heart" | "coin" | "orb";
  t: number;
}

export interface Beam {
  x: number;
  ttl: number;
}

export type ItemId =
  | "poly"
  | "onion"
  | "spider"
  | "spectral"
  | "martyr"
  | "tooth"
  | "clock"
  | "wafer"
  | "aegis"
  | "glass";

export type WaveEventId = "none" | "iron" | "frenzy" | "blackout" | "gale";

export type ChessPieceType = "drone" | "lancer" | "queen";

export interface ChessPiece {
  x: number;
  y: number;
  d: number;
  type: ChessPieceType;
}

export interface ChessRock {
  x: number;
  y: number;
  d: number;
}

export interface ChessState {
  kx: number;
  ky: number;
  kd: number;
  turn: number;
  maxTurn: number;
  enemies: ChessPiece[];
  rocks: ChessRock[];
  captured: number;
  result: "" | "win" | "draw";
  msg: string;
}

export interface ChessBuffs {
  rate: number;
  dmg: number;
  fort: number;
  bomb: number;
  chrono: number;
}

export interface Input {
  move: -1 | 0 | 1; // -1 left, 0 none, 1 right
  fire: boolean;
  bomb: boolean;
  dash: boolean;
  cycleWeapon: boolean;
}

export const EMPTY_INPUT: Input = {
  move: 0,
  fire: false,
  bomb: false,
  dash: false,
  cycleWeapon: false,
};

export type RunPhase = "idle" | "playing" | "itempick" | "chess" | "gameover";

export interface SimEvent {
  tick: number;
  type: string;
  data?: Record<string, number | string | boolean>;
}

export interface ShipState {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  iframe: number;
  fireT: number;
  bombs: number;
  dashT: number;
  dashCd: number;
  dashDir: number;
  lastDir: number;
}

export interface BossState {
  id: number;
  type: BossType;
  x: number;
  y: number;
  baseY: number;
  t: number;
  entered: boolean;
  atkT: number;
  partsLeft: number;
  partsTotal: number;
  name: string;
  hurtT: number;
  diveT: number;
  diving: boolean;
  divePhaseT: number;
  diveVx: number;
  diveVy: number;
  enraged: boolean;
}