// Evidence tests for the client layer: VN machine, input mapping and the
// play scene's gate orchestration (no DOM needed: the scene defers ctx).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VnPlayer,
  introScene,
  QUEST_CLEAR_SCENE,
  pickTaunt,
  CHARS,
} from "../client/vn.ts";
import {
  mapMove,
  sampleInput,
  InputHub,
  tiltMove,
  dragMove,
  touchButtonAt,
  TOUCH_BUTTONS,
  inDragZone,
  mapPointerToLogical,
} from "../client/input.ts";
import { PlayScene } from "../client/play.ts";
import { OPTION_ROWS, optionRowRect } from "../client/render.ts";
import { EMPTY_INPUT } from "../engine/types.ts";
import { SIM } from "../engine/defs.ts";

test("VN player: typewriter, finish-then-advance, completion callback", () => {
  const vn = new VnPlayer();
  let done = false;
  const scene = introScene();
  vn.start(scene, () => {
    done = true;
  });
  assert.ok(vn.active);
  assert.equal(vn.state(), "typing");
  // a few ticks of typing
  for (let i = 0; i < 30; i++) vn.update(1 / 60);
  assert.ok(vn.visibleText().length > 0);
  assert.ok(vn.visibleText().length < scene[0].text.length, "still typing");
  // first advance completes the line
  vn.advance();
  assert.equal(vn.state(), "line");
  assert.equal(vn.visibleText(), scene[0].text);
  // walk to the end
  for (let i = 1; i < scene.length; i++) {
    vn.advance();
    assert.equal(vn.idx, i);
    vn.advance();
  }
  vn.advance();
  assert.ok(!vn.active);
  assert.ok(done, "onDone fired");
});

test("VN player: empty scene calls back immediately", () => {
  const vn = new VnPlayer();
  let done = false;
  vn.start([], () => {
    done = true;
  });
  assert.ok(!vn.active);
  assert.ok(done);
});

test("VN meta lookup falls back for unknown speakers", () => {
  const vn = new VnPlayer();
  vn.start([{ who: "nobody", pose: "neutral", text: "hi" }]);
  assert.equal(vn.meta.name, "???");
  vn.start([{ who: "mona", pose: "neutral", text: "hi" }]);
  assert.equal(vn.meta, CHARS.mona);
});

test("taunt picker is deterministic", () => {
  assert.equal(pickTaunt(0), pickTaunt(3 % 3 === 0 ? 0 : 3));
  assert.ok(pickTaunt(7).length >= 1);
});

test("input mapping: movement and fire", () => {
  assert.equal(mapMove({ arrowleft: true }), -1);
  assert.equal(mapMove({ d: true }), 1);
  assert.equal(mapMove({ a: true, d: true }), 0, "opposite keys cancel");
  assert.equal(mapMove({}), 0);
  const s = sampleInput({ " ": true, arrowright: true });
  assert.equal(s.move, 1);
  assert.equal(s.fire, true);
  assert.equal(s.bomb, false, "bomb is edge-triggered, never held");
});

test("InputHub: one-shots queue, held keys sample, queue clears", () => {
  const listeners: Record<string, (e: unknown) => void> = {};
  const fakeEl = {
    addEventListener: (t: string, fn: (e: unknown) => void) => {
      listeners[t] = fn;
    },
    removeEventListener: () => {},
  };
  const actions: string[] = [];
  const hub = new InputHub(fakeEl as unknown as Window, {
    advanceVn: () => actions.push("vn"),
    cycleWeapon: () => {},
    pause: () => actions.push("pause"),
    toggleRt: () => {},
    mute: () => {},
    restart: () => {},
    startRun: () => {},
    pickItem: () => {},
  });
  const key = (k: string, down: boolean, repeat = false) =>
    (down ? listeners.keydown : listeners.keyup)({
      key: k,
      repeat,
      preventDefault: () => {},
    });
  key(" ", true);
  key("q", true);
  key("shift", true);
  key("b", true);
  key("q", true, true); // repeat must not re-trigger
  assert.deepEqual(hub.queued, { move: 0, fire: false, bomb: true, dash: true, cycleWeapon: true });
  const f1 = hub.frame();
  assert.equal(f1.bomb, true);
  assert.equal(f1.dash, true);
  assert.equal(f1.cycleWeapon, true);
  assert.equal(f1.fire, true, "space still fires while held");
  const f2 = hub.frame();
  assert.equal(f2.bomb, false, "queue cleared after one frame");
  assert.equal(f2.fire, true);
  key(" ", false);
  assert.equal(hub.frame().fire, false);
  assert.deepEqual(actions, ["vn"], "space triggers the VN advance action");
  hub.dispose();
});

test("InputHub: touch drag steers when the keyboard is idle", () => {
  const fakeEl = { addEventListener: () => {}, removeEventListener: () => {} };
  const hub = new InputHub(fakeEl as unknown as Window, {
    advanceVn: () => {},
    cycleWeapon: () => {},
    pause: () => {},
    toggleRt: () => {},
    mute: () => {},
    restart: () => {},
    startRun: () => {},
    pickItem: () => {},
  });
  hub.touch.dragging = true;
  hub.touch.anchorX = 100;
  hub.touch.posX = 160;
  assert.equal(hub.frame().move, 1, "drag right of the anchor steers right");
  hub.touch.posX = 40;
  assert.equal(hub.frame().move, -1, "drag left of the anchor steers left");
  hub.touch.posX = 105;
  assert.equal(hub.frame().move, 0, "slop around the anchor does not steer");
  hub.touch.dragging = false;
  hub.touch.pressed.fire = true;
  assert.equal(hub.frame().fire, true, "the fire button is held-fire");
  hub.dispose();
});

test("touch controls: drag steering, button hit-testing and tilt mapping", () => {
  // tilt: deadzone, both directions, null (no sensor)
  assert.equal(tiltMove(null), 0, "no sensor reads as centered");
  assert.equal(tiltMove(0), 0);
  assert.equal(tiltMove(5), 0, "deadzone swallows small tilts");
  assert.equal(tiltMove(-5), 0);
  assert.equal(tiltMove(30), 1, "tilt right steers right");
  assert.equal(tiltMove(-9), -1, "tilt left steers left");
  // drag: slop then direction
  assert.equal(dragMove(0), 0);
  assert.equal(dragMove(5), 0, "drag slop");
  assert.equal(dragMove(40), 1);
  assert.equal(dragMove(-40), -1);
  // buttons hit-test with a generous radius; empty space hits nothing
  const fireBtn = TOUCH_BUTTONS.find((b) => b.id === "fire")!;
  const tiltBtn = TOUCH_BUTTONS.find((b) => b.id === "tilt")!;
  const hitFire = touchButtonAt(fireBtn.x, fireBtn.y);
  assert.ok(hitFire && hitFire.id === "fire");
  const hitTilt = touchButtonAt(tiltBtn.x + 5, tiltBtn.y - 5);
  assert.ok(hitTilt && hitTilt.id === "tilt", "grace radius around small buttons");
  assert.equal(touchButtonAt(10, 10), null, "empty space hits nothing");
  // drag zone: left of the button cluster, below the hud strip
  assert.ok(inDragZone(100, 300), "left half below the hud is the drag zone");
  assert.ok(!inDragZone(900, 300), "right side belongs to the buttons");
  assert.ok(!inDragZone(100, 10), "the hud strip is not the drag zone");
});

test("pointer mapping survives the 90-degree portrait rotation", () => {
  // unrotated: a rect matching the game aspect maps center->center, corner->corner
  const flat = { left: 0, top: 0, width: SIM.W, height: SIM.H, right: SIM.W, bottom: SIM.H };
  const c = mapPointerToLogical(flat, SIM.W / 2, SIM.H / 2, false);
  assert.ok(Math.abs(c.x - SIM.W / 2) < 1 && Math.abs(c.y - SIM.H / 2) < 1, "center stays center");
  const tl = mapPointerToLogical(flat, 0, 0, false);
  assert.ok(Math.abs(tl.x) < 1 && Math.abs(tl.y) < 1, "top-left corner");
  // letterboxed rect (bigger than the aspect): center still maps to center
  const big = { left: 0, top: 0, width: SIM.W * 2, height: SIM.H * 2, right: SIM.W * 2, bottom: SIM.H * 2 };
  const bc = mapPointerToLogical(big, SIM.W, SIM.H, false);
  assert.ok(Math.abs(bc.x - SIM.W / 2) < 1 && Math.abs(bc.y - SIM.H / 2) < 1, "letterbox offsets are removed");
  // rotated: the element bbox is swapped (tall); rotate(-90deg) puts game +x
  // toward screen-up and game +y toward screen-right.
  const rot = { left: 0, top: 0, width: SIM.H, height: SIM.W, right: SIM.H, bottom: SIM.W };
  const rc = mapPointerToLogical(rot, SIM.H / 2, SIM.W / 2, true);
  assert.ok(Math.abs(rc.x - SIM.W / 2) < 1 && Math.abs(rc.y - SIM.H / 2) < 1, "rotated center stays center");
  const rbl = mapPointerToLogical(rot, 0, SIM.W, true);
  assert.ok(Math.abs(rbl.x) < 1 && Math.abs(rbl.y) < 1, "bottom-left of the rotated canvas is game top-left");
  // screen-right (clientX+) moves along game-y, NOT game-x:
  const a = mapPointerToLogical(rot, 10, SIM.W / 2, true);
  const b = mapPointerToLogical(rot, 200, SIM.W / 2, true);
  assert.ok(Math.abs(b.x - a.x) < 1, "screen-right does not change game-x");
  assert.ok(Math.abs(b.y - a.y) > 1, "screen-right changes game-y");
  // screen-up (small clientY) steers game-right, matching the perceived
  // orientation of the rotated view:
  const up = mapPointerToLogical(rot, SIM.H / 2, 10, true);
  const down = mapPointerToLogical(rot, SIM.H / 2, SIM.W - 10, true);
  assert.ok(up.x > down.x, "dragging toward screen-up moves the ship toward game-right");
});

test("options menu: opens, cycles prefs, freezes the sim and closes", () => {
  const fakeCanvas = {} as HTMLCanvasElement;
  const scene = new PlayScene({ canvas: fakeCanvas, seed: 7 });
  const priv = scene as unknown as {
    toggleOptions(): void;
    menuKey(k: string): void;
    run: { tick: number };
  };
  let st = scene.inspect() as {
    mode: string;
    options: { open: boolean; sel: number; controls: string; rotation: string };
  };
  assert.equal(st.mode, "menu");
  assert.equal(st.options.open, false);
  priv.toggleOptions();
  st = scene.inspect() as { mode: string; options: { open: boolean; sel: number } };
  assert.equal(st.mode, "options", "menu opens as its own mode");
  assert.equal(st.options.open, true);
  // navigate down to ROTATION and activate: auto -> on
  priv.menuKey("arrowdown");
  st = scene.inspect() as { options: { sel: number } };
  assert.equal(st.options.sel, 1);
  priv.menuKey("enter");
  st = scene.inspect() as { options: { rotation: string } };
  assert.equal(st.options.rotation, "on");
  // back up to CONTROLS and activate with space: auto -> touch
  priv.menuKey("arrowup");
  priv.menuKey(" ");
  st = scene.inspect() as { options: { controls: string; rotation: string } };
  assert.equal(st.options.controls, "touch");
  // the sim (and VN) freeze while the menu is open
  const t0 = priv.run.tick;
  scene.update(1 / 60);
  scene.update(1 / 60);
  assert.equal(priv.run.tick, t0, "sim frozen while options open");
  // escape closes and restores the previous mode
  priv.menuKey("escape");
  st = scene.inspect() as { mode: string; options: { open: boolean } };
  assert.equal(st.mode, "menu");
  assert.equal(st.options.open, false);
});

test("options menu: rows are click-activatable (sound toggle)", () => {
  const fakeCanvas = {} as HTMLCanvasElement;
  const scene = new PlayScene({ canvas: fakeCanvas, seed: 8 });
  const priv = scene as unknown as { toggleOptions(): void; sfx: { muted: boolean } };
  priv.toggleOptions();
  const idx = OPTION_ROWS.findIndex((r) => r.id === "sound");
  const r = optionRowRect(idx);
  scene.pointer(r.x + r.w / 2, r.y + r.h / 2);
  assert.equal(priv.sfx.muted, true, "clicking SOUND mutes");
  scene.pointer(r.x + r.w / 2, r.y + r.h / 2);
  assert.equal(priv.sfx.muted, false, "clicking again unmutes");
  // a click outside every row does nothing
  scene.pointer(10, 10);
  assert.equal(priv.sfx.muted, false);
});

test("PlayScene: intro VN gates the run, then the sim advances", () => {
  const fakeCanvas = {} as HTMLCanvasElement;
  const scene = new PlayScene({ canvas: fakeCanvas, seed: 99 });
  scene.startRun();
  const snap = scene.inspect() as { mode: string; vn: boolean };
  assert.equal(snap.mode, "vn");
  assert.equal(snap.vn, true);
  // drive: advance dialogue whenever a line is fully typed
  let ticks = 0;
  while (scene.inspect() && ticks < 2000) {
    const st = scene.inspect() as { mode: string; vn: boolean; phase: string };
    if (st.vn) {
      scene.update(1 / 60);
      // reach into the VN player via advance-on-line-complete
      const vnState = (scene as unknown as { vn: VnPlayer }).vn;
      if (vnState.state() === "line") scene.advance();
    } else {
      scene.update(1 / 60, EMPTY_INPUT as never);
    }
    ticks++;
    const st2 = scene.inspect() as { phase: string };
    if (st2.phase === "playing" && ticks > 300) break;
  }
  const st = scene.inspect() as { mode: string; phase: string; wave: number };
  assert.equal(st.phase, "playing", "sim runs after the intro VN");
  assert.equal(st.mode, "play");
  assert.ok(st.wave >= 1);
});

test("quest-clear VN never restarts over the item pick", () => {
  const fakeCanvas = {} as HTMLCanvasElement;
  const scene = new PlayScene({ canvas: fakeCanvas, seed: 55 });
  scene.startRun();
  // drive the VN machine to the end of whatever scene is active
  const skipVn = (): void => {
    let guard = 0;
    while ((scene.inspect() as { vn: boolean }).vn && guard++ < 3000) {
      scene.update(1 / 60);
      const vn = (scene as unknown as { vn: VnPlayer }).vn;
      if (vn.state() === "line") scene.advance();
    }
  };
  skipVn(); // intro
  const run = (scene as unknown as { run: import("../engine/sim.ts").Run }).run;
  run.ship.hp = 99; // test pilot: the hunt briefing must not kill us
  run.wave = 3;
  run.blocks = [];
  run.phase = "playing";
  run.gate = null;
  run.nextWave(); // wave 4 hunt
  for (const b of run.blocks.filter((b) => b.isPart)) run.damageBlock(b, 9999);
  // 0.9s reward beat, then the gate (briefing VN in between gets skipped)
  let guard = 0;
  while ((scene.inspect() as { gate?: string }).gate !== "questClear" && guard++ < 4000) {
    run.ship.hp = 99;
    scene.update(1 / 60);
    skipVn();
  }
  assert.equal((scene.inspect() as { gate?: string }).gate, "questClear");
  scene.update(1 / 60); // next tick: handleGate starts the quest-clear VN
  skipVn(); // ...and it runs to its last line
  assert.equal((scene.inspect() as { phase: string }).phase, "itempick");
  // regression window: with the pick open the VN must not restart on top
  for (let i = 0; i < 300; i++) {
    scene.update(1 / 60);
    const st = scene.inspect() as { vn: boolean; phase: string };
    assert.ok(!st.vn, "the quest-clear VN restarted over the item pick");
    assert.equal(st.phase, "itempick");
  }
  // and the pick still resolves into the trial gate
  run.chooseItem(0);
  scene.update(1 / 60);
  assert.equal((scene.inspect() as { gate?: string }).gate, "trial");
});

test("PlayScene: long scripted session raises no exceptions and progresses", () => {
  const fakeCanvas = {} as HTMLCanvasElement;
  const scene = new PlayScene({ canvas: fakeCanvas, seed: 1234 });
  scene.startRun();
  // scripted harness: the test pilot is immortal; we are testing the
  // orchestration (gates, VNs, item picks, chess), not dodging skill.
  const run = (scene as unknown as { run: import("../engine/sim.ts").Run }).run;
  let maxWave = 0;
  let sawItemPick = false;
  let sawChess = false;
  for (let i = 0; i < 20000; i++) {
    run.ship.hp = 99;
    const st = scene.inspect() as { vn: boolean; phase: string; wave: number };
    if (st.phase === "gameover") break;
    if (st.vn) {
      scene.update(1 / 60);
      const vn = (scene as unknown as { vn: VnPlayer }).vn;
      if (vn.state() === "line") scene.advance();
    } else if (st.phase === "itempick") {
      sawItemPick = true;
      run.chooseItem(0);
      scene.update(1 / 60); // let the scene turn the trial gate into its VN
    } else if (st.phase === "chess") {
      sawChess = true;
      const mv = run.chessValidMoves();
      if (mv.length > 0) run.chessMoveTo(mv[i % mv.length].x, mv[i % mv.length].y, mv[i % mv.length].d);
      scene.update(1 / 60); // let the scene process chessEnd gates
    } else {
      // test pilot: steer toward the nearest living block and hold fire,
      // so every column actually gets visited (a monotonic sweep crosses
      // each bullet-lane for only ~10 ticks and would starve the damage).
      const blocks = run.blocks.filter((b) => b.hp > 0);
      let mv: -1 | 0 | 1 = 0;
      if (blocks.length > 0) {
        let tx = blocks[0].x + blocks[0].w / 2;
        let bd = Infinity;
        for (const b of blocks) {
          const d = Math.abs(b.x + b.w / 2 - run.ship.x);
          if (d < bd) {
            bd = d;
            tx = b.x + b.w / 2;
          }
        }
        if (tx > run.ship.x + 8) mv = 1;
        else if (tx < run.ship.x - 8) mv = -1;
      }
      scene.scriptedInput = { move: mv, fire: true, bomb: false, dash: false, cycleWeapon: false };
      scene.update(1 / 60);
    }
    const st2 = scene.inspect() as { wave: number };
    maxWave = Math.max(maxWave, st2.wave);
    if (maxWave >= 5 && sawItemPick && sawChess) break;
  }
  assert.ok(maxWave >= 5, "session progressed through hunts (maxWave=" + maxWave + ")");
  assert.ok(sawItemPick, "item-pick phase was reached and resolved");
  assert.ok(sawChess, "the 4D lattice trial was reached and played");
});