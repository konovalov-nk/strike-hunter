// Deterministic combat simulation for STRIKE HUNTER.
//
// Rules (the-binding-of-tpot discipline):
//  - zero dependencies (no DOM, no Math.random, no timers)
//  - fixed step: call step(input) once per simulation tick (1/60 s)
//  - seeded Rng: a seed + an input script always replays identically
//  - narrative flow (VN interludes) lives in the client: the sim emits
//    events and waits at a gate; the client plays the scene, then calls
//    continueAfter*() / begin*() to proceed.
import { Rng, dist2, aabb, clamp } from "./rng.ts";
import {
  SIM,
  WEAPONS,
  WEAPON_ORDER,
  GRID,
  FIELD_X,
  BLOCK_DEFS,
  BOSS_TYPES,
  BOSS_CYCLE,
  EVENTS,
  ITEMS,
  CHESS,
} from "./defs.ts";
import type { EventDef, ItemDef } from "./defs.ts";
import type {
  Input,
  Block,
  BlockType,
  Bullet,
  Jet,
  Pickup,
  Beam,
  ItemId,
  ChessState,
  ChessPiece,
  ChessBuffs,
  RunPhase,
  SimEvent,
  ShipState,
  BossState,
} from "./types.ts";

const MON_PREFIX = ["Ember", "Frost", "Thunder", "Abyss", "Crystal", "Rust", "Storm", "Ash"];
const MON_SPECIES = [
  "Wyvern",
  "Rathian-type",
  "Diablos-type",
  "Leoshen-type",
  "Gammoth-type",
  "Kulve-type",
  "Savage Deviljho",
  "Ceadeus-type",
];

/** Flow gates: the sim pauses and waits for the client to proceed. */
export type Gate =
  | null
  | "waveClear" // client may play banter -> continueAfterWaveClear()
  | "questClear" // client plays quest-clear VN -> beginItemPick(true)
  | "trial" // client plays trial VN -> beginChess()
  | "chessEnd"; // client plays verdict VN -> continueAfterChess()

export class Run {
  rng: Rng;
  tick = 0;
  wave = 0;
  phase: RunPhase = "idle";
  gate: Gate = null;

  ship: ShipState;
  heat = 0;
  overheated = false;
  weaponIdx = 0;
  missileAmmo = SIM.MISSILE_MAX;
  missileRegenT = 0;

  combo = 0;
  comboT = 0;
  score = 0;
  gold = 0;
  hunts = 0;
  bestCombo = 0;

  blocks: Block[] = [];
  bullets: Bullet[] = [];
  ebullets: Bullet[] = [];
  jets: Jet[] = [];
  jetsToSpawn = 0;
  jetSpawnT = 0;
  pickups: Pickup[] = [];
  beams: Beam[] = [];

  boss: BossState | null = null;
  bossIdCounter = 0;
  questName = "";

  waveEvent: EventDef | null = null;
  wind = 0;
  shields = 0;
  waveClearT = 0;

  inv: Partial<Record<ItemId, number>> = {};
  chessBuffs: ChessBuffs = { rate: 0, dmg: 0, fort: 0, bomb: 0, chrono: 0 };
  chess: ChessState = {
    kx: 0,
    ky: 3,
    kd: 0,
    turn: 1,
    maxTurn: CHESS.MAX_TURN,
    enemies: [],
    rocks: [],
    captured: 0,
    result: "",
    msg: "",
  };
  itemChoices: ItemDef[] | null = null;
  pendingAfterBoss = false;

  timers: { t: number; kind: string }[] = [];
  events: SimEvent[] = [];
  private nextId = 1;

  constructor(seed: number) {
    this.rng = new Rng(seed);
    this.ship = {
      x: SIM.W / 2,
      y: SIM.H - 42,
      w: 110,
      h: 16,
      hp: 3,
      iframe: 0,
      fireT: 0,
      bombs: 2,
      dashT: 0,
      dashCd: 0,
      dashDir: 0,
      lastDir: 1,
    };
  }

  // ---------------------------------------------------------------- events
  emit(type: string, data?: Record<string, number | string | boolean>): void {
    this.events.push({ tick: this.tick, type, data });
  }
  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
  private newId(): number {
    return this.nextId++;
  }

  // ---------------------------------------------------------- derived stats
  itemLevel(id: ItemId): number {
    return this.inv[id] || 0;
  }
  maxHP(): number {
    return Math.max(1, 3 + this.itemLevel("martyr") + this.chessBuffs.fort - this.itemLevel("glass"));
  }
  hullWidth(): number {
    return 110 + this.itemLevel("onion") * 28;
  }
  bulletDamage(): number {
    return 1 + this.itemLevel("poly") * 2 + this.itemLevel("glass") * 3 + this.chessBuffs.dmg;
  }
  fireCooldown(): number {
    return 0.17 * (1 + 0.25 * this.itemLevel("poly")) * Math.pow(0.85, this.chessBuffs.rate);
  }
  pierceExtra(): number {
    return this.itemLevel("spectral") * 2;
  }
  enemyBulletSpeedMul(): number {
    return Math.pow(0.6, this.itemLevel("clock")) * Math.pow(0.85, this.chessBuffs.chrono);
  }
  scoreMult(): number {
    return Math.min(3, 1 + this.combo * 0.1);
  }
  bumpCombo(): void {
    this.combo++;
    this.comboT = SIM.COMBO_WINDOW;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    this.emit("combo", { combo: this.combo, mult: this.scoreMult() });
  }

  // ------------------------------------------------------------------ flow
  /** Start a fresh run: full reset, wave 1. */
  start(): void {
    this.wave = 0;
    this.phase = "playing";
    this.gate = null;
    this.heat = 0;
    this.overheated = false;
    this.weaponIdx = 0;
    this.missileAmmo = SIM.MISSILE_MAX;
    this.missileRegenT = 0;
    this.combo = 0;
    this.comboT = 0;
    this.score = 0;
    this.gold = 0;
    this.blocks = [];
    this.bullets = [];
    this.ebullets = [];
    this.jets = [];
    this.pickups = [];
    this.beams = [];
    this.boss = null;
    this.waveClearT = 0;
    this.inv = {};
    this.chessBuffs = { rate: 0, dmg: 0, fort: 0, bomb: 0, chrono: 0 };
    this.itemChoices = null;
    this.pendingAfterBoss = false;
    this.timers = [];
    this.events = [];
    this.ship = {
      x: SIM.W / 2,
      y: SIM.H - 42,
      w: this.hullWidth(),
      h: 16,
      hp: this.maxHP(),
      iframe: 0,
      fireT: 0,
      bombs: 2,
      dashT: 0,
      dashCd: 0,
      dashDir: 0,
      lastDir: 1,
    };
    this.nextWave();
  }

  newQuestName(): void {
    this.questName = this.rng.pick(MON_PREFIX) + " " + this.rng.pick(MON_SPECIES);
  }

  nextWave(): void {
    this.wave++;
    this.bullets = [];
    this.ebullets = [];
    this.blocks = [];
    this.pickups = [];
    this.boss = null;
    this.jets = [];
    this.jetsToSpawn = 0;
    this.jetSpawnT = 2.5;
    this.beams = [];
    this.ship.w = this.hullWidth();
    this.ship.hp = Math.min(this.ship.hp, this.maxHP());
    // wave events (never on hunt waves)
    this.waveEvent = null;
    this.wind = 0;
    if (this.wave >= 3 && this.wave % 4 !== 0 && this.rng.chance(0.5)) {
      this.waveEvent = this.rng.pick(EVENTS);
    }
    if (this.waveEvent && this.waveEvent.id === "gale") this.wind = this.rng.range(-70, 70);
    this.shields = this.itemLevel("aegis");
    this.waveClearT = 0;
    if (this.wave % 4 === 0) {
      this.spawnBoss();
      this.emit("huntBegin", { wave: this.wave, name: this.questName, type: this.boss!.type });
    } else {
      this.spawnFormation();
      if (this.wave >= 2) this.jetsToSpawn = Math.min(1 + Math.floor(this.wave / 5), 3);
      this.emit("waveStart", {
        wave: this.wave,
        event: this.waveEvent ? this.waveEvent.id : "none",
        eventName: this.waveEvent ? this.waveEvent.name : "",
      });
    }
  }

  continueAfterWaveClear(): void {
    if (this.gate !== "waveClear") return;
    this.gate = null;
    this.nextWave();
  }

  // ----------------------------------------------------------- formations
  makeBlock(cx: number, cy: number, type: BlockType, hpBonus: number): Block {
    const def = BLOCK_DEFS[type];
    const hp = def.hpBase + Math.floor(this.wave / 4) + (hpBonus || 0);
    return {
      id: this.newId(),
      type,
      x: FIELD_X + cx * (GRID.CELLW + GRID.GAPX),
      y: GRID.TOP + cy * (GRID.CELLH + GRID.GAPY),
      w: def.w,
      h: def.h,
      vx: 0,
      vy: 0,
      hp,
      maxhp: hp,
      flash: 0,
      dropT: this.rng.range(1.2, 2.6),
      detached: false,
      isPart: false,
      bossId: -1,
      offX: 0,
      offY: 0,
    };
  }

  spawnFormation(): void {
    const rows = this.rng.int(3, 4 + Math.min(2, Math.floor(this.wave / 6)));
    const armorBias = this.waveEvent && this.waveEvent.id === "iron" ? 0.25 : 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < GRID.COLS; c++) {
        if (this.wave > 2 && this.rng.chance(0.14)) continue; // gaps
        let type: BlockType = "flesh";
        const roll = this.rng.next();
        if (this.wave >= 3) {
          if (roll < 0.05) type = "splitter";
          else if (roll < 0.09) type = "diver";
          else if (roll < 0.13 && this.wave >= 4) type = "regen";
          else if (roll < 0.2) type = "spawner";
          else if (r === 0 && roll < 0.42 + this.wave * 0.02 + armorBias) type = "armor";
          else if (roll < 0.32 + armorBias) type = "armor";
        } else {
          if (r === 0 && roll < 0.35 + this.wave * 0.02) type = "armor";
          else if (roll < 0.1) type = "spawner";
          else if (roll < 0.16 && this.wave >= 3) type = "armor";
        }
        const nb = this.makeBlock(c, r, type, 0);
        if (type === "diver") nb.dropT = this.rng.range(2.5, 5);
        this.blocks.push(nb);
      }
    }
    // cores: 1-2 guaranteed from wave 3
    if (this.wave >= 3) {
      const n = this.rng.int(1, 2);
      for (let i = 0; i < n; i++) {
        const c = this.rng.int(1, GRID.COLS - 2);
        const r = this.rng.int(0, Math.max(0, rows - 1));
        const old = this.blocks.find(
          (b) => !b.isPart && Math.abs(b.x - (FIELD_X + c * (GRID.CELLW + GRID.GAPX))) < 2 && b.y === GRID.TOP + r * (GRID.CELLH + GRID.GAPY)
        );
        if (old) this.blocks.splice(this.blocks.indexOf(old), 1);
        this.blocks.push(this.makeBlock(c, r, "core", Math.floor(this.wave / 3)));
      }
    }
    if (this.rng.chance(0.6)) {
      // stray spawner row
      this.blocks.push(this.makeBlock(this.rng.int(0, GRID.COLS - 1), rows, "spawner", 0));
    }
  }

  // ------------------------------------------------------------------ boss
  spawnBoss(): void {
    this.newQuestName();
    this.bossIdCounter++;
    const type = BOSS_CYCLE[(Math.max(1, Math.floor(this.wave / 4)) - 1) % 3] as BossState["type"];
    const T = BOSS_TYPES[type];
    this.boss = {
      id: this.bossIdCounter,
      type,
      x: SIM.W / 2,
      y: -220,
      baseY: 150,
      t: 0,
      entered: false,
      atkT: 2.5,
      partsLeft: 0,
      partsTotal: 0,
      name: this.questName,
      hurtT: 0,
      diveT: this.rng.range(4, 7),
      diving: false,
      divePhaseT: 0,
      diveVx: 0,
      diveVy: 0,
      enraged: false,
    };
    for (const L of T.parts) {
      const b = this.makeBlock(0, 0, L.type, Math.floor(this.wave / 2) + 2);
      b.isPart = true;
      b.bossId = this.boss.id;
      b.offX = L.ox;
      b.offY = L.oy;
      b.x = this.boss.x + L.ox - b.w / 2;
      b.y = this.boss.y + L.oy - b.h / 2;
      this.blocks.push(b);
      this.boss.partsLeft++;
      this.boss.partsTotal++;
    }
  }

  killBoss(): void {
    if (!this.boss) return;
    this.score += 1000 + this.wave * 100;
    this.gold += 150;
    this.hunts++;
    this.emit("questComplete", { wave: this.wave, name: this.boss.name, score: this.score });
    this.boss = null;
    // reward beat: 0.9 s beat, then the client runs the quest-clear VN
    this.timers.push({ t: 0.9, kind: "questClear" });
  }

  // --------------------------------------------------------------- item pick
  beginItemPick(afterBoss: boolean): void {
    // beginItemPick(true) consumes the quest-clear gate. Clear it even when
    // the phase already moved on (the VN onDone can fire into a settled
    // pick), otherwise the stuck gate re-enters handleGate and restarts the
    // quest-clear VN forever over the open item pick.
    if (this.gate === "questClear") this.gate = null;
    if (this.phase !== "playing") return;
    this.pendingAfterBoss = !!afterBoss;
    const pool = ITEMS.filter((it) => this.itemLevel(it.id) < it.max);
    if (pool.length === 0) {
      this.gold += 60;
      this.emit("itemsMaxed", { gold: this.gold });
      this.afterPickDone(afterBoss);
      return;
    }
    const choices: ItemDef[] = [];
    const copy = pool.slice();
    while (choices.length < 3 && copy.length > 0) {
      const i = this.rng.int(0, copy.length - 1);
      choices.push(copy.splice(i, 1)[0]);
    }
    this.itemChoices = choices;
    this.phase = "itempick";
    this.emit("itemOffer", {
      afterBoss: afterBoss,
      choices: choices.map((c) => c.id).join(","),
    });
  }

  chooseItem(i: number): void {
    if (this.phase !== "itempick" || !this.itemChoices || !this.itemChoices[i]) return;
    const it = this.itemChoices[i];
    this.inv[it.id] = this.itemLevel(it.id) + 1;
    if (it.id === "martyr") this.ship.hp = this.maxHP();
    this.ship.w = this.hullWidth();
    this.ship.hp = Math.min(this.ship.hp, this.maxHP()); // Dragon's Blood shrinks the container
    this.emit("itemPicked", { id: it.id, level: this.itemLevel(it.id) });
    const wasAfterBoss = this.pendingAfterBoss;
    this.pendingAfterBoss = false;
    this.itemChoices = null;
    this.afterPickDone(wasAfterBoss);
  }

  private afterPickDone(afterBoss: boolean): void {
    if (afterBoss) {
      this.emit("trialOpen", { wave: this.wave });
      this.gate = "trial";
    } else if (this.phase === "itempick") {
      this.phase = "playing";
    }
  }

  // ------------------------------------------------------------------ chess
  beginChess(): void {
    if (this.gate !== "trial") return;
    this.gate = null;
    const c = this.chess;
    c.kx = CHESS.KNIGHT_START.x;
    c.ky = CHESS.KNIGHT_START.y;
    c.kd = CHESS.KNIGHT_START.d;
    c.turn = 1;
    c.maxTurn = CHESS.MAX_TURN;
    c.captured = 0;
    c.result = "";
    c.msg = "4D LATTICE: capture the enemy pieces.";
    c.enemies = [];
    const n = clamp(2 + Math.floor(this.wave / 5), 2, 5);
    const used = new Set<string>(["0,3,0"]);
    let guard = 0;
    while (c.enemies.length < n && guard++ < 400) {
      const x = this.rng.int(0, 3);
      const y = this.rng.int(0, 3);
      const d = this.rng.int(0, 3);
      const key = x + "," + y + "," + d;
      if (used.has(key)) continue;
      if (Math.abs(x - 0) + Math.abs(y - 3) + Math.abs(d - 0) < 3) continue;
      used.add(key);
      const roll = this.rng.next();
      const type: ChessPiece["type"] = roll < 0.5 ? "drone" : roll < 0.85 ? "lancer" : "queen";
      c.enemies.push({ x, y, d, type });
    }
    // wardstones: terrain that blocks knight AND enemy movement
    c.rocks = [];
    const nRocks = this.rng.int(CHESS.WARDSTONE_RANGE[0], CHESS.WARDSTONE_RANGE[1]);
    let rg = 0;
    while (c.rocks.length < nRocks && rg++ < 300) {
      const x = this.rng.int(0, 3);
      const y = this.rng.int(0, 3);
      const d = this.rng.int(0, 3);
      if (x === c.kx && y === c.ky && d === c.kd) continue;
      if (Math.abs(x - c.kx) + Math.abs(y - c.ky) + Math.abs(d - c.kd) < CHESS.WARDSTONE_MIN_DIST) continue;
      if (this.enemyAt(x, y, d)) continue;
      if (c.rocks.some((r) => r.x === x && r.y === y && r.d === d)) continue;
      c.rocks.push({ x, y, d });
    }
    this.phase = "chess";
    this.emit("chessSetup", { enemies: c.enemies.length, rocks: c.rocks.length });
  }

  continueAfterChess(): void {
    if (this.gate !== "chessEnd") return;
    this.gate = null;
    this.phase = "playing";
    this.nextWave();
  }

  enemyAt(x: number, y: number, d: number): ChessPiece | undefined {
    return this.chess.enemies.find((e) => e.x === x && e.y === y && e.d === d);
  }
  rockAt(x: number, y: number, d: number): boolean {
    return this.chess.rocks.some((r) => r.x === x && r.y === y && r.d === d);
  }

  chessValidMoves(): { x: number; y: number; d: number }[] {
    const c = this.chess;
    const mv: { x: number; y: number; d: number }[] = [];
    for (const [dx, dy] of CHESS.KNIGHT_MOVES) {
      const nx = c.kx + dx;
      const ny = c.ky + dy;
      if (nx >= 0 && nx < 4 && ny >= 0 && ny < 4 && !this.rockAt(nx, ny, c.kd)) mv.push({ x: nx, y: ny, d: c.kd });
    }
    if (c.kd > 0 && !this.rockAt(c.kx, c.ky, c.kd - 1)) mv.push({ x: c.kx, y: c.ky, d: c.kd - 1 });
    if (c.kd < 3 && !this.rockAt(c.kx, c.ky, c.kd + 1)) mv.push({ x: c.kx, y: c.ky, d: c.kd + 1 });
    return mv;
  }

  chessMoveTo(x: number, y: number, d: number): void {
    if (this.phase !== "chess" || this.chess.result) return;
    const valid = this.chessValidMoves().some((m) => m.x === x && m.y === y && m.d === d);
    if (!valid) {
      this.emit("chessInvalid", { x, y, d });
      return;
    }
    const c = this.chess;
    const target = this.enemyAt(x, y, d);
    c.kx = x;
    c.ky = y;
    c.kd = d;
    if (target) {
      c.enemies.splice(c.enemies.indexOf(target), 1);
      this.score += 200;
      this.gold += 10;
      c.captured++;
      const buff = this.rng.pick(CHESS.CAPTURE_BUFFS);
      this.chessBuffs[buff]++;
      this.emit("chessCapture", { buff, captured: c.captured, enemiesLeft: c.enemies.length });
    }
    c.turn++;
    // enemy phase: nearest-first, greedy step toward the knight
    const mdist = (p: { x: number; y: number; d: number }) =>
      Math.abs(p.x - c.kx) + Math.abs(p.y - c.ky) + Math.abs(p.d - c.kd);
    c.enemies.sort((a, b) => mdist(a) - mdist(b));
    let breached = false;
    for (const e of c.enemies) {
      const steps = CHESS.ENEMY_STEPS[e.type];
      for (let s = 0; s < steps; s++) {
        let bestCell: { x: number; y: number; d: number } | null = null;
        let bd = mdist(e);
        for (const [dx, dy, dd] of CHESS.ENEMY_DIRS) {
          const nx = e.x + dx;
          const ny = e.y + dy;
          const nd = e.d + dd;
          if (nx < 0 || nx > 3 || ny < 0 || ny > 3 || nd < 0 || nd > 3) continue;
          if (this.enemyAt(nx, ny, nd)) continue;
          if (this.rockAt(nx, ny, nd)) continue;
          if (nx === c.kx && ny === c.ky && nd === c.kd) {
            bestCell = { x: nx, y: ny, d: nd };
            bd = -1;
            break;
          }
          const cd = Math.abs(nx - c.kx) + Math.abs(ny - c.ky) + Math.abs(nd - c.kd);
          if (cd < bd) {
            bd = cd;
            bestCell = { x: nx, y: ny, d: nd };
          }
        }
        if (bestCell) {
          e.x = bestCell.x;
          e.y = bestCell.y;
          e.d = bestCell.d;
        }
        if (e.x === c.kx && e.y === c.ky && e.d === c.kd) break;
      }
      if (e.x === c.kx && e.y === c.ky && e.d === c.kd) {
        c.enemies.splice(c.enemies.indexOf(e), 1);
        breached = true;
        this.emit("chessBreach", {});
        this.hurtShip(1, "LATTICE BREACH");
        c.msg = "A piece broke through the lattice! (-1 HP)";
        if ((this.phase as RunPhase) === "gameover") return;
      }
    }
    if (breached) this.chessBuffs; // buffs untouched by breaches (parity with shipped game)
    if (c.enemies.length === 0) {
      this.score += 500;
      this.ship.bombs++;
      c.result = "win";
      c.msg = "LATTICE CLEARED — the hunt continues. +500 score, +1 bomb";
      this.emit("chessEnd", { result: "win", turn: c.turn });
      this.gate = "chessEnd";
      return;
    }
    if (c.turn > c.maxTurn) {
      this.gold += 25;
      c.result = "draw";
      c.msg = "Stalemate — enemy pieces retreat. +25g";
      this.emit("chessEnd", { result: "draw", turn: c.turn });
      this.gate = "chessEnd";
      return;
    }
    c.msg = "Turn " + c.turn + " — choose your knight move.";
  }

  // -------------------------------------------------------- combat helpers
  aimAngle(x: number, y: number): number {
    return Math.atan2(this.ship.y - y, this.ship.x - x);
  }

  fireEnemyBullet(x: number, y: number, angle: number, speed: number): void {
    const s = speed * this.enemyBulletSpeedMul();
    this.ebullets.push({
      id: this.newId(),
      x,
      y,
      vx: Math.cos(angle) * s,
      vy: Math.sin(angle) * s,
      r: 6,
      dmg: 1,
      pierce: 0,
      homing: false,
      splash: 0,
      life: 8,
      from: "enemy",
    });
  }

  addHeat(x: number): void {
    this.heat = Math.min(1.2, this.heat + x);
    if (this.heat >= 1 && !this.overheated) {
      this.overheated = true;
      this.emit("overheat", { weapon: WEAPON_ORDER[this.weaponIdx] });
    }
  }

  cycleWeapon(): void {
    this.weaponIdx = (this.weaponIdx + 1) % WEAPON_ORDER.length;
    this.emit("weaponCycle", { weapon: WEAPON_ORDER[this.weaponIdx] });
  }

  startDash(input: Input): void {
    if (this.ship.dashCd > 0) return;
    let dir = this.ship.lastDir;
    if (input.move > 0) dir = 1;
    if (input.move < 0) dir = -1;
    this.ship.dashDir = dir;
    this.ship.dashT = SIM.DASH_TIME;
    this.ship.dashCd = SIM.DASH_CD;
    this.ship.iframe = Math.max(this.ship.iframe, SIM.DASH_IFRAME);
    this.emit("dash", { dir });
  }

  fireShip(): void {
    const w = WEAPON_ORDER[this.weaponIdx];
    if (w === "laser") return this.fireLaser();
    if (w === "missile") return this.fireMissile();
    const dmg = this.bulletDamage();
    const n = 1 + this.itemLevel("spider"); // 1..3 streams
    const totalSpread = (n - 1) * 0.21;
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : -totalSpread / 2 + (totalSpread * i) / (n - 1);
      this.bullets.push({
        id: this.newId(),
        x: this.ship.x,
        y: this.ship.y - 12,
        vx: Math.sin(off) * 620,
        vy: -Math.cos(off) * 620,
        r: 4 + this.itemLevel("poly"),
        dmg,
        pierce: this.pierceExtra(),
        homing: false,
        splash: 0,
        life: 2.2,
        from: "ship",
      });
    }
    this.addHeat(WEAPONS.vulcan.heat);
    // Monstro's tooth rockets
    const tooth = this.itemLevel("tooth");
    if (tooth > 0 && this.rng.chance(0.14 * tooth)) {
      for (const side of [-1, 1]) {
        this.bullets.push({
          id: this.newId(),
          x: this.ship.x + (side * this.ship.w) / 2,
          y: this.ship.y - 6,
          vx: 0,
          vy: -420,
          r: 6,
          dmg: 3 + tooth,
          pierce: 1,
          homing: true,
          splash: 0,
          life: 3,
          from: "ship",
        });
      }
    }
    this.emit("shot", { weapon: "vulcan" });
  }

  fireMissile(): void {
    if (this.missileAmmo <= 0) {
      this.emit("noMissiles", {});
      this.weaponIdx = 0;
      return;
    }
    this.missileAmmo--;
    this.bullets.push({
      id: this.newId(),
      x: this.ship.x,
      y: this.ship.y - 14,
      vx: this.rng.range(-50, 50),
      vy: -400,
      r: 7,
      dmg: 4 + this.itemLevel("poly") * 2 + this.itemLevel("glass") * 3,
      pierce: 0,
      homing: true,
      splash: 70,
      life: 3.2,
      from: "ship",
    });
    this.addHeat(WEAPONS.missile.heat);
    this.emit("shot", { weapon: "missile", ammo: this.missileAmmo });
  }

  fireLaser(): void {
    const dmg = this.bulletDamage();
    const bx = this.ship.x;
    let hitAny = false;
    for (const b of this.blocks) {
      if (b.hp > 0 && bx + 8 > b.x && bx - 8 < b.x + b.w) {
        this.damageBlock(b, dmg);
        hitAny = true;
      }
    }
    for (const j of this.jets) {
      if (j.hp > 0 && bx + 8 > j.x - 24 && bx - 8 < j.x + 24) {
        this.damageJet(j, dmg);
        hitAny = true;
      }
    }
    this.beams.push({ x: bx, ttl: 0.14 });
    this.addHeat(WEAPONS.laser.heat);
    this.emit("laser", { x: bx, hit: hitAny });
  }

  useBomb(): void {
    if (this.ship.bombs <= 0) {
      this.emit("noBombs", {});
      return;
    }
    this.ship.bombs--;
    this.ebullets = [];
    for (const b of this.blocks) {
      if (b.hp > 0) this.damageBlock(b, SIM.BOMB_DMG);
    }
    this.emit("bomb", { bombs: this.ship.bombs });
  }

  damageBlock(b: Block, dmg: number): void {
    if (b.hp <= 0) return;
    b.hp -= dmg;
    b.flash = 0.1;
    if (b.hp > 0) {
      this.emit("blockHit", { type: b.type, hp: b.hp });
      return;
    }
    // destroyed
    const def = BLOCK_DEFS[b.type];
    const gained = Math.round(def.score * this.scoreMult());
    this.score += gained;
    this.bumpCombo();
    this.emit("blockBroken", { type: b.type, isPart: b.isPart, score: gained, combo: this.combo });
    if (b.type === "splitter") {
      // splits into two falling shards — pop them before they escape!
      for (const s of [-1, 1]) {
        this.blocks.push({
          id: this.newId(),
          type: "shard",
          x: b.x + b.w / 2 + s * 12 - 18,
          y: b.y,
          w: BLOCK_DEFS.shard.w,
          h: BLOCK_DEFS.shard.h,
          vx: s * this.rng.range(35, 75),
          vy: 0,
          hp: 1,
          maxhp: 1,
          flash: 0,
          dropT: 0,
          detached: false,
          isPart: false,
          bossId: -1,
          offX: 0,
          offY: 0,
        });
      }
      this.emit("split", { x: b.x + b.w / 2, y: b.y });
    }
    if (b.type === "core" || b.type === "armor") {
      this.gold += b.type === "core" ? 25 : 8;
    }
    if (b.isPart && this.boss) {
      this.boss.partsLeft--;
      this.boss.hurtT = 0.3;
      this.emit("partDestroyed", { left: this.boss.partsLeft, total: this.boss.partsTotal });
      if (this.boss.partsLeft <= 0) this.killBoss();
      return;
    }
    // drops
    const roll = this.rng.next();
    if (b.type === "core") {
      this.spawnPickup(b.x + b.w / 2, b.y + b.h / 2, this.rng.chance(0.5) ? "orb" : "heart");
    } else if (roll < 0.1) this.spawnPickup(b.x + b.w / 2, b.y + b.h / 2, "heart");
    else if (roll < 0.38) this.spawnPickup(b.x + b.w / 2, b.y + b.h / 2, "coin");
    else if (roll < 0.45 && this.wave >= 2) this.spawnPickup(b.x + b.w / 2, b.y + b.h / 2, "orb");
  }

  damageJet(j: Jet, dmg: number): void {
    if (j.hp <= 0) return;
    j.hp -= dmg;
    j.flash = 0.08;
    if (j.hp > 0) return;
    j.hp = 0;
    const gained = Math.round(250 * this.scoreMult());
    this.score += gained;
    this.bumpCombo();
    this.emit("jetKilled", { x: j.x, y: j.y, score: gained });
    const roll = this.rng.next();
    if (roll < 0.14) this.spawnPickup(j.x, j.y, "heart");
    else if (roll < 0.5) this.spawnPickup(j.x, j.y, "coin");
    else if (roll < 0.58) this.spawnPickup(j.x, j.y, "orb");
  }

  areaDamage(x: number, y: number, r: number, dmg: number): void {
    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      if (dist2(x, y, b.x + b.w / 2, b.y + b.h / 2) < (r + 24) * (r + 24)) this.damageBlock(b, dmg);
    }
    for (const j of this.jets) {
      if (j.hp <= 0) continue;
      if (dist2(x, y, j.x, j.y) < r * r) this.damageJet(j, dmg);
    }
  }

  hurtShip(dmg: number, reason: string): void {
    if (this.ship.iframe > 0) return;
    if (this.shields > 0) {
      this.shields--;
      this.ship.iframe = 0.9;
      this.emit("shieldAbsorb", { reason, shields: this.shields });
      return;
    }
    const wafer = this.itemLevel("wafer");
    if (wafer > 0 && this.rng.chance(0.3 * wafer)) {
      this.emit("waferNegate", { reason });
      return;
    }
    this.ship.hp -= dmg;
    this.combo = 0;
    this.comboT = 0;
    this.ship.iframe = SIM.IFRAME;
    this.emit("hurt", { reason, hp: this.ship.hp });
    if (this.ship.hp <= 0) this.gameOver();
  }

  gameOver(): void {
    if (this.phase === "gameover") return;
    this.phase = "gameover";
    this.emit("gameOver", { score: this.score, wave: this.wave, hunts: this.hunts });
  }

  // ------------------------------------------------------------ enemy jets
  spawnPickup(x: number, y: number, kind: Pickup["kind"]): void {
    this.pickups.push({ x, y, vy: 130, kind, t: 0 });
  }

  spawnJet(): void {
    const dir: 1 | -1 = this.rng.chance(0.5) ? 1 : -1;
    const baseY = this.rng.range(90, 250);
    const hp = 3 + Math.floor(this.wave / 2);
    this.jets.push({
      id: this.newId(),
      x: dir > 0 ? -40 : SIM.W + 40,
      y: baseY,
      baseY,
      dir,
      hp,
      maxhp: hp,
      t: this.rng.range(0, 6),
      fireT: this.rng.range(1, 2),
      diveT: this.rng.range(3.5, 6),
      mode: "patrol",
      vx: 0,
      vy: 0,
      shotT: 0,
      flash: 0,
    });
    this.emit("jetSpawn", { dir });
  }

  updateJets(dt: number): void {
    if (this.jetsToSpawn > 0) {
      this.jetSpawnT -= dt;
      if (this.jetSpawnT <= 0) {
        this.spawnJet();
        this.jetsToSpawn--;
        this.jetSpawnT = this.rng.range(3.5, 6);
      }
    }
    const frenzyMul = this.waveEvent && this.waveEvent.id === "frenzy" ? 0.6 : 1;
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      if (j.hp <= 0) {
        this.jets.splice(i, 1);
        continue;
      }
      if (j.flash > 0) j.flash -= dt;
      j.t += dt;
      if (j.mode === "patrol") {
        j.x += j.dir * 150 * dt;
        j.y = j.baseY + Math.sin(j.t * 2.2) * 34;
        if (j.x < 40) j.dir = 1;
        if (j.x > SIM.W - 40) j.dir = -1;
        j.diveT -= dt;
        j.fireT -= dt;
        if (j.fireT <= 0) {
          j.fireT = this.rng.range(1.6, 2.4) * frenzyMul;
          this.fireEnemyBullet(j.x, j.y + 8, this.aimAngle(j.x, j.y), this.rng.range(190, 240));
        }
        if (j.diveT <= 0) {
          j.mode = "dive";
          const a = this.aimAngle(j.x, j.y);
          j.vx = Math.cos(a) * 330;
          j.vy = Math.abs(Math.sin(a)) * 330 + 80;
          j.shotT = 0;
        }
      } else if (j.mode === "dive") {
        j.x += j.vx * dt;
        j.y += j.vy * dt;
        j.shotT -= dt;
        if (j.shotT <= 0) {
          j.shotT = 0.45 * frenzyMul;
          this.fireEnemyBullet(j.x, j.y + 10, this.aimAngle(j.x, j.y), 230);
        }
        if (j.x < 20 || j.x > SIM.W - 20) {
          j.vx *= -1;
          j.x = clamp(j.x, 20, SIM.W - 20);
        }
        if (j.y > this.ship.y + 20) j.mode = "climb";
      } else {
        j.y -= 300 * dt;
        if (j.y <= j.baseY) {
          j.mode = "patrol";
          j.diveT = this.rng.range(4, 7);
          j.y = j.baseY;
        }
      }
      // collision with the ship
      if (aabb(j.x - 22, j.y - 9, 44, 18, this.ship.x - this.ship.w / 2, this.ship.y - 12, this.ship.w, 24)) {
        this.hurtShip(1, "JET COLLISION");
        this.damageJet(j, 2);
        if (j.hp <= 0) this.jets.splice(i, 1);
        if (this.phase !== "playing") return;
      }
    }
  }

  nearestTarget(x: number, y: number): { x: number; y: number; w: number; h: number } | null {
    let best: { x: number; y: number; w: number; h: number } | null = null;
    let bd = Infinity;
    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      const d = dist2(x, y, b.x + b.w / 2, b.y + b.h / 2);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (this.boss && this.boss.entered) {
      const d = dist2(x, y, this.boss.x, this.boss.y);
      if (d < bd) best = { x: this.boss.x - 30, y: this.boss.y - 30, w: 60, h: 60 };
    }
    return best;
  }

  // ------------------------------------------------------------------ boss
  updateBoss(dt: number): void {
    const b = this.boss;
    if (!b) return;
    const T = BOSS_TYPES[b.type];
    b.t += dt;
    if (b.hurtT > 0) b.hurtT -= dt;
    if (!b.entered) {
      b.y += 90 * dt;
      if (b.y >= b.baseY) {
        b.y = b.baseY;
        b.entered = true;
      }
      return;
    }
    if (!b.enraged && b.partsLeft <= 2) {
      b.enraged = true;
      this.emit("bossEnrage", { type: b.type });
    }
    const spd = T.speed * (b.enraged ? 1.5 : 1);
    if (b.diving) {
      b.divePhaseT -= dt;
      b.x += b.diveVx * dt;
      b.y += b.diveVy * dt;
      if (aabb(b.x - T.bw / 2, b.y - T.bh / 2, T.bw, T.bh, this.ship.x - this.ship.w / 2, this.ship.y - 12, this.ship.w, 24)) {
        this.hurtShip(1, "TYRANT DIVE");
        if (this.phase !== "playing") return;
      }
      if (b.divePhaseT <= 0 || b.y > SIM.H - 90) {
        b.diving = false;
        b.diveT = this.rng.range(5, 8);
      }
    } else {
      b.x = SIM.W / 2 + Math.sin(b.t * spd) * (SIM.W / 2 - 180);
      b.y = b.baseY + Math.sin(b.t * 1.3) * 14;
      if (b.type === "tyrant") {
        b.diveT -= dt;
        if (b.diveT <= 0) {
          b.diving = true;
          b.divePhaseT = 1.1;
          const a = this.aimAngle(b.x, b.y);
          b.diveVx = Math.cos(a) * 420;
          b.diveVy = Math.abs(Math.sin(a)) * 420 + 120;
        }
      }
    }
    // sync parts
    for (const blk of this.blocks) {
      if (blk.isPart && blk.bossId === b.id && blk.hp > 0) {
        blk.x = b.x + blk.offX - blk.w / 2;
        blk.y = b.y + blk.offY - blk.h / 2;
      }
    }
    // attacks
    b.atkT -= dt;
    if (b.atkT <= 0) {
      const enraged = 1 - b.partsLeft / b.partsTotal;
      const frenzyMul = this.waveEvent && this.waveEvent.id === "frenzy" ? 0.6 : 1;
      b.atkT = (this.rng.range(1.4, 2.2) - enraged * 0.7) * frenzyMul;
      const maxPat = b.type === "behemoth" ? 3 : 2;
      const pat = this.rng.int(0, maxPat);
      this.emit("bossAttack", { pattern: pat });
      if (pat === 0) {
        const n = b.type === "tyrant" ? 4 : 3;
        for (let i = 0; i < n; i++)
          this.fireEnemyBullet(b.x, b.y + 60, this.aimAngle(b.x, b.y + 60) + (i - (n - 1) / 2) * 0.18, 240);
      } else if (pat === 1) {
        const n = 8 + Math.floor(enraged * 4) + (b.type === "behemoth" ? 4 : 0);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + b.t;
          this.fireEnemyBullet(b.x, b.y + 30, a, 210);
        }
      } else if (pat === 2) {
        for (let i = 0; i < 5; i++)
          this.fireEnemyBullet(this.rng.range(80, SIM.W - 80), -10, Math.PI / 2 + this.rng.range(-0.2, 0.2), 200);
      } else {
        for (let i = -5; i <= 5; i++)
          this.fireEnemyBullet(b.x + i * 46, b.y + 70, Math.PI / 2 + i * 0.05, 190);
      }
    }
  }

  // --------------------------------------------------------------- per-tick
  updateShip(dt: number, input: Input): void {
    this.ship.w = this.hullWidth();
    const sp = SIM.SHIP_SPD;
    if (input.move < 0) {
      this.ship.x -= sp * dt;
      this.ship.lastDir = -1;
    }
    if (input.move > 0) {
      this.ship.x += sp * dt;
      this.ship.lastDir = 1;
    }
    if (this.ship.dashT > 0) {
      this.ship.dashT -= dt;
      this.ship.x += this.ship.dashDir * SIM.DASH_SPEED * dt;
    }
    if (this.ship.dashCd > 0) this.ship.dashCd -= dt;
    this.ship.x = clamp(this.ship.x, this.ship.w / 2 + 6, SIM.W - this.ship.w / 2 - 6);
    if (this.ship.iframe > 0) this.ship.iframe -= dt;
    this.ship.fireT -= dt;
    if (input.cycleWeapon) this.cycleWeapon();
    if (input.dash) this.startDash(input);
    if (input.bomb) this.useBomb();
    if (input.fire && this.ship.fireT <= 0 && !this.overheated) {
      this.ship.fireT = this.fireCooldown();
      this.fireShip();
    }
  }

  updateBlockBehaviors(dt: number): void {
    const frenzyMul = this.waveEvent && this.waveEvent.id === "frenzy" ? 0.6 : 1;
    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      if (b.type === "shard") {
        b.y += 115 * dt;
        b.x += b.vx * dt;
        if (b.y > this.ship.y + 6) {
          b.hp = 0;
          this.emit("shardEscaped", { x: b.x + b.w / 2 });
        }
      } else if (b.type === "diver" && !b.detached) {
        b.dropT -= dt;
        if (b.dropT <= 0) {
          b.detached = true;
          b.vx = clamp((this.ship.x - (b.x + b.w / 2)) * 0.55, -180, 180);
          b.vy = 235;
          this.emit("diverDetached", { x: b.x + b.w / 2, y: b.y });
        }
      } else if (b.type === "diver" && b.detached) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (aabb(b.x, b.y, b.w, b.h, this.ship.x - this.ship.w / 2, this.ship.y - 12, this.ship.w, 24)) {
          b.hp = 0;
          this.hurtShip(1, "DIVER RAM");
          if (this.phase !== "playing") return;
          continue;
        }
        if (b.y > SIM.H + 30 || b.x < -50 || b.x > SIM.W + 50) b.hp = 0;
      } else if (b.type === "regen") {
        b.dropT -= dt;
        if (b.dropT <= 0) {
          b.dropT = 3;
          let healed = false;
          for (const o of this.blocks) {
            if (o === b || o.hp <= 0 || o.hp >= o.maxhp || o.type === "shard") continue;
            if (
              Math.abs(o.x + b.w / 2 - (b.x + b.w / 2)) < GRID.CELLW + GRID.GAPX + 6 &&
              Math.abs(o.y + b.h / 2 - (b.y + b.h / 2)) < GRID.CELLH + GRID.GAPY + 6
            ) {
              o.hp++;
              o.flash = 0.15;
              healed = true;
            }
          }
          if (healed) this.emit("regenPulse", { x: b.x + b.w / 2, y: b.y });
        }
      } else if (b.type === "spawner") {
        b.dropT -= dt;
        if (b.dropT <= 0) {
          b.dropT = this.rng.range(2.0, 3.2) * frenzyMul;
          const a = this.aimAngle(b.x + b.w / 2, b.y + b.h / 2);
          this.fireEnemyBullet(b.x + b.w / 2, b.y + b.h / 2, a + this.rng.range(-0.1, 0.1), this.rng.range(170, 230));
        }
      }
    }
  }

  updateBullets(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const bl = this.bullets[i];
      bl.life -= dt;
      if (bl.homing) {
        const tgt = this.nearestTarget(bl.x, bl.y);
        if (tgt) {
          const tx = tgt.x + tgt.w / 2;
          const ty = tgt.y + tgt.h / 2;
          const want = Math.atan2(ty - bl.y, tx - bl.x);
          const cur = Math.atan2(bl.vy, bl.vx);
          let diff = want - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const na = cur + clamp(diff, -6 * dt, 6 * dt);
          const sp = Math.hypot(bl.vx, bl.vy);
          bl.vx = Math.cos(na) * sp;
          bl.vy = Math.sin(na) * sp;
        }
      }
      if (this.wind) bl.vx += this.wind * dt;
      bl.x += bl.vx * dt;
      bl.y += bl.vy * dt;
      if (bl.life <= 0 || bl.y < -20 || bl.y > SIM.H + 20 || bl.x < -20 || bl.x > SIM.W + 20) {
        this.bullets.splice(i, 1);
        continue;
      }
      // hit jets (dogfight layer)
      let dead = false;
      for (const j of this.jets) {
        if (j.hp <= 0) continue;
        if (aabb(bl.x - bl.r, bl.y - bl.r, bl.r * 2, bl.r * 2, j.x - 24, j.y - 9, 48, 18)) {
          this.damageJet(j, bl.dmg);
          if (bl.splash) this.areaDamage(j.x, j.y, bl.splash, Math.ceil(bl.dmg / 2));
          dead = true;
          break;
        }
      }
      if (dead) {
        this.bullets.splice(i, 1);
        continue;
      }
      // hit blocks
      for (const b of this.blocks) {
        if (b.hp <= 0) continue;
        if (aabb(bl.x - bl.r, bl.y - bl.r, bl.r * 2, bl.r * 2, b.x, b.y, b.w, b.h)) {
          this.damageBlock(b, bl.dmg);
          if (bl.splash) this.areaDamage(bl.x, bl.y, bl.splash, Math.ceil(bl.dmg / 2));
          if (bl.pierce > 0) bl.pierce--;
          else dead = true;
          break;
        }
      }
      if (dead) this.bullets.splice(i, 1);
    }
    this.blocks = this.blocks.filter((b) => b.hp > 0);
  }

  updateEnemyBullets(dt: number): void {
    for (let i = this.ebullets.length - 1; i >= 0; i--) {
      const e = this.ebullets[i];
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.y > SIM.H + 20 || e.y < -40 || e.x < -40 || e.x > SIM.W + 40) {
        this.ebullets.splice(i, 1);
        continue;
      }
      if (aabb(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2, this.ship.x - this.ship.w / 2, this.ship.y - 10, this.ship.w, 20)) {
        this.ebullets.splice(i, 1);
        this.hurtShip(1, "");
        if (this.phase !== "playing") return;
      }
    }
  }

  updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt;
      p.y += p.vy * dt;
      if (p.y > SIM.H + 20) {
        this.pickups.splice(i, 1);
        continue;
      }
      if (aabb(p.x - 11, p.y - 11, 22, 22, this.ship.x - this.ship.w / 2, this.ship.y - 10, this.ship.w, 20)) {
        this.pickups.splice(i, 1);
        if (p.kind === "heart") {
          if (this.ship.hp < this.maxHP()) {
            this.ship.hp++;
            this.emit("pickup", { kind: "heart" });
          } else {
            this.score += 100;
            this.emit("pickup", { kind: "heartFull" });
          }
        } else if (p.kind === "coin") {
          this.gold += 5;
          this.score += 75;
          this.emit("pickup", { kind: "coin" });
        } else if (p.kind === "orb") {
          this.emit("pickup", { kind: "orb" });
          this.beginItemPick(false);
        }
      }
    }
  }

  updateTimers(): void {
    const dt = SIM.STEP;
    for (let i = this.timers.length - 1; i >= 0; i--) {
      this.timers[i].t -= dt;
      if (this.timers[i].t <= 0) {
        const kind = this.timers[i].kind;
        this.timers.splice(i, 1);
        if (kind === "questClear") {
          if (this.phase === "playing" && !this.gate) {
            this.emit("questClearBeat", { wave: this.wave, name: this.questName });
            this.gate = "questClear";
          }
        }
      }
    }
  }

  /** Advance one fixed simulation tick. Call once per 1/60 s of game time. */
  step(input: Input): void {
    this.tick++;
    this.updateTimers();
    if (this.phase !== "playing" || this.gate) return;
    const dt = SIM.STEP;

    this.updateShip(dt, input);
    if (this.phase !== "playing") return;
    this.updateBoss(dt);
    if (this.phase !== "playing") return;
    this.updateJets(dt);
    if (this.phase !== "playing") return;

    // weapon heat, missile regen, beams, combo decay
    this.heat = Math.max(0, this.heat - SIM.COOL * dt);
    if (this.overheated && this.heat <= SIM.OVERHEAT_RELEASE) {
      this.overheated = false;
      this.emit("cooled", {});
    }
    if (this.missileAmmo < SIM.MISSILE_MAX) {
      this.missileRegenT += dt;
      if (this.missileRegenT >= SIM.MISSILE_REGEN) {
        this.missileRegenT = 0;
        this.missileAmmo++;
      }
    } else this.missileRegenT = 0;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].ttl -= dt;
      if (this.beams[i].ttl <= 0) this.beams.splice(i, 1);
    }
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }

    this.updateBlockBehaviors(dt);
    if (this.phase !== "playing") return;
    this.updateBullets(dt);
    this.updateEnemyBullets(dt);
    if (this.phase !== "playing") return;
    this.updatePickups(dt);

    // wave clear?
    const alive = this.blocks.some((b) => b.hp > 0);
    if (!alive && !this.boss) {
      this.waveClearT += dt;
      if (this.waveClearT > SIM.WAVE_CLEAR_DELAY) {
        this.waveClearT = 0;
        this.score += this.wave * 50;
        this.emit("waveClear", { wave: this.wave });
        this.gate = "waveClear";
      }
    } else this.waveClearT = 0;
  }

  /** JSON snapshot for tools, tests and replay inspection. */
  inspect(): Record<string, unknown> {
    return {
      tick: this.tick,
      wave: this.wave,
      phase: this.phase,
      gate: this.gate,
      score: this.score,
      gold: this.gold,
      hunts: this.hunts,
      combo: this.combo,
      bestCombo: this.bestCombo,
      hp: this.ship.hp,
      maxhp: this.maxHP(),
      heat: Number(this.heat.toFixed(3)),
      overheated: this.overheated,
      weapon: WEAPON_ORDER[this.weaponIdx],
      missileAmmo: this.missileAmmo,
      bombs: this.ship.bombs,
      shields: this.shields,
      blocksAlive: this.blocks.filter((b) => b.hp > 0).length,
      jetsAlive: this.jets.filter((j) => j.hp > 0).length,
      boss: this.boss
        ? {
            type: this.boss.type,
            partsLeft: this.boss.partsLeft,
            partsTotal: this.boss.partsTotal,
            enraged: this.boss.enraged,
            name: this.boss.name,
          }
        : null,
      waveEvent: this.waveEvent ? this.waveEvent.id : "none",
      inv: { ...this.inv },
      chessBuffs: { ...this.chessBuffs },
      chess: {
        knight: [this.chess.kx, this.chess.ky, this.chess.kd],
        turn: this.chess.turn,
        enemies: this.chess.enemies.length,
        rocks: this.chess.rocks.length,
        captured: this.chess.captured,
        result: this.chess.result,
      },
    };
  }
}