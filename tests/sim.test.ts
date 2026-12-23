// Evidence tests for the STRIKE HUNTER deterministic engine.
// Run: node --experimental-strip-types --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { Run } from "../engine/sim.ts";
import { EMPTY_INPUT, type Input } from "../engine/types.ts";
import type { SimEvent } from "../engine/types.ts";

function newRun(seed = 42): Run {
  const r = new Run(seed);
  r.start();
  return r;
}
function step(run: Run, n: number, input: Input = EMPTY_INPUT): void {
  for (let i = 0; i < n; i++) run.step(input);
}
function hasEvent(events: SimEvent[], type: string): boolean {
  return events.some((e) => e.type === type);
}
/** Drain events each step so the buffer stays small; collect everything. */
function scripted(run: Run, n: number, mkInput?: (i: number) => Input): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    run.step(mkInput ? mkInput(i) : EMPTY_INPUT);
    all.push(...run.drainEvents());
  }
  return all;
}

test("run starts on wave 1 with a formation", () => {
  const r = newRun();
  assert.equal(r.wave, 1);
  assert.equal(r.phase, "playing");
  assert.ok(r.blocks.filter((b) => b.hp > 0).length > 10, "formation spawned");
});

test("same seed + same input script replays identically", () => {
  const mk = (seed: number) => {
    const r = new Run(seed);
    r.start();
    const snap: unknown[] = [];
    for (let i = 0; i < 600; i++) {
      const input: Input = {
        move: i % 120 < 40 ? 1 : i % 120 < 80 ? -1 : 0,
        fire: i % 7 === 0,
        bomb: i === 300,
        dash: i === 200,
        cycleWeapon: i === 400,
      };
      r.step(input);
      snap.push(r.drainEvents());
      if (i % 60 === 0) snap.push(r.inspect());
    }
    return JSON.stringify(snap);
  };
  assert.equal(mk(7), mk(7), "identical replays");
  assert.notEqual(mk(7), mk(8), "different seeds diverge");
});

test("hunt waves cycle species with correct part counts", () => {
  const r = newRun(1);
  // jump straight to each hunt wave
  for (const [wave, type, parts] of [
    [4, "wyvern", 6],
    [8, "behemoth", 7],
    [12, "tyrant", 5],
  ] as const) {
    r.wave = wave - 1;
    r.blocks = [];
    r.boss = null;
    r.phase = "playing";
    r.gate = null;
    r.nextWave();
    assert.equal(r.wave, wave);
    assert.equal(r.boss?.type, type, `wave ${wave} species`);
    assert.equal(r.boss?.partsTotal, parts, `wave ${wave} parts`);
    assert.equal(r.blocks.filter((b) => b.isPart && b.hp > 0).length, parts);
  }
});

test("boss enrages at 2 parts left", () => {
  const r = newRun(3);
  r.wave = 3;
  r.blocks = [];
  r.phase = "playing";
  r.gate = null;
  r.nextWave(); // wave 4: wyvern hunt
  assert.equal(r.boss?.type, "wyvern");
  r.boss!.entered = true; // skip the entry animation for the test
  const parts = r.blocks.filter((b) => b.isPart);
  for (let i = 0; i < parts.length - 2; i++) r.damageBlock(parts[i], 9999);
  step(r, 5);
  assert.equal(r.boss?.enraged, true);
});

test("weapon cycling, laser heat and overheat lockout", () => {
  const r = newRun(5);
  assert.equal(r.weaponIdx, 0);
  r.step({ ...EMPTY_INPUT, cycleWeapon: true });
  assert.equal(r.weaponIdx, 1);
  r.step({ ...EMPTY_INPUT, cycleWeapon: true });
  assert.equal(r.weaponIdx, 2);
  const ev = scripted(r, 3, () => ({ ...EMPTY_INPUT, fire: true }));
  assert.ok(r.beams.length > 0 || hasEvent(ev, "laser"), "laser fires a beam");
  assert.ok(r.heat > 0.2, "laser builds heat");
  // force overheat
  r.heat = 0.99;
  r.overheated = false;
  r.ship.fireT = 0;
  scripted(r, 3, () => ({ ...EMPTY_INPUT, fire: true }));
  assert.equal(r.overheated, true, "heat >= 1 triggers overheat");
  const shotsBefore = r.bullets.length;
  scripted(r, 5, () => ({ ...EMPTY_INPUT, fire: true }));
  assert.ok(r.bullets.length <= shotsBefore, "overheated weapons cannot fire");
  step(r, 400); // cool down (~6.7s at 0.3/s)
  assert.equal(r.overheated, false, "weapons cool down after overheat");
});

test("missiles consume ammo and carry splash", () => {
  const r = newRun(6);
  r.weaponIdx = 1;
  r.missileAmmo = 6;
  r.ship.fireT = 0;
  const ev = scripted(r, 3, () => ({ ...EMPTY_INPUT, fire: true }));
  assert.ok(r.missileAmmo < 6, "missile consumed");
  assert.ok(r.bullets.some((b) => b.splash > 0) || hasEvent(ev, "shot"), "missile launched");
});

test("dash moves the hull and sets cooldown", () => {
  const r = newRun(7);
  r.ship.dashCd = 0;
  const x0 = r.ship.x;
  r.step({ ...EMPTY_INPUT, move: 1, dash: true });
  step(r, 6, { ...EMPTY_INPUT, move: 1 });
  assert.ok(r.ship.dashCd > 0, "dash cooldown set");
  assert.ok(r.ship.x > x0, "dash moved the hull");
});

test("bomb clears enemy bullets and is consumed", () => {
  const r = newRun(8);
  r.fireEnemyBullet(100, 100, Math.PI / 2, 200);
  r.ship.bombs = 1;
  const ev = scripted(r, 2, () => ({ ...EMPTY_INPUT, bomb: true }));
  assert.equal(r.ship.bombs, 0);
  assert.equal(r.ebullets.length, 0);
  assert.ok(hasEvent(ev, "bomb"));
});

test("combo counts kills and raises the score multiplier", () => {
  const r = newRun(9);
  r.combo = 0;
  r.comboT = 0;
  const dummies = [];
  for (let i = 0; i < 3; i++) {
    const b = r.makeBlock(i, 0, "flesh", 0);
    b.hp = b.maxhp = 50;
    r.blocks.push(b);
    dummies.push(b);
  }
  for (const d of dummies) r.damageBlock(d, 9999);
  assert.equal(r.combo, 3);
  assert.ok(r.scoreMult() > 1);
  // taking real damage resets the combo
  r.inv.wafer = 0;
  r.shields = 0;
  r.ship.iframe = 0;
  r.hurtShip(1, "combo test");
  assert.equal(r.combo, 0, "damage resets combo");
});

test("splitter breaks into two falling shards", () => {
  const r = newRun(10);
  const sp = r.makeBlock(3, 1, "splitter", 0);
  r.blocks.push(sp);
  r.damageBlock(sp, 9999);
  const shards = r.blocks.filter((b) => b.type === "shard");
  assert.equal(shards.length, 2);
  const y0 = shards[0].y;
  step(r, 30);
  const s = r.blocks.find((b) => b.type === "shard" && b.id === shards[0].id);
  assert.ok(!s || s.y > y0 || s.hp <= 0, "shards fall toward the deck");
});

test("diver detaches from the formation", () => {
  const r = newRun(11);
  const dv = r.makeBlock(5, 1, "diver", 0);
  dv.dropT = 0.01;
  r.blocks.push(dv);
  const ev = scripted(r, 10);
  assert.equal(dv.detached, true);
  assert.ok(hasEvent(ev, "diverDetached"));
});

test("regen pulse heals an adjacent damaged part", () => {
  const r = newRun(12);
  const rg = r.makeBlock(7, 1, "regen", 0);
  rg.dropT = 0.01;
  r.blocks.push(rg);
  const nb = r.makeBlock(8, 1, "flesh", 0);
  nb.maxhp = 3;
  nb.hp = 1;
  r.blocks.push(nb);
  const ev = scripted(r, 10);
  assert.ok(nb.hp > 1, "neighbour healed to " + nb.hp);
  assert.ok(hasEvent(ev, "regenPulse"));
});

test("enemy jets spawn from wave 2 and are killable", () => {
  const r = newRun(13);
  assert.ok(r.jetsToSpawn >= 0);
  r.wave = 1;
  r.jetsToSpawn = 0;
  r.jets = [];
  r.wave = 2;
  r.jetsToSpawn = 1;
  r.jetSpawnT = 0;
  const ev = scripted(r, 10);
  assert.ok(r.jets.length >= 1 || hasEvent(ev, "jetKilled"), "a jet spawned");
  if (r.jets.length > 0) {
    const j = r.jets[0];
    const s0 = r.score;
    r.damageJet(j, 9999);
    assert.ok(j.hp <= 0);
    assert.ok(r.score > s0, "killing a jet scores");
  }
});

test("gale event drifts live bullets", () => {
  const r = newRun(14);
  r.waveEvent = { id: "gale", name: "GALE", desc: "" };
  r.wind = 250;
  r.weaponIdx = 0;
  r.overheated = false;
  r.heat = 0;
  r.ship.fireT = 0;
  r.bullets = [];
  scripted(r, 2, () => ({ ...EMPTY_INPUT, fire: true }));
  const gb = r.bullets[r.bullets.length - 1];
  assert.ok(gb, "bullet exists");
  const vx0 = gb.vx;
  step(r, 4);
  const gb2 = r.bullets.find((b) => b.id === gb.id);
  assert.ok(!gb2 || Math.abs(gb2.vx - vx0) > 1, "wind drifted the bullet");
});

test("aegis shield absorbs a hit", () => {
  const r = newRun(15);
  r.inv.aegis = 1;
  r.shields = 1;
  r.ship.hp = 3;
  r.ship.iframe = 0;
  r.hurtShip(1, "shield test");
  assert.equal(r.shields, 0);
  assert.equal(r.ship.hp, 3);
});

test("Dragon's Blood is a glass cannon", () => {
  const r = newRun(16);
  r.inv.glass = 1;
  assert.equal(r.maxHP(), 2, "max hearts reduced");
  assert.ok(r.bulletDamage() >= 4, "damage raised");
});

test("wave clear gates the flow, then advances", () => {
  const r = newRun(17);
  for (const b of r.blocks) b.hp = 0;
  const ev = scripted(r, 80);
  assert.equal(r.gate, "waveClear", "flow waits at the wave-clear gate");
  assert.ok(hasEvent(ev, "waveClear"));
  r.continueAfterWaveClear();
  assert.equal(r.gate, null);
  assert.equal(r.wave, 2);
});

test("full hunt flow: kill -> item pick -> trial -> chess", () => {
  const r = newRun(18);
  r.wave = 3;
  r.blocks = [];
  r.phase = "playing";
  r.gate = null;
  r.nextWave(); // wave 4 hunt
  assert.ok(r.boss);
  for (const b of r.blocks.filter((b) => b.isPart)) r.damageBlock(b, 9999);
  assert.equal(r.boss, null, "boss died");
  assert.equal(r.hunts, 1);
  // 0.9s beat then the quest-clear gate
  const ev = scripted(r, 70);
  assert.equal(r.gate, "questClear");
  assert.ok(hasEvent(ev, "questClearBeat"));
  r.beginItemPick(true);
  assert.equal(r.phase, "itempick");
  assert.equal(r.gate, null, "beginItemPick consumes the quest-clear gate");
  assert.equal(r.itemChoices?.length, 3, "three mutations offered");
  r.chooseItem(0);
  assert.equal(r.gate, "trial", "trial gate after boss pick");
  r.beginChess();
  assert.equal(r.phase, "chess");
  assert.ok(r.chess.enemies.length >= 2, "lattice has enemies");
  assert.ok(r.chess.rocks.length >= 2, "wardstones spawned");
});

test("quest-clear gate is consumed once and never re-arms", () => {
  const r = newRun(21);
  r.wave = 3;
  r.blocks = [];
  r.phase = "playing";
  r.gate = null;
  r.nextWave(); // wave 4 hunt
  for (const b of r.blocks.filter((b) => b.isPart)) r.damageBlock(b, 9999);
  step(r, 70);
  assert.equal(r.gate, "questClear");
  r.beginItemPick(true);
  assert.equal(r.gate, null, "the pick consumes the gate");
  // Regression: a stuck gate re-entered the client's handleGate every tick
  // and restarted the quest-clear VN forever over the open item pick.
  step(r, 600);
  assert.equal(r.gate, null, "gate never re-arms while the pick is open");
  assert.equal(r.phase, "itempick");
  // the pick still resolves into the trial gate afterwards
  r.chooseItem(0);
  assert.equal(r.gate, "trial");
});

test("chess: wardstones block knight and valid moves", () => {
  const r = newRun(19);
  r.wave = 3;
  r.blocks = [];
  r.phase = "playing";
  r.gate = null;
  r.nextWave();
  for (const b of r.blocks.filter((b) => b.isPart)) r.damageBlock(b, 9999);
  step(r, 70);
  r.beginItemPick(true);
  r.chooseItem(0);
  r.beginChess();
  const valid = r.chessValidMoves();
  assert.ok(valid.every((m) => !r.rockAt(m.x, m.y, m.d)), "valid moves never include wardstones");
  const kx = r.chess.kx,
    ky = r.chess.ky,
    kd = r.chess.kd;
  const rock = r.chess.rocks[0];
  r.chessMoveTo(rock.x, rock.y, rock.d);
  assert.equal(r.chess.kx, kx, "knight cannot enter a wardstone");
  assert.equal(r.chess.ky, ky);
  assert.equal(r.chess.kd, kd);
});

test("death leads to game over", () => {
  const r = newRun(20);
  r.inv.wafer = 0;
  r.shields = 0;
  for (let i = 0; i < 20 && r.phase !== "gameover"; i++) {
    r.ship.iframe = 0;
    r.ship.hp = 1;
    r.hurtShip(1, "test");
  }
  assert.equal(r.phase, "gameover");
  assert.ok(hasEvent(r.drainEvents(), "gameOver"));
});

test("soak: scripted bot plays through hunts without exceptions", () => {
  const r = newRun(21);
  for (let i = 0; i < 20000; i++) {
    // scripted harness: the test pilot is immortal; we are testing the
    // flow orchestration, not dodging skill.
    r.ship.hp = 99;
    // test pilot: steer toward the nearest living block, hold fire
    const blocks = r.blocks.filter((b) => b.hp > 0);
    let mv: -1 | 0 | 1 = 0;
    if (blocks.length > 0) {
      let tx = blocks[0].x + blocks[0].w / 2;
      let bd = Infinity;
      for (const b of blocks) {
        const d = Math.abs(b.x + b.w / 2 - r.ship.x);
        if (d < bd) {
          bd = d;
          tx = b.x + b.w / 2;
        }
      }
      if (tx > r.ship.x + 8) mv = 1;
      else if (tx < r.ship.x - 8) mv = -1;
    }
    const input: Input = {
      move: mv,
      fire: true,
      bomb: i === 900,
      dash: i === 500,
      cycleWeapon: i === 1500,
    };
    r.step(input);
    r.drainEvents();
    if (r.phase === "gameover") break;
    if (r.gate === "waveClear") r.continueAfterWaveClear();
    if (r.gate === "questClear") {
      r.beginItemPick(true);
      if (r.phase === "itempick") r.chooseItem(0);
    }
    if (r.gate === "trial") r.beginChess();
    if (r.phase === "chess") {
      const mv2 = r.chessValidMoves();
      if (mv2.length > 0) {
        const m = mv2[i % mv2.length];
        r.chessMoveTo(m.x, m.y, m.d);
      }
    }
    if (r.gate === "chessEnd") r.continueAfterChess();
    if (r.phase === "itempick" && !r.gate) r.chooseItem(0);
    if (r.wave >= 9) break; // through the second hunt
  }
  assert.ok(r.wave >= 5, "bot reached wave " + r.wave + " (phase=" + r.phase + ")");
  assert.ok(r.hunts >= 1, "at least one hunt completed (hunts=" + r.hunts + ")");
});