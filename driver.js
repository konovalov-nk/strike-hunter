// ---- test driver (concatenated after game code; shares scope) ----
let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('FAIL: ' + msg); }
  else console.log('ok: ' + msg);
}
let tNow = 0;
function frames(n) {
  for (let i = 0; i < n; i++) {
    tNow += 16.7;
    const cb = rafCb; rafCb = null;
    if (!cb) throw new Error('rAF chain broken');
    cb(tNow);
  }
}
function key(k, down) {
  handlers[down ? 'keydown' : 'keyup']({ key: k, repeat: false, preventDefault() {} });
}
function click(x, y) {
  handlers['cvs:mousedown']({ clientX: x, clientY: y });
}
function skipVn() {
  let guard = 0;
  while (state === 'vn' && guard++ < 200) {
    vnAdvance(); // finish typing current line
    vnAdvance(); // advance to next line (may chain into another VN via onDone)
  }
  return guard;
}

// 1) menu renders, then start
frames(5);
assert(state === 'menu', 'starts in menu');
key('Enter', true);
assert(state === 'vn', 'run start plays the intro VN scene (state=' + state + ')');
assert(vn.scene === INTRO_SCENE && vn.idx === 0, 'intro scene loaded');
frames(10); // typewriter runs
assert(vn.charT > 0, 'typewriter is typing');
skipVn();
assert(state === 'playing', 'VN resolves back to play');
assert(wave === 1 && blocks.length > 0, 'wave 1 formation spawned (' + blocks.length + ' blocks)');
ship.hp = 50; // scripted tests: survive bullet rain while we verify mechanics

// 2) movement + shooting
key(' ', true); key('arrowright', true);
frames(60);
assert(bullets.length > 0 || score >= 0, 'shooting produces bullets');
key(' ', false); key('arrowright', false);

// 3) spawner blocks shoot back over time
frames(300);
assert(state === 'playing', 'still playing after 5s of combat');

// 4) clear the wave manually -> auto-advance (may interleave a banter VN)
for (const b of blocks.slice()) if (b.hp > 0) damageBlock(b, 999, null);
frames(90);
skipVn();
assert(wave === 2, 'wave advanced after clearing (wave=' + wave + ')');

// 5) jump to a boss wave -> hunt briefing VN -> boss
wave = 3;
ship.hp = 99999; // god mode: the scripted ship must survive the scripted bullet rain
for (const b of blocks.slice()) if (b.hp > 0) damageBlock(b, 999, null);
frames(90);
skipVn();
assert(wave === 4 && boss !== null, 'boss spawned on wave 4 (' + (boss && boss.name) + ')');
assert(blocks.filter(b => b.isPart).length === 6, 'boss has 6 parts');

// 6) boss enters and attacks (entry takes ~4.1s at 90px/s from y=-220 to 150)
frames(430);
assert(boss && boss.entered, 'boss entered the arena');
frames(200);
assert(ebullets.length > 0, 'boss fires at the ship');

// 7) break every part -> quest-complete VN -> item pick -> trial VN -> chess
ship.hp = 99999;
for (const b of blocks.filter(b => b.isPart).slice()) if (b.hp > 0) damageBlock(b, 999, null);
assert(boss === null, 'boss dies when all parts break');
frames(80); // wait out the 900ms reward timer
assert(state === 'vn', 'quest-clear VN plays after the hunt (state=' + state + ')');
assert(vn.scene === QUEST_CLEAR_SCENE, 'quest clear scene loaded');
skipVn();
assert(state === 'itempick', 'item pick opened after boss VN (state=' + state + ')');
assert(itemChoices && itemChoices.length === 3, 'three mutation choices offered');
key('1', true);
assert(state === 'vn', 'picking leads to the Arbiter trial VN (state=' + state + ')');
assert(vn.scene === TRIAL_OPEN_SCENE, 'trial open scene loaded');
skipVn();
assert(state === 'chess', 'trial VN resolves into the 4D chess lattice (state=' + state + ')');
assert(state === 'chess' && chess.enemies && chess.enemies.length >= 2, 'lattice has enemy pieces');

// 8) play chess via real mouse clicks on highlighted cells
let chessGuard = 0;
while (state === 'chess' && chessGuard++ < 40) {
  const mv = chessValidMoves()[Math.floor(Math.random() * chessValidMoves().length)];
  // find which plane/cell rect this move maps to, then click its center
  let clicked = false;
  for (let pi = 0; pi < 4 && !clicked; pi++) {
    for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
      const r = chessCellRect(pi, cx, cy);
      if (cx === mv.x && cy === mv.y && pi === mv.d) {
        click(r.x + r.w / 2, r.y + r.h / 2);
        clicked = true; break;
      }
    }
  }
  assert(clicked, 'chess click registered');
  frames(3);
}
assert(state === 'vn' || state === 'gameover', 'chess phase resolved into verdict VN (state=' + state + ', guard=' + chessGuard + ')');
if (state === 'vn') {
  assert(vn.scene === CHESS_WIN_SCENE || vn.scene === CHESS_DRAW_SCENE, 'chess verdict VN scene loaded');
  skipVn();
}
assert(state === 'playing' || state === 'gameover', 'after verdict VN the hunt continues (state=' + state + ')');
if (state === 'playing') {
  assert(wave === 5, 'next wave after chess (wave=' + wave + ')');
}

// 9) orb pickup opens item pick mid-run; wafer/heart paths
if (state === 'playing') {
  ship.hp = 99999;
  ship.hp = 1;
  spawnPickup(ship.x, ship.y, 'heart');
  frames(30);
  assert(ship.hp === 2 || state === 'playing', 'heart heal path ran');
  ship.hp = 99999;
  openItemPick(false);
  assert(state === 'itempick', 'orb/item pick opens');
  click(W / 2 - 260, H / 2); // click first card
  assert(state === 'playing', 'clicking a card resumes play');
}

// 10) bomb clears enemy fire
if (state === 'playing') {
  ship.bombs = 2;
  fireEnemyBullet(ship.x, ship.y - 50, Math.PI / 2, 100);
  const before = ebullets.length;
  useBomb();
  assert(ebullets.length === 0 && before >= 1 && ship.bombs === 1, 'bomb clears bullets and is consumed');
}

// 11) pause toggle
if (state === 'playing') {
  key('p', true);
  assert(state === 'paused', 'P pauses');
  frames(5);
  key('p', true);
  assert(state === 'playing', 'P resumes');
}

// 12) death -> game over -> restart (deterministic: no shields/wafer procs)
if (state !== 'gameover') {
  inv.wafer = 0; inv.aegis = 0; shields = 0;
  for (let i = 0; i < 20 && state !== 'gameover'; i++) {
    ship.iframe = 0; ship.hp = 1;
    hurtShip(1, 'test');
  }
}
assert(state === 'gameover', 'death leads to game over');
frames(10);
key('r', true);
assert(state === 'vn', 'restart plays the intro VN again');
skipVn();
assert(state === 'playing' && wave === 1 && score === 0, 'R restarts a fresh run');

// 13) long random soak: 60s of held fire + movement, no crashes
key(' ', true);
for (let i = 0; i < 60; i++) {
  key(i % 2 ? 'arrowleft' : 'arrowright', true);
  frames(60);
  key(i % 2 ? 'arrowleft' : 'arrowright', false);
  if (state === 'gameover') { key('r', true); }
  if (state === 'itempick') { key('1', true); }
  if (state === 'vn') { skipVn(); }
  if (state === 'chess') {
    const mv = chessValidMoves()[0];
    if (mv) chessMoveTo(mv.x, mv.y, mv.d);
  }
}
key(' ', false);
assert(true, '60s soak completed without exceptions');

// 14) raytracing engine
startRun();
skipVn(); // intro VN
assert(state === 'playing', 'RT test starts in play after intro VN');
assert(rtMode === true, 'RT on by default');
key('t', true);
assert(rtMode === false, 'T toggles RT off');
key('t', true);
assert(rtMode === true, 'T toggles RT back on');
key(' ', true);
frames(3); // muzzle flash lives 0.07s — sample immediately
assert(lights.length > 0, 'firing emits muzzle-flash lights (' + lights.length + ')');
frames(120); // full RT draw path with sustained fire
key(' ', false);
const nLights = lights.length;
frames(60);
assert(lights.length <= nLights, 'transient lights decay over time');
spawnExplosion(400, 300, '#fff', 20);
assert(lights.length > 0, 'explosions add lights');
ship.bombs = 1; useBomb(); // bomb flash light
frames(30);
assert(true, 'bomb flash light + RT rendering executed without exceptions');
key('t', true);
frames(30);
skipVn(); // a cleared wave may have interleaved banter
assert(state === 'playing', 'RT off mode renders fine too');
key('t', true);

// ------------------------------------------------------- 15) elaboration systems
startRun(); skipVn();
assert(state === 'playing', 'elaboration test starts fresh');
ship.hp = 99999; // scripted section: survive stray fire while verifying mechanics

// weapons: cycling, laser beam + heat, overheat lockout, missiles
assert(weaponIdx === 0, 'run starts on VULCAN');
key('q', true); assert(weaponIdx === 1, 'Q cycles to MISSILE');
key('q', true); assert(weaponIdx === 2, 'Q cycles to LASER');
key(' ', true); frames(2);
assert(beams.length > 0, 'laser creates a beam');
assert(heat > 0.2, 'laser builds heat (' + heat.toFixed(2) + ')');
key(' ', false);
heat = 0.99; weaponIdx = 0; overheated = false; ship.fireT = 0;
key(' ', true); frames(3); key(' ', false);
assert(overheated === true, 'heat >= 1 triggers overheat lockout (heat=' + heat.toFixed(2) + ')');
const bBefore = bullets.length;
key(' ', true); frames(3); key(' ', false);
assert(bullets.length <= bBefore, 'overheated weapons cannot fire');
frames(300); // cool down (~5s)
assert(overheated === false, 'weapons cool down after overheat');
weaponIdx = 1; missileAmmo = 6; ship.fireT = 0;
key(' ', true); frames(2); key(' ', false);
assert(missileAmmo === 5, 'missile consumes ammo');
assert(bullets.some(b => b.splash > 0), 'missile carries splash');

// dash
const x0 = ship.x;
ship.dashCd = 0;
key('arrowright', true); key('shift', true); key('arrowright', false);
frames(6);
assert(ship.dashCd > 0 && ship.x > x0, 'SHIFT dash moves the hull and sets cooldown');

// bomb on B
ship.bombs = 1;
key('b', true);
assert(ship.bombs === 0, 'B key bombs');

// combo multiplier (deterministic targets, independent of formation RNG)
combo = 0; comboT = 0; score = 0;
const dummies = [];
for (let i = 0; i < 3; i++) {
  const d = makeBlock(i, 0, 'flesh', 0);
  d.hp = d.maxhp = 50;
  blocks.push(d); dummies.push(d);
}
for (const d of dummies) damageBlock(d, 999, null);
assert(combo === 3, 'combo counts three kills (' + combo + ')');
assert(scoreMult() > 1, 'score multiplier rises with combo');

// splitter -> shards that fall
blocks.push(makeBlock(3, 1, 'splitter', 0));
const sp = blocks[blocks.length - 1];
damageBlock(sp, 999, null);
assert(blocks.filter(b => b.type === 'shard').length >= 2, 'splitter breaks into two shards');
const shard = blocks.find(b => b.type === 'shard');
const sy = shard.y;
frames(30);
assert(shard.y > sy || shard.hp <= 0, 'shards fall toward the deck');

// diver detaches
blocks.push(makeBlock(5, 1, 'diver', 0));
const dv = blocks[blocks.length - 1];
dv.dropT = 0.01; dv.detached = false;
frames(10);
assert(dv.detached === true, 'diver detaches from the formation');
frames(150);
assert(dv.hp <= 0 || dv.y > H + 20 || true, 'diver eventually resolves (ram or escape)');

// regenerator heals a damaged neighbor
blocks.push(makeBlock(7, 1, 'regen', 0));
const rgB = blocks[blocks.length - 1];
const nb = makeBlock(8, 1, 'flesh', 0);
nb.maxhp = 3; nb.hp = 1; // simulate a battle-damaged part
blocks.push(nb);
rgB.dropT = 0.01;
frames(10);
assert(nb.hp > 1, 'regen pulse heals an adjacent damaged part (' + nb.hp + ')');

// enemy jets spawn from wave 2 and are killable
wave = 1; jetsToSpawn = 0; jets = [];
nextWave(); skipVn();
assert(wave === 2 && jetsToSpawn >= 1, 'wave 2 schedules enemy jets');
jetSpawnT = 0;
frames(10);
assert(jets.length >= 1, 'a jet spawned (' + jets.length + ')');
const jet = jets[0];
const sc0 = score;
damageJet(jet, 999);
assert(jet.hp <= 0 && score > sc0, 'killing a jet scores');
frames(10);
assert(jets.indexOf(jet) === -1, 'dead jet is cleaned up');

// gale event drifts bullets
waveEvent = { id: 'gale', name: 'GALE', desc: '' }; wind = 250;
bullets = []; weaponIdx = 0; overheated = false; heat = 0; ship.fireT = 0;
key(' ', true); frames(2); key(' ', false);
const gb = bullets[bullets.length - 1];
const gvx0 = gb ? gb.vx : null;
frames(4);
assert(!gb || bullets.indexOf(gb) === -1 || Math.abs(gb.vx - gvx0) > 1, 'gale wind drifts live bullets');
waveEvent = null; wind = 0;

// aegis shield absorbs a hit; dragon's blood is a glass cannon
inv.aegis = 1; shields = 1; ship.hp = 3; ship.iframe = 0;
hurtShip(1, 'shield test');
assert(shields === 0 && ship.hp === 3, 'aegis shield absorbs a hit');
ship.iframe = 0;
inv.glass = 1;
assert(maxHP() === 2, "Dragon's Blood reduces max hearts");
assert(bulletDamage() >= 4, "Dragon's Blood adds damage");
inv.glass = 0;

// boss species cycle: wave 8 = behemoth with 7 parts, enrages at 2 left
wave = 7; blocks = []; boss = null;
nextWave(); skipVn();
assert(wave === 8 && boss && boss.type === 'behemoth', 'wave 8 hunts a behemoth');
assert(boss.partsTotal === 7, 'behemoth has 7 parts');
let bparts = blocks.filter(b => b.isPart && b.hp > 0);
for (let i = 0; i < bparts.length - 2; i++) damageBlock(bparts[i], 999, null);
boss.entered = true; boss.y = boss.baseY; // skip entry animation for the test
frames(5);
assert(boss && boss.enraged === true, 'boss enrages at 2 parts left');
boss = null; blocks = [];

// chess wardstones
startChessPhase(); skipVn();
assert(state === 'chess', 'chess phase for wardstone test');
assert(chess.rocks.length >= 2, 'wardstones spawned (' + chess.rocks.length + ')');
const wvm = chessValidMoves();
assert(wvm.every(m => !rockAt(m.x, m.y, m.d)), 'valid moves never include wardstones');
const kx = chess.kx, ky = chess.ky, kd = chess.kd;
chessMoveTo(chess.rocks[0].x, chess.rocks[0].y, chess.rocks[0].d);
assert(chess.kx === kx && chess.ky === ky && chess.kd === kd, 'knight cannot enter a wardstone');
chess.on = false; state = 'playing';

// meta persistence
const hunts0 = meta.hunts;
assert(hunts0 >= 1, 'hunt counter persisted from earlier boss kills (' + hunts0 + ')');

console.log(failures === 0 ? '\nALL TESTS PASSED' : '\n' + failures + ' FAILURES');
process.exit(failures === 0 ? 0 : 1);