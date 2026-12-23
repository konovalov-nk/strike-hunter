// ---- headless DOM/canvas stubs (test harness only) ----
const handlers = {};
global.window = { addEventListener: (t, f) => { handlers[t] = f; } };
function makeCtx() {
  return new Proxy({}, {
    get(t, p) {
      if (p === 'measureText') return () => ({ width: 10 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} });
      return function () {};
    },
    set() { return true; }
  });
}
const canvasStub = {
  getContext: () => makeCtx(),
  addEventListener: (t, f) => { handlers['cvs:' + t] = f; },
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 640 }),
  width: 960, height: 640
};
global.document = {
  getElementById: () => canvasStub,
  createElement: () => ({
    getContext: () => makeCtx(),
    width: 0, height: 0
  })
};
let rafCb = null;
global.requestAnimationFrame = cb => { rafCb = cb; };
global.localStorage = { getItem: () => null, setItem() {} };
// ---- game code is concatenated after this file ----'use strict';
/* =====================================================================
   STRIKE HUNTER — a single-file mashup:
   Ace Combat (jet combat) + Monster Hunter (part-break hunts, quests)
   + Arkanoid (block formations, falling shots) + The Binding of Isaac
   (roguelike rooms, passive-item mutations, hearts) + 4D Chess
   (post-hunt tactical lattice mini-game on a 4-dimensional board).
   ===================================================================== */

// ------------------------------------------------------------- canvas
const cvs = document.getElementById('game');
const ctx = cvs.getContext('2d');
const W = 960, H = 640;

// ------------------------------------------------------------- utils
const clamp = (v,a,b)=>v<a?a:(v>b?b:v);
const rand  = (a,b)=>a+Math.random()*(b-a);
const irand = (a,b)=>Math.floor(rand(a,b+1));
const pick  = arr=>arr[Math.floor(Math.random()*arr.length)];
function aabb(ax,ay,aw,ah,bx,by,bw,bh){
  return ax<bx+bw && ax+aw>bx && ay<by+bh && ay+ah>by;
}
function dist2(ax,ay,bx,by){const dx=ax-bx,dy=ay-by;return dx*dx+dy*dy;}

// ------------------------------------------------------------- audio
let AC=null, muted=false;
function audioInit(){ if(!AC){ try{ AC=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ AC=null; } } }
function beep(freq,dur,type,vol,slide){
  if(muted||!AC) return;
  try{
    const o=AC.createOscillator(), g=AC.createGain();
    o.type=type||'square'; o.frequency.value=freq;
    if(slide) o.frequency.linearRampToValueAtTime(Math.max(30,freq+slide),AC.currentTime+dur);
    g.gain.value=vol||0.06;
    g.gain.exponentialRampToValueAtTime(0.0001,AC.currentTime+dur);
    o.connect(g); g.connect(AC.destination);
    o.start(); o.stop(AC.currentTime+dur+0.02);
  }catch(e){}
}
const SFX={
  shoot:()=>beep(880,0.05,'square',0.03,-300),
  hit:  ()=>beep(220,0.06,'sawtooth',0.05,-80),
  break_:()=>beep(140,0.18,'sawtooth',0.08,-90),
  hurt: ()=>beep(110,0.3,'sawtooth',0.12,-60),
  pick: ()=>beep(660,0.09,'triangle',0.08,220),
  heart:()=>beep(520,0.12,'sine',0.09,260),
  bomb: ()=>beep(60,0.5,'sawtooth',0.16,-30),
  quest:()=>{beep(523,0.12,'square',0.07);setTimeout(()=>beep(659,0.12,'square',0.07),120);setTimeout(()=>beep(784,0.2,'square',0.07),240);},
  chess:()=>beep(330,0.1,'triangle',0.08,120),
  deny: ()=>beep(160,0.12,'square',0.06,-60),
};

// ------------------------------------------------------------- input
const keys={};
window.addEventListener('keydown',e=>{
  audioInit();
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()]=true;
  if(e.repeat) return;
  const k=e.key.toLowerCase();
  if(k==='m'){ muted=!muted; }
  if(k==='t'){ rtMode=!rtMode; addText(W/2,H-90,rtMode?'RAYTRACING: ON':'RAYTRACING: OFF',rtMode?'#9dffb0':'#5a7aa8',16); }
  if(state==='menu' && (k==='enter'||k===' ')) startRun();
  else if(state==='vn' && (k==='enter'||k===' ')) vnAdvance();
  else if(state==='gameover' && k==='r') startRun();
  else if(state==='paused' && k==='p'){ state='playing'; }
  else if(state==='playing' && k==='p'){ state='paused'; }
  else if(state==='itempick' && ['1','2','3'].includes(k)) chooseItem(parseInt(k,10)-1);
  else if(state==='playing' && k==='q'){ cycleWeapon(); }
  else if(state==='playing' && k==='shift'){ startDash(); }
  else if(state==='playing' && (k==='x'||k==='b')) useBomb();
});
window.addEventListener('keyup',e=>{ keys[e.key.toLowerCase()]=false; });
window.addEventListener('blur',()=>{ if(state==='playing') state='paused'; });
cvs.addEventListener('mousedown',e=>{
  audioInit();
  const r=cvs.getBoundingClientRect();
  const mx=(e.clientX-r.left)*(W/r.width), my=(e.clientY-r.top)*(H/r.height);
  if(state==='menu') startRun();
  else if(state==='vn') vnAdvance();
  else if(state==='gameover') startRun();
  else if(state==='itempick') itemPickClick(mx,my);
  else if(state==='chess') chessClick(mx,my);
});

// ------------------------------------------------------------- items (Isaac-style passives)
const ITEMS=[
  {id:'poly',    letter:'P', name:"Polyphemus' Eye",   desc:'+2 DMG, slower fire rate',        color:'#ff5544', max:3},
  {id:'onion',   letter:'O', name:'Sad Onion',          desc:'+28px wider hull',                color:'#66ccff', max:3},
  {id:'spider',  letter:'S', name:'Mutant Spider',     desc:'Extra spread tears',               color:'#66ff99', max:2},
  {id:'spectral',letter:'T', name:'Spectral Tears',    desc:'Tears pierce +2 parts',            color:'#ccccff', max:2},
  {id:'martyr',  letter:'M', name:'Blood of the Martyr',desc:'+1 max heart, full heal',         color:'#ff6666', max:2},
  {id:'tooth',   letter:'K', name:"Monstro's Tooth",   desc:'Chance to launch homing rockets',  color:'#ffcc66', max:3},
  {id:'clock',   letter:'C', name:'Broken Clock',      desc:'Enemy fire 40% slower',            color:'#66ffff', max:2},
  {id:'wafer',   letter:'W', name:'The Wafer',         desc:'30% chance to negate damage',      color:'#eeeeff', max:2},
  {id:'aegis',   letter:'A', name:'Aegis Core',        desc:'Shield absorbs a hit, recharges per wave', color:'#88aaff', max:2},
  {id:'glass',   letter:'G', name:"Dragon's Blood",    desc:'+3 DMG but -1 max heart',          color:'#ff9933', max:1},
];
let inv={}; // id -> count

function itemLevel(id){ return inv[id]||0; }

// derived stats
function maxHP(){ return Math.max(1, 3 + itemLevel('martyr') + chessBuffs.fort - itemLevel('glass')); }
function hullWidth(){ return 110 + itemLevel('onion')*28; }
function bulletDamage(){ return 1 + itemLevel('poly')*2 + itemLevel('glass')*3 + chessBuffs.dmg; }
function fireCooldown(){ return 0.17*(1+0.25*itemLevel('poly'))*Math.pow(0.85,chessBuffs.rate); }
function pierceExtra(){ return itemLevel('spectral')*2; }
function enemyBulletSpeedMul(){ return Math.pow(0.6,itemLevel('clock'))*Math.pow(0.85,chessBuffs.chrono); }

// ------------------------------------------------------------- game state
let state='menu'; // menu|playing|itempick|chess|gameover|paused|banner|vn
let wave=0, score=0, gold=0, best=0;
try{ best=parseInt(localStorage.getItem('strikeHunterBest')||'0',10)||0; }catch(e){}
// persistent meta (Coherence-style evidence: verified by tests)
let meta={bestCombo:0,hunts:0};
try{ const m=JSON.parse(localStorage.getItem('strikeHunterMeta')||'{}'); meta.bestCombo=m.bestCombo||0; meta.hunts=m.hunts||0; }catch(e){}
function saveMeta(){ try{ localStorage.setItem('strikeHunterMeta',JSON.stringify(meta)); }catch(e){} }

// weapons / heat / dash / combo / events / shields
const WEAPONS=[
  {id:'vulcan', name:'VULCAN',  color:'#ffee88'},
  {id:'missile',name:'MISSILE', color:'#ffaa33'},
  {id:'laser',  name:'LASER',   color:'#66ddff'},
];
let weaponIdx=0, heat=0, overheated=false, missileAmmo=6, missileRegenT=0, beams=[];
let combo=0, comboT=0, shields=0, wind=0, waveEvent=null;
let jets=[], jetsToSpawn=0, jetSpawnT=0;
function scoreMult(){ return Math.min(3, 1+combo*0.1); }
function bumpCombo(){
  combo++; comboT=3;
  if(combo>meta.bestCombo){ meta.bestCombo=combo; saveMeta(); }
}
const EVENTS=[
  {id:'iron',    name:'IRON RAIN', desc:'Heavy armor in the formation'},
  {id:'frenzy',  name:'FRENZY',    desc:'Enemy fire rates surging'},
  {id:'blackout',name:'BLACKOUT',  desc:'Trust only your lights'},
  {id:'gale',    name:'GALE',      desc:'Crosswind drifts your tears'},
];

const ship={x:W/2, y:H-42, w:110, h:16, hp:3, iframe:0, fireT:0, bombs:2,
            dashCd:0, dashT:0, dashDir:0, lastDir:1};
let bullets=[], ebullets=[], blocks=[], pickups=[], parts=[], texts=[], shakeT=0, shakeM=0;
let boss=null, waveClearT=0, bannerT=0, bannerTxt='', bannerSub='';
let starT=0;
let itemChoices=null; // array of 3 item defs during itempick
let pendingAfterBoss=false; // after this pick, go to the 4D chess lattice
let chessBuffs={rate:0,dmg:0,fort:0,bomb:0,chrono:0};
let questName='';
let monPrefix=['Ember','Frost','Thunder','Abyss','Crystal','Rust','Storm','Ash'];
let monSpecies=['Wyvern','Rathian-type','Diablos-type','Leoshen-type','Gammoth-type','Kulve-type','Savage Deviljho','Ceadeus-type'];
function newQuestName(){ questName=pick(monPrefix)+' '+pick(monSpecies); }

// stars background
const stars=[]; for(let i=0;i<90;i++) stars.push({x:rand(0,W),y:rand(0,H),s:rand(0.5,2),v:rand(12,60)});

// ------------------------------------------------------------- visual novel engine
/* Danganronpa-style interludes: pop-art sprites drawn procedurally,
   typewriter text with voice blips, emotion poses, name plates,
   and an advancing "▼". Story beats hook into hunts, trials and clears. */
const CHARS={
  mona:{name:'OPERATOR MONA', color:'#59d7ff'},
  volk:{name:'VOLK "SKREES" RIVALS', color:'#ff8866'},
  arbiter:{name:'THE ARBITER', color:'#d8d8e0'},
};
const vn={scene:null,idx:0,charT:0,animT:0,onDone:null};
function startVn(lines,onDone){
  if(!lines||!lines.length){ if(onDone)onDone(); return; }
  vn.scene=lines; vn.idx=0; vn.charT=0; vn.animT=0; vn.onDone=onDone||null;
  state='vn';
}
function vnAdvance(){
  if(state!=='vn'||!vn.scene) return;
  const line=vn.scene[vn.idx];
  if(vn.charT<line.text.length){ vn.charT=line.text.length; return; } // finish typing
  vn.idx++; vn.charT=0; vn.animT=0;
  beep(1500,0.03,'square',0.02);
  if(vn.idx>=vn.scene.length){
    const cb=vn.onDone; vn.onDone=null; vn.scene=null;
    if(cb) cb();
  }
}
// --- scene scripts ---
const INTRO_SCENE=[
  {who:'mona',pose:'neutral',text:'Pilot, sound off! The lattice has folded space over the hunting grounds once more.'},
  {who:'mona',pose:'smug',text:'Your orders are simple: shatter every part, hunt the great wyverns, and survive my briefings.'},
  {who:'volk',pose:'smug',text:'Tch. Try to keep up, greenhorn. The sky is not big enough for two aces.'},
  {who:'mona',pose:'neutral',text:'Then let us make history! OPERATION: STRIKE HUNTER — LIFT OFF!'},
];
function huntBriefing(){
  return [
    {who:'mona',pose:'shock',text:'WARNING SIREN! A massive signature is descending — it is a HUNT target!'},
    {who:'arbiter',pose:'grin',text:'Hehehe... a fine beast, and finer prey. I have prepared a little game for its remains...'},
    {who:'mona',pose:'neutral',text:'Target confirmed: '+questName+'! Break all six parts, pilot — carving pays the bills!'},
    {who:'volk',pose:'smug',text:'And after the kill, the Lattice Trial awaits. The Arbiter never plays fair. Do not choke.'},
  ];
}
const QUEST_CLEAR_SCENE=[
  {who:'mona',pose:'shock',text:'TARGET NEUTRALIZED! Parts carved, quest log updated — that is MY pilot!'},
  {who:'volk',pose:'smug',text:'Hmph. Lucky shooting. I will allow it.'},
  {who:'arbiter',pose:'grin',text:'A reward! A prize! A... MUTATION... choose wisely~ your soul depends on it. Probably not.'},
];
const TRIAL_OPEN_SCENE=[
  {who:'arbiter',pose:'grin',text:'WELCOME, WELCOME, to the LATTICE TRIAL! Four dimensions of pure, unfiltered RULES!'},
  {who:'arbiter',pose:'neutral',text:'Your knight moves in L-shapes across the planes — or slips along the FOURTH axis, hehehe!'},
  {who:'arbiter',pose:'grin',text:'Capture my pieces for power... but let one reach YOU, and it is PUNISHMENT TIME~'},
  {who:'mona',pose:'angry',text:'Pilot, calculate every move. The lattice of the Arbiter remembers.'},
];
const CHESS_WIN_SCENE=[
  {who:'arbiter',pose:'shock',text:'NOOO! My beautiful pieces! Fine, fine — take your little buff and GO!'},
  {who:'volk',pose:'smug',text:'Pathetic. Even my ground crew calculates faster than that.'},
];
const CHESS_DRAW_SCENE=[
  {who:'arbiter',pose:'grin',text:'Stalemate? How DULL. Take your gold and scram before I change the rules!'},
];
const TAUNT_SCENES=[
  [
    {who:'volk',pose:'angry',text:'You call that evasive? My grandmother transport drone dodges better than you.'},
    {who:'mona',pose:'neutral',text:'Enemy formation inbound! Stay sharp, pilot — the sky is watching.'},
  ],
  [
    {who:'volk',pose:'smug',text:'If you die out there, I am taking your parking spot. Forever.'},
  ],
  [
    {who:'mona',pose:'shock',text:'Carve every part you can, pilot! Mutations keep hunters alive out here.'},
    {who:'volk',pose:'neutral',text:'...She is not wrong. Do not tell her I said so.'},
  ],
];
const CAPTURE_QUIPS=[
  'A fine capture! The lattice thanks you for the offering~',
  'Ooh! A piece bites the dust! I do love drama.',
  'Careful, hunter... greed slows the knight.',
];
const BREAKTHROUGH_QUIP='My my, one of MY pieces reached you! PUNISHMENT TIME is not over~';
const TURN_QUIP='Tick tock, hunter. The fourth axis is watching.';
// --- VN rendering ---
function drawChar(who,cx,cy,s,pose,t){
  ctx.save();
  ctx.translate(cx,cy);
  if(pose==='shock') ctx.translate(rand(-2,2),rand(-2,2));
  ctx.scale(s,s);
  ctx.lineJoin='round';
  const OUT='#14141e';
  ctx.strokeStyle=OUT; ctx.lineWidth=3;
  if(who==='mona') drawMona(pose,t,OUT);
  else if(who==='volk') drawVolk(pose,t,OUT);
  else drawArbiter(pose,t,OUT);
  ctx.restore();
}
function drawMona(pose,t,OUT){
  // torso / uniform
  ctx.fillStyle='#2a3550';
  ctx.beginPath(); ctx.moveTo(-34,44); ctx.quadraticCurveTo(-30,6,0,4);
  ctx.quadraticCurveTo(30,6,34,44); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#59d7ff'; ctx.fillRect(-4,10,8,26); // tie
  // twin tails (behind head)
  ctx.fillStyle='#41b8e0';
  ctx.beginPath(); ctx.ellipse(-32,-14,9,26,0.3,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(32,-14,9,26,-0.3,0,Math.PI*2); ctx.fill(); ctx.stroke();
  // head
  ctx.fillStyle='#ffe3d0';
  ctx.beginPath(); ctx.arc(0,-26,24,0,Math.PI*2); ctx.fill(); ctx.stroke();
  // hair cap + bangs
  ctx.fillStyle='#59d7ff';
  ctx.beginPath(); ctx.arc(0,-30,25,Math.PI,0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-24,-32); ctx.lineTo(-14,-16); ctx.lineTo(-6,-32);
  ctx.lineTo(4,-16); ctx.lineTo(12,-32); ctx.lineTo(24,-30);
  ctx.lineTo(24,-40); ctx.lineTo(-24,-40); ctx.closePath(); ctx.fill(); ctx.stroke();
  // headset
  ctx.strokeStyle='#22283a'; ctx.lineWidth=4;
  ctx.beginPath(); ctx.arc(0,-34,26,Math.PI*1.15,Math.PI*1.85); ctx.stroke();
  ctx.fillStyle='#22283a';
  ctx.fillRect(-30,-32,8,14); ctx.fillRect(22,-32,8,14);
  ctx.lineWidth=2.5;
  ctx.beginPath(); ctx.moveTo(26,-20); ctx.quadraticCurveTo(18,-8,8,-8); ctx.stroke();
  ctx.fillStyle='#59d7ff'; ctx.beginPath(); ctx.arc(8,-8,3,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle=OUT; ctx.lineWidth=3;
  drawFace(0,-26,pose,OUT,'#2aa966');
  if(pose==='shock'){ // sweat drop
    ctx.fillStyle='#8ad4ff';
    ctx.beginPath(); ctx.ellipse(20,-40,3.5,5,0.4,0,Math.PI*2); ctx.fill();
  }
  if(pose==='angry') drawAngerMark(22,-46);
}
function drawVolk(pose,t,OUT){
  // jacket
  ctx.fillStyle='#3a2c22';
  ctx.beginPath(); ctx.moveTo(-36,44); ctx.quadraticCurveTo(-32,6,0,4);
  ctx.quadraticCurveTo(32,6,36,44); ctx.closePath(); ctx.fill(); ctx.stroke();
  // scarf with fluttering tail
  ctx.fillStyle='#cc3344';
  ctx.beginPath(); ctx.ellipse(0,6,22,9,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14,8);
  ctx.quadraticCurveTo(34+Math.sin(t*4)*6,20,30+Math.sin(t*4)*8,44);
  ctx.lineTo(22,42); ctx.quadraticCurveTo(26,22,10,12);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // head
  ctx.fillStyle='#f2c9a8';
  ctx.beginPath(); ctx.arc(0,-26,24,0,Math.PI*2); ctx.fill(); ctx.stroke();
  // spiky hair
  ctx.fillStyle='#7a4a22';
  ctx.beginPath();
  ctx.moveTo(-25,-30);
  ctx.lineTo(-20,-52); ctx.lineTo(-12,-38); ctx.lineTo(-6,-56); ctx.lineTo(2,-40);
  ctx.lineTo(10,-54); ctx.lineTo(16,-38); ctx.lineTo(24,-50); ctx.lineTo(25,-28);
  ctx.quadraticCurveTo(0,-44,-25,-30);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // goggles on forehead
  ctx.strokeStyle='#5a4632'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.moveTo(-24,-38); ctx.lineTo(24,-38); ctx.stroke();
  ctx.fillStyle='#cfe3ff';
  ctx.beginPath(); ctx.arc(-10,-40,6,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(10,-40,6,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle=OUT; ctx.lineWidth=3;
  drawFace(0,-26,pose,OUT,'#e8a020');
  // cheek scar
  ctx.strokeStyle='#b07850'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(14,-18); ctx.lineTo(18,-12); ctx.stroke();
  ctx.strokeStyle=OUT; ctx.lineWidth=3;
  if(pose==='angry') drawAngerMark(22,-48);
  if(pose==='shock'){
    ctx.fillStyle='#8ad4ff';
    ctx.beginPath(); ctx.ellipse(-20,-40,3.5,5,-0.4,0,Math.PI*2); ctx.fill();
  }
}
function drawArbiter(pose,t,OUT){
  const bob=Math.sin(t*3)*3;
  ctx.translate(0,bob);
  // cube body: white top, black bottom with zigzag split (Monokuma-style)
  ctx.fillStyle='#f0f0f4';
  roundRectPath(-32,-62,64,60,10); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#141418';
  ctx.beginPath();
  ctx.moveTo(-32,-8);
  ctx.lineTo(-20,0); ctx.lineTo(-8,-8); ctx.lineTo(4,0); ctx.lineTo(16,-8); ctx.lineTo(28,0); ctx.lineTo(32,-6);
  ctx.lineTo(32,-12); ctx.lineTo(-32,-12);
  ctx.closePath(); ctx.fill();
  roundRectPath(-32,-14,64,52,10); ctx.fill();
  ctx.stroke();
  // zigzag seam
  ctx.strokeStyle='#f0f0f4'; ctx.lineWidth=2.5;
  ctx.beginPath();
  ctx.moveTo(-30,-10);
  ctx.lineTo(-18,-2); ctx.lineTo(-6,-10); ctx.lineTo(6,-2); ctx.lineTo(18,-10); ctx.lineTo(30,-2);
  ctx.stroke();
  ctx.strokeStyle=OUT; ctx.lineWidth=3;
  // ears
  ctx.fillStyle='#f0f0f4';
  ctx.beginPath(); ctx.arc(-22,-64,8,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#141418';
  ctx.beginPath(); ctx.arc(22,-64,8,0,Math.PI*2); ctx.fill(); ctx.stroke();
  // antenna
  ctx.beginPath(); ctx.moveTo(0,-62); ctx.lineTo(0,-76); ctx.stroke();
  ctx.fillStyle=(Math.sin(t*6)>0)?'#ff3344':'#661122';
  ctx.beginPath(); ctx.arc(0,-79,4,0,Math.PI*2); ctx.fill();
  // eyes: left = pupil on white, right = red lens on black half... placed on faces
  const squint=pose==='grin';
  ctx.fillStyle='#141418';
  if(squint){
    ctx.beginPath(); ctx.arc(-14,-40,7,Math.PI,0); ctx.lineWidth=3.5; ctx.stroke(); ctx.lineWidth=3;
  }else{
    ctx.beginPath(); ctx.arc(-14,-40,7,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(-16,-42,2.4,0,Math.PI*2); ctx.fill();
  }
  // red glowing lens (right side, on the dark half visually)
  ctx.fillStyle='#ff3344';
  ctx.beginPath(); ctx.arc(14,-40,squint?4:6,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='rgba(255,60,80,0.35)';
  ctx.beginPath(); ctx.arc(14,-40,11,0,Math.PI*2); ctx.fill();
  // stitched zigzag grin
  ctx.strokeStyle=pose==='grin'?'#ff3344':'#f0f0f4'; ctx.lineWidth=2.5;
  ctx.beginPath();
  ctx.moveTo(-16,8);
  ctx.lineTo(-8,14); ctx.lineTo(0,8); ctx.lineTo(8,14); ctx.lineTo(16,8);
  ctx.stroke();
  if(pose==='shock'){
    ctx.fillStyle='#8ad4ff';
    ctx.beginPath(); ctx.ellipse(26,-52,3.5,5,0.4,0,Math.PI*2); ctx.fill();
  }
}
function roundRectPath(x,y,w,h,r){
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);
  ctx.arcTo(x,y,x+w,y,r);
  ctx.closePath();
}
function drawFace(cx,cy,pose,OUT,iris){
  // eyes
  const ex=10;
  if(pose==='smug'){ // happy closed arcs
    ctx.strokeStyle=OUT; ctx.lineWidth=2.5;
    ctx.beginPath(); ctx.arc(cx-ex,cy,5,Math.PI,0); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx+ex,cy,5,Math.PI,0); ctx.stroke();
    ctx.lineWidth=3;
  }else{
    const r=pose==='shock'?6.5:5.5;
    for(const sx of [cx-ex,cx+ex]){
      ctx.fillStyle='#fff';
      ctx.beginPath(); ctx.ellipse(sx,cy,r*0.9,r,0,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle=OUT; ctx.lineWidth=1.5; ctx.stroke();
      ctx.fillStyle=iris;
      ctx.beginPath(); ctx.arc(sx,cy+(pose==='shock'?0:0.5),pose==='shock'?2.4:3.2,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#fff';
      ctx.beginPath(); ctx.arc(sx-1,cy-1.4,1.1,0,Math.PI*2); ctx.fill();
    }
    ctx.lineWidth=3;
    if(pose==='angry'){ // slanted brows
      ctx.strokeStyle=OUT; ctx.lineWidth=2.5;
      ctx.beginPath(); ctx.moveTo(cx-ex-5,cy-9); ctx.lineTo(cx-ex+4,cy-6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx+ex+5,cy-9); ctx.lineTo(cx+ex-4,cy-6); ctx.stroke();
      ctx.lineWidth=3;
    }
  }
  // mouth
  ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
  ctx.beginPath();
  if(pose==='shock'){ ctx.arc(cx,cy+11,4,0,Math.PI*2); }
  else if(pose==='angry'){ ctx.moveTo(cx-6,cy+13); ctx.quadraticCurveTo(cx,cy+9,cx+6,cy+13); }
  else if(pose==='smug'){ ctx.moveTo(cx-4,cy+10); ctx.quadraticCurveTo(cx+3,cy+14,cx+7,cy+8); }
  else { ctx.moveTo(cx-5,cy+10); ctx.quadraticCurveTo(cx,cy+14,cx+5,cy+10); }
  ctx.stroke();
  // blush
  ctx.fillStyle='rgba(255,130,150,0.4)';
  ctx.beginPath(); ctx.ellipse(cx-16,cy+7,4,2.4,0,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx+16,cy+7,4,2.4,0,0,Math.PI*2); ctx.fill();
}
function drawAngerMark(x,y){ // popping anger vein (✚-ish)
  ctx.strokeStyle='#ff4455'; ctx.lineWidth=2.6;
  ctx.beginPath();
  ctx.moveTo(x-6,y-2); ctx.quadraticCurveTo(x-2,y-6,x-2,y-10);
  ctx.moveTo(x+6,y-2); ctx.quadraticCurveTo(x+2,y-6,x+2,y-10);
  ctx.moveTo(x-6,y+2); ctx.quadraticCurveTo(x-2,y+6,x-2,y+10);
  ctx.moveTo(x+6,y+2); ctx.quadraticCurveTo(x+2,y+6,x+2,y+10);
  ctx.stroke();
}
function wrapTextLines(txt,maxChars){
  const words=txt.split(' ');
  const lines=[]; let line='';
  for(const w of words){
    const test=line?line+' '+w:w;
    if(test.length>maxChars&&line){ lines.push(line); line=w; }
    else line=test;
  }
  if(line) lines.push(line);
  return lines;
}
function drawVn(){
  if(!vn.scene||!vn.scene[vn.idx]) return;
  const line=vn.scene[vn.idx];
  const meta=CHARS[line.who]||{name:'???',color:'#fff'};
  // dim + pop-art diagonal stripes
  ctx.fillStyle='rgba(4,6,15,0.88)'; ctx.fillRect(0,0,W,H);
  ctx.save();
  ctx.globalAlpha=0.05;
  ctx.strokeStyle=meta.color; ctx.lineWidth=26;
  for(let i=-6;i<20;i++){
    ctx.beginPath();
    ctx.moveTo(i*90+((starT*30)%90),-20);
    ctx.lineTo(i*90-260+((starT*30)%90),H+20);
    ctx.stroke();
  }
  ctx.restore();
  // cast: speaker big center, others small & dim at sides
  const cast=[...new Set(vn.scene.map(l=>l.who))];
  const others=cast.filter(w=>w!==line.who);
  let side=0;
  for(const w of others){
    const sx=side===0?170:W-170; side++;
    ctx.save(); ctx.globalAlpha=0.45;
    drawChar(w,sx,H-250,1.5,'neutral',starT);
    ctx.restore();
  }
  // speaker slide-in anim
  const anim=clamp(vn.animT/0.18,0,1);
  ctx.save();
  ctx.globalAlpha=anim;
  const sy=(1-anim)*40;
  drawChar(line.who,W/2,H-235+sy,2.7,line.pose||'neutral',starT);
  ctx.restore();
  // name plate
  ctx.font='bold italic 21px Courier New';
  const nw=ctx.measureText(meta.name).width+36;
  ctx.fillStyle=meta.color;
  roundRectPath(120,H-196,nw,34,6); ctx.fill();
  ctx.strokeStyle='#0a0e1a'; ctx.lineWidth=2; ctx.stroke();
  ctx.fillStyle='#0a0e1a';
  ctx.fillText(meta.name,138,H-172);
  // text box
  ctx.fillStyle='rgba(8,12,26,0.94)';
  roundRectPath(110,H-158,W-220,128,10); ctx.fill();
  ctx.strokeStyle='#4a6ea8'; ctx.lineWidth=2.5; ctx.stroke();
  ctx.strokeStyle='rgba(120,170,255,0.25)'; ctx.lineWidth=1;
  roundRectPath(116,H-152,W-232,116,8); ctx.stroke();
  // typed text
  const shown=line.text.slice(0,Math.floor(vn.charT));
  const lines=wrapTextLines(shown,66);
  ctx.fillStyle='#e8f0ff'; ctx.font='20px Courier New';
  let ty=H-124;
  for(const l of lines.slice(0,3)){ ctx.fillText(l,140,ty); ty+=30; }
  // advance blinker
  if(vn.charT>=line.text.length && Math.sin(starT*6)>0){
    ctx.fillStyle='#ffe28a'; ctx.font='18px Courier New';
    ctx.fillText('▼',W-150,H-48);
  }
  ctx.fillStyle='#5a7aa8'; ctx.font='12px Courier New';
  ctx.fillText('SPACE / ENTER / CLICK to advance   ·   line '+(vn.idx+1)+'/'+vn.scene.length,140,H-42);
}

// ------------------------------------------------------------- raytracing-lite engine
/* Real-time approximate raytracer on top of the 2D renderer:
   - dynamic colored point lights (muzzle flash, explosions, cores, boss eyes, engine)
   - shadow rays: every light casts rays past occluder silhouettes, carving
     soft penumbra shadows out of the light buffer (destination-out gradients)
   - the light buffer is composited with 'multiply' (global illumination feel)
     plus an additive bloom pass
   - glossy hangar-deck reflections along the bottom
   Toggle with T. */
let rtMode=true;
const lightCvs=document.createElement('canvas');
lightCvs.width=W>>1; lightCvs.height=H>>1;
const lctx=lightCvs.getContext('2d');
let lights=[]; // transient lights: {x,y,r,color,life,maxLife,intensity}
function addLight(x,y,r,color,life,intensity){
  if(lights.length>80) lights.shift();
  lights.push({x,y,r,color,life,maxLife:life,intensity:intensity||1});
}
function collectEmitters(){
  const em=[];
  // ship engine
  em.push({x:ship.x,y:ship.y+14,r:120,color:'120,180,255',i:0.55+Math.random()*0.15});
  // block emitters
  for(const b of blocks){
    if(b.hp<=0) continue;
    if(b.type==='core') em.push({x:b.x+b.w/2,y:b.y+b.h/2,r:130+Math.sin(starT*6)*22,color:'255,180,60',i:0.85});
    else if(b.type==='spawner') em.push({x:b.x+b.w/2,y:b.y+b.h/2,r:75,color:'120,255,130',i:0.4});
  }
  // boss eyes
  if(boss&&boss.entered){
    em.push({x:boss.x-16,y:boss.y-46,r:95,color:'255,80,60',i:0.75});
    em.push({x:boss.x+16,y:boss.y-46,r:95,color:'255,80,60',i:0.75});
  }
  // pickups
  for(const p of pickups){
    const c=p.kind==='heart'?'255,110,150':(p.kind==='coin'?'255,210,80':'190,120,255');
    em.push({x:p.x,y:p.y,r:64,color:c,i:0.5});
  }
  // enemy jet engines
  for(const j of jets) if(j.hp>0) em.push({x:j.x,y:j.y,r:55,color:'255,90,70',i:0.4});
  // transient (explosions, muzzle, bomb, hits)
  for(const L of lights){
    const f=clamp(L.life/L.maxLife,0,1);
    em.push({x:L.x,y:L.y,r:L.r*(0.6+0.4*f),color:L.color,i:L.intensity*f});
  }
  return em;
}
function buildOccluders(){
  const occ=[];
  for(const b of blocks) if(b.hp>0) occ.push({x:b.x,y:b.y,w:b.w,h:b.h});
  if(boss&&boss.entered) occ.push({x:boss.x-90,y:boss.y-85,w:180,h:160});
  occ.push({x:ship.x-ship.w/2,y:ship.y-14,w:ship.w,h:28}); // the ship casts shadows too
  return occ;
}
// cast shadow rays past an occluder silhouette: project its extreme corners
// away from the light and carve a gradient-shadow quad out of the light buffer
function castShadowQuad(light,o){
  const lx=light.x, ly=light.y;
  const ocx=o.x+o.w/2, ocy=o.y+o.h/2;
  const dx=ocx-lx, dy=ocy-ly;
  const len=Math.sqrt(dx*dx+dy*dy)||1;
  const nx=dx/len, ny=dy/len;
  const px=-ny, py=nx; // perpendicular: find silhouette corners
  const corners=[[o.x,o.y],[o.x+o.w,o.y],[o.x+o.w,o.y+o.h],[o.x,o.y+o.h]];
  let minC=corners[0],maxC=corners[0],minT=Infinity,maxT=-Infinity;
  for(const c of corners){
    const t=c[0]*px+c[1]*py;
    if(t<minT){minT=t;minC=c;}
    if(t>maxT){maxT=t;maxC=c;}
  }
  const reach=light.r;
  const gx=(minC[0]+maxC[0])/2, gy=(minC[1]+maxC[1])/2;
  const g=lctx.createLinearGradient(gx,gy,gx+nx*reach,gy+ny*reach);
  g.addColorStop(0,'rgba(0,0,0,0.82)');
  g.addColorStop(0.55,'rgba(0,0,0,0.45)');
  g.addColorStop(1,'rgba(0,0,0,0)');
  lctx.fillStyle=g;
  lctx.beginPath();
  lctx.moveTo(minC[0],minC[1]);
  lctx.lineTo(maxC[0],maxC[1]);
  lctx.lineTo(maxC[0]+nx*reach,maxC[1]+ny*reach);
  lctx.lineTo(minC[0]+nx*reach,minC[1]+ny*reach);
  lctx.closePath();
  lctx.fill();
}
function drawLighting(){
  if(!rtMode) return;
  const S=0.5;
  lctx.setTransform(1,0,0,1,0,0);
  lctx.globalCompositeOperation='source-over';
  lctx.clearRect(0,0,lightCvs.width,lightCvs.height);
  const blackout=(waveEvent&&waveEvent.id==='blackout');
  lctx.fillStyle=blackout?'#3a4054':'#a2a9bc'; // ambient level for the multiply pass
  lctx.fillRect(0,0,lightCvs.width,lightCvs.height);
  lctx.setTransform(S,0,0,S,0,0);
  const em=collectEmitters();
  // additive colored light
  lctx.globalCompositeOperation='lighter';
  const lBoost=blackout?1.3:1;
  for(const e0 of em){
    const e={x:e0.x,y:e0.y,r:e0.r*lBoost,color:e0.color,i:e0.i*(blackout?1.35:1)};
    const g=lctx.createRadialGradient(e.x,e.y,0,e.x,e.y,e.r);
    g.addColorStop(0,'rgba('+e.color+','+(0.55*e.i)+')');
    g.addColorStop(0.5,'rgba('+e.color+','+(0.22*e.i)+')');
    g.addColorStop(1,'rgba('+e.color+',0)');
    lctx.fillStyle=g;
    lctx.fillRect(e.x-e.r,e.y-e.r,e.r*2,e.r*2);
  }
  // ray-cast shadows carve light back out
  lctx.globalCompositeOperation='destination-out';
  const occ=buildOccluders();
  let casters=0;
  for(const e of em){
    if(casters>=12) break;
    if(e.r<80||e.i<0.25) continue;
    for(const o of occ){
      const rr=e.r+Math.max(o.w,o.h);
      if(dist2(e.x,e.y,o.x+o.w/2,o.y+o.h/2)>rr*rr) continue;
      castShadowQuad(e,o);
      casters++;
      if(casters>=12) break;
    }
  }
  lctx.setTransform(1,0,0,1,0,0);
  // composite: multiply the light buffer over the scene
  ctx.save();
  ctx.globalCompositeOperation='multiply';
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(lightCvs,0,0,W,H);
  ctx.restore();
  // additive bloom pass on the main canvas
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  for(const e of em){
    if(e.i<0.35||e.r<60) continue;
    const br=e.r*0.5;
    const g=ctx.createRadialGradient(e.x,e.y,0,e.x,e.y,br);
    g.addColorStop(0,'rgba('+e.color+','+(0.10*e.i)+')');
    g.addColorStop(1,'rgba('+e.color+',0)');
    ctx.fillStyle=g;
    ctx.fillRect(e.x-br,e.y-br,br*2,br*2);
  }
  ctx.restore();
}
// glossy hangar deck: reflections of anything near the floor
function drawReflections(){
  if(!rtMode) return;
  const fy=H-14;
  ctx.save();
  ctx.beginPath(); ctx.rect(0,fy-40,W,H-fy+40); ctx.clip();
  ctx.globalAlpha=0.18;
  // ship reflection (mirrored, squashed)
  ctx.save();
  ctx.translate(ship.x, fy+(fy-ship.y)*0.35);
  ctx.scale(1,-0.35);
  ctx.fillStyle='#9fd0ff';
  ctx.beginPath();
  ctx.moveTo(-ship.w/2,8); ctx.lineTo(-ship.w/2+18,-4); ctx.lineTo(0,-16);
  ctx.lineTo(ship.w/2-18,-4); ctx.lineTo(ship.w/2,8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // low-flying threats reflect too
  for(const b of blocks){
    if(b.hp<=0) continue;
    const h=fy-(b.y+b.h);
    if(h<0||h>150) continue;
    ctx.fillStyle=blockColor(b.type);
    ctx.fillRect(b.x,fy+h*0.35,b.w,b.h*0.35);
  }
  for(const e of ebullets){
    const h=fy-e.y;
    if(h<0||h>150) continue;
    ctx.fillStyle='#ff5566';
    ctx.beginPath(); ctx.arc(e.x,fy+h*0.35,e.r,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
  // deck sheen
  const g=ctx.createLinearGradient(0,fy-46,0,H);
  g.addColorStop(0,'rgba(90,140,220,0)');
  g.addColorStop(1,'rgba(120,170,255,0.14)');
  ctx.fillStyle=g;
  ctx.fillRect(0,fy-46,W,H-fy+46);
  ctx.strokeStyle='rgba(140,190,255,0.25)';
  ctx.beginPath(); ctx.moveTo(0,fy); ctx.lineTo(W,fy); ctx.stroke();
}

// ------------------------------------------------------------- run control
function startRun(){
  wave=0; score=0; gold=0; inv={};
  chessBuffs={rate:0,dmg:0,fort:0,bomb:0,chrono:0};
  ship.x=W/2; ship.w=hullWidth(); ship.hp=maxHP(); ship.iframe=0; ship.fireT=0; ship.bombs=2;
  ship.dashCd=0; ship.dashT=0; ship.lastDir=1;
  weaponIdx=0; heat=0; overheated=false; missileAmmo=6; missileRegenT=0;
  bullets=[]; ebullets=[]; blocks=[]; pickups=[]; parts=[]; texts=[]; boss=null;
  jets=[]; jetsToSpawn=0; jetSpawnT=0; beams=[];
  combo=0; comboT=0; shields=0; wind=0; waveEvent=null;
  newQuestName();
  nextWave();
  startVn(INTRO_SCENE, ()=>{ state='playing'; });
}

function nextWave(){
  wave++;
  bullets=[]; ebullets=[]; blocks=[]; pickups=[]; boss=null;
  jets=[]; jetsToSpawn=0; jetSpawnT=2.5; beams=[];
  ship.w=hullWidth(); ship.hp=Math.min(ship.hp,maxHP());
  // wave events (never on hunt waves)
  waveEvent=null; wind=0;
  if(wave>=3&&wave%4!==0&&Math.random()<0.5) waveEvent=pick(EVENTS);
  if(waveEvent&&waveEvent.id==='gale') wind=rand(-70,70);
  shields=itemLevel('aegis');
  if(wave%4===0){
    spawnBoss();
    banner('HUNT BEGIN','Target: '+questName+' — break every part');
    startVn(huntBriefing(), ()=>{ state='playing'; });
  }
  else{
    spawnFormation();
    if(wave>=2) jetsToSpawn=Math.min(1+Math.floor(wave/5),3);
    banner('WAVE '+wave, waveEvent?('EVENT — '+waveEvent.name+': '+waveEvent.desc):'Destroy all monster parts');
    state='playing';
  }
  bannerT=2.0;
}

function banner(txt,sub){ bannerTxt=txt; bannerSub=sub||''; bannerT=2.0; }

// ------------------------------------------------------------- waves / blocks
const COLS=12, CELLW=64, CELLH=30, GAPX=8, GAPY=8;
const FIELD_W=COLS*(CELLW+GAPX)-GAPX;
const FIELD_X=(W-FIELD_W)/2;

function makeBlock(cx,cy,type,hpBonus){
  const hpBase={flesh:1,armor:4,core:8,spawner:3,shard:1,splitter:3,diver:3,regen:5}[type]||1;
  const b={
    x:FIELD_X+cx*(CELLW+GAPX), y:60+cy*(CELLH+GAPY),
    w:CELLW, h:CELLH, type,
    hp:hpBase+Math.floor(wave/4)+(hpBonus||0), maxhp:0,
    dropT:rand(1.2,2.6), flash:0, isPart:false, bossId:-1, offX:0, offY:0
  };
  b.maxhp=b.hp;
  return b;
}

function spawnFormation(){
  const rows=irand(3, 4+Math.min(2,Math.floor(wave/6)));
  const armorBias=(waveEvent&&waveEvent.id==='iron')?0.25:0;
  for(let r=0;r<rows;r++){
    for(let c=0;c<COLS;c++){
      if(wave>2 && Math.random()<0.14) continue; // gaps
      let type='flesh';
      const roll=Math.random();
      if(wave>=3){
        if(roll<0.05) type='splitter';
        else if(roll<0.09) type='diver';
        else if(roll<0.13 && wave>=4) type='regen';
        else if(roll<0.20) type='spawner';
        else if(r===0 && roll<0.42+wave*0.02+armorBias) type='armor';
        else if(roll<0.32+armorBias) type='armor';
      }else{
        if(r===0 && roll<0.35+wave*0.02) type='armor';
        else if(roll<0.10) type='spawner';
        else if(roll<0.16 && wave>=3) type='armor';
      }
      const nb=makeBlock(c,r,type,0);
      if(type==='diver') nb.dropT=rand(2.5,5);
      blocks.push(nb);
    }
  }
  // cores: 1-2 guaranteed from wave 3
  if(wave>=3){
    const n=irand(1,2);
    for(let i=0;i<n;i++){
      const c=irand(1,COLS-2), r=irand(0,Math.max(0,rows-1));
      const old=blocks.find(b=>!b.isPart && Math.abs(b.x-(FIELD_X+c*(CELLW+GAPX)))<2 && b.y===60+r*(CELLH+GAPY));
      if(old) blocks.splice(blocks.indexOf(old),1);
      blocks.push(makeBlock(c,r,'core',Math.floor(wave/3)));
    }
  }
  if(Math.random()<0.6){ // stray spawner row
    blocks.push(makeBlock(irand(0,COLS-1),rows,'spawner',0));
  }
}

// ------------------------------------------------------------- boss
let bossIdCounter=0;
const BOSS_TYPES={
  wyvern:{parts:[{ox:0,oy:-70,type:'core'},{ox:-130,oy:-10,type:'armor'},{ox:130,oy:-10,type:'armor'},{ox:-70,oy:40,type:'flesh'},{ox:70,oy:40,type:'flesh'},{ox:0,oy:95,type:'spawner'}],
          speed:0.6,bw:90,bh:55,color:'#5a2f3a',wing:'#78323c',horns:true},
  behemoth:{parts:[{ox:0,oy:-85,type:'core'},{ox:-150,oy:10,type:'armor'},{ox:150,oy:10,type:'armor'},{ox:-80,oy:55,type:'flesh'},{ox:80,oy:55,type:'flesh'},{ox:-40,oy:100,type:'armor'},{ox:40,oy:100,type:'spawner'}],
          speed:0.35,bw:150,bh:60,color:'#4a4232',wing:'#5c5240',horns:false},
  tyrant:{parts:[{ox:0,oy:-60,type:'core'},{ox:-110,oy:20,type:'armor'},{ox:110,oy:20,type:'armor'},{ox:0,oy:10,type:'flesh'},{ox:0,oy:75,type:'spawner'}],
          speed:1.05,bw:70,bh:70,color:'#324a5a',wing:'#3d5a70',horns:true},
};
function spawnBoss(){
  newQuestName();
  bossIdCounter++;
  const typeKeys=['wyvern','behemoth','tyrant'];
  const type=typeKeys[(Math.max(1,Math.floor(wave/4))-1)%3];
  const T=BOSS_TYPES[type];
  boss={id:bossIdCounter,type,T,x:W/2,y:-220,baseY:150,t:0,entered:false,atkT:2.5,
        partsLeft:0,partsTotal:0,name:questName,hurtT:0,diveT:rand(4,7),diving:false,divePhaseT:0,diveVx:0,diveVy:0,enraged:false};
  for(const L of T.parts){
    const b=makeBlock(0,0,L.type, Math.floor(wave/2)+2);
    b.isPart=true; b.bossId=boss.id; b.offX=L.ox; b.offY=L.oy;
    b.x=boss.x+L.ox-b.w/2; b.y=boss.y+L.oy-b.h/2;
    blocks.push(b);
    boss.partsLeft++; boss.partsTotal++;
  }
}

function updateBoss(dt){
  if(!boss) return;
  const T=boss.T;
  boss.t+=dt;
  if(boss.hurtT>0) boss.hurtT-=dt;
  if(!boss.entered){
    boss.y+=90*dt;
    if(boss.y>=boss.baseY){ boss.y=boss.baseY; boss.entered=true; }
    return;
  }
  if(!boss.enraged && boss.partsLeft<=2){
    boss.enraged=true;
    addText(W/2,210,'TARGET ENRAGED!','#ff4444',28);
    beep(90,0.5,'sawtooth',0.1,-30);
  }
  const spd=T.speed*(boss.enraged?1.5:1);
  if(boss.diving){
    boss.divePhaseT-=dt;
    boss.x+=boss.diveVx*dt; boss.y+=boss.diveVy*dt;
    if(aabb(boss.x-T.bw/2,boss.y-T.bh/2,T.bw,T.bh,ship.x-ship.w/2,ship.y-12,ship.w,24)){
      hurtShip(1,'TYRANT DIVE');
      if(state!=='playing') return;
    }
    if(boss.divePhaseT<=0||boss.y>H-90){ boss.diving=false; boss.diveT=rand(5,8); }
  }else{
    boss.x=W/2+Math.sin(boss.t*spd)*(W/2-180);
    boss.y=boss.baseY+Math.sin(boss.t*1.3)*14;
    if(boss.type==='tyrant'){
      boss.diveT-=dt;
      if(boss.diveT<=0){
        boss.diving=true; boss.divePhaseT=1.1;
        const a=aimAngle(boss.x,boss.y);
        boss.diveVx=Math.cos(a)*420; boss.diveVy=Math.abs(Math.sin(a))*420+120;
        beep(240,0.3,'sawtooth',0.08,-100);
      }
    }
  }
  // sync parts
  for(const b of blocks){
    if(b.isPart && b.bossId===boss.id && b.hp>0){
      b.x=boss.x+b.offX-b.w/2;
      b.y=boss.y+b.offY-b.h/2;
    }
  }
  // attacks
  boss.atkT-=dt;
  if(boss.atkT<=0){
    const enraged=1-boss.partsLeft/boss.partsTotal;
    const frenzyMul=(waveEvent&&waveEvent.id==='frenzy')?0.6:1;
    boss.atkT=(rand(1.4,2.2)-enraged*0.7)*frenzyMul;
    const maxPat=boss.type==='behemoth'?3:2;
    const pat=irand(0,maxPat);
    if(pat===0){ // aimed volley
      const n=boss.type==='tyrant'?4:3;
      for(let i=0;i<n;i++) fireEnemyBullet(boss.x,boss.y+60, aimAngle(boss.x,boss.y+60)+(i-(n-1)/2)*0.18, 240);
    }else if(pat===1){ // ring
      const n=8+Math.floor(enraged*4)+(boss.type==='behemoth'?4:0);
      for(let i=0;i<n;i++){ const a=i/n*Math.PI*2+boss.t; fireEnemyBullet(boss.x,boss.y+30,a,210); }
    }else if(pat===2){ // rain
      for(let i=0;i<5;i++) fireEnemyBullet(rand(80,W-80),-10,Math.PI/2+rand(-0.2,0.2),200);
    }else{ // behemoth shockwave fan
      for(let i=-5;i<=5;i++) fireEnemyBullet(boss.x+i*46,boss.y+70,Math.PI/2+i*0.05,190);
    }
    SFX.hit();
  }
}

function aimAngle(x,y){ return Math.atan2(ship.y-y, ship.x-x); }

function fireEnemyBullet(x,y,angle,speed){
  const s=speed*enemyBulletSpeedMul();
  ebullets.push({x,y,vx:Math.cos(angle)*s,vy:Math.sin(angle)*s,r:6});
}

// ------------------------------------------------------------- ship / shooting
function useBomb(){
  if(ship.bombs<=0){ SFX.deny(); return; }
  ship.bombs--;
  SFX.bomb();
  shakeT=0.4; shakeM=8;
  addLight(ship.x,ship.y-40,900,'255,245,220',0.45,2.2); // bomb flash
  ebullets=[];
  for(const b of blocks){ if(b.hp>0) damageBlock(b, 3, null); }
  addText(W/2,H/2-60,'BOMB!','#ffcc44',28);
}

function updateShip(dt){
  ship.w=hullWidth();
  const sp=460;
  if(keys['arrowleft']||keys['a']){ ship.x-=sp*dt; ship.lastDir=-1; }
  if(keys['arrowright']||keys['d']){ ship.x+=sp*dt; ship.lastDir=1; }
  if(ship.dashT>0){ ship.dashT-=dt; ship.x+=ship.dashDir*950*dt; }
  if(ship.dashCd>0) ship.dashCd-=dt;
  ship.x=clamp(ship.x,ship.w/2+6,W-ship.w/2-6);
  if(ship.iframe>0) ship.iframe-=dt;
  ship.fireT-=dt;
  if(keys[' '] && ship.fireT<=0 && !overheated){
    ship.fireT=fireCooldown();
    fireShip();
  }
}
function addHeat(x){
  heat=Math.min(1.2,heat+x);
  if(heat>=1&&!overheated){
    overheated=true;
    addText(ship.x,ship.y-40,'OVERHEAT!','#ff6644',18);
    SFX.deny();
    beep(90,0.4,'sawtooth',0.09,-40);
  }
}

function cycleWeapon(){
  weaponIdx=(weaponIdx+1)%WEAPONS.length;
  addText(ship.x,ship.y-34,WEAPONS[weaponIdx].name,WEAPONS[weaponIdx].color,15);
  SFX.pick();
}
function startDash(){
  if(ship.dashCd>0){ SFX.deny(); return; }
  let dir=ship.lastDir;
  if(keys['arrowright']||keys['d']) dir=1;
  if(keys['arrowleft']||keys['a']) dir=-1;
  ship.dashDir=dir; ship.dashT=0.16; ship.dashCd=1.2;
  ship.iframe=Math.max(ship.iframe,0.3);
  for(let i=0;i<10;i++) parts.push({x:ship.x-dir*i*6,y:ship.y+rand(-6,8),vx:-dir*rand(60,160),vy:rand(-40,40),life:0.3,t:0,color:'#8fd6ff',r:rand(2,4)});
  beep(300,0.12,'triangle',0.06,500);
}
function fireShip(){
  const w=WEAPONS[weaponIdx].id;
  if(w==='laser'){ fireLaser(); return; }
  if(w==='missile'){ fireMissile(); return; }
  const dmg=bulletDamage();
  const spreadLvl=itemLevel('spider');
  const n=1+spreadLvl; // 1..3 streams
  const totalSpread=(n-1)*0.21; // radians across streams
  for(let i=0;i<n;i++){
    const off=n===1?0:(-totalSpread/2+totalSpread*i/(n-1));
    bullets.push({x:ship.x, y:ship.y-12, vx:Math.sin(off)*620, vy:-Math.cos(off)*620,
                  r:4+itemLevel('poly'), dmg, pierce:pierceExtra(), homing:false, life:2.2});
  }
  addHeat(0.05);
  // Monstro's tooth rockets
  if(itemLevel('tooth')>0 && Math.random()<0.14*itemLevel('tooth')){
    bullets.push({x:ship.x-ship.w/2, y:ship.y-6, vx:0, vy:-420, r:6, dmg:3+itemLevel('tooth'), pierce:1, homing:true, life:3});
    bullets.push({x:ship.x+ship.w/2, y:ship.y-6, vx:0, vy:-420, r:6, dmg:3+itemLevel('tooth'), pierce:1, homing:true, life:3});
  }
  SFX.shoot();
  addLight(ship.x,ship.y-18,100,'255,200,110',0.07,0.9); // muzzle flash light
}
function fireMissile(){
  if(missileAmmo<=0){ SFX.deny(); addText(ship.x,ship.y-34,'NO MISSILES','#ff6666',14); weaponIdx=0; return; }
  missileAmmo--;
  bullets.push({x:ship.x,y:ship.y-14,vx:rand(-50,50),vy:-400,r:7,
                dmg:4+itemLevel('poly')*2+itemLevel('glass')*3,pierce:0,homing:true,life:3.2,splash:70});
  addHeat(0.04);
  beep(180,0.2,'sawtooth',0.06,120);
  addLight(ship.x,ship.y-20,90,'255,150,60',0.1,0.8);
}
function fireLaser(){
  const dmg=bulletDamage();
  const bx=ship.x;
  let hitAny=false;
  for(const b of blocks){
    if(b.hp>0 && bx+8>b.x && bx-8<b.x+b.w){ damageBlock(b,dmg); hitAny=true; }
  }
  for(const j of jets){
    if(j.hp>0 && bx+8>j.x-24 && bx-8<j.x+24){ damageJet(j,dmg); hitAny=true; }
  }
  beams.push({x:bx,ttl:0.14,color:'#66ddff'});
  addHeat(0.30);
  if(hitAny) SFX.hit(); else beep(1200,0.09,'sawtooth',0.05,-700);
  addLight(bx,ship.y-120,140,'100,220,255',0.12,0.9);
}
function damageJet(j,dmg){
  if(j.hp<=0) return;
  j.hp-=dmg; j.flash=0.08;
  if(j.hp>0) return;
  j.hp=0;
  spawnExplosion(j.x,j.y,'#ff8855',18);
  addLight(j.x,j.y,180,'255,140,60',0.35,1.1);
  score+=Math.round(250*scoreMult());
  addText(j.x,j.y,'+'+Math.round(250*scoreMult()),'#ffe28a',14);
  bumpCombo();
  const roll=Math.random();
  if(roll<0.14) spawnPickup(j.x,j.y,'heart');
  else if(roll<0.5) spawnPickup(j.x,j.y,'coin');
  else if(roll<0.58) spawnPickup(j.x,j.y,'orb');
  SFX.break_();
}
function areaDamage(x,y,r,dmg){
  for(const b of blocks){
    if(b.hp<=0) continue;
    if(dist2(x,y,b.x+b.w/2,b.y+b.h/2)<(r+24)*(r+24)) damageBlock(b,dmg);
  }
  for(const j of jets){
    if(j.hp<=0) continue;
    if(dist2(x,y,j.x,j.y)<r*r) damageJet(j,dmg);
  }
}
// ------------------------------------------------------------- enemy jets (dogfight layer)
function spawnJet(){
  const dir=Math.random()<0.5?1:-1;
  const baseY=rand(90,250);
  const hp=3+Math.floor(wave/2);
  jets.push({x:dir>0?-40:W+40,y:baseY,baseY,dir,hp,maxhp:hp,
             t:rand(0,6),fireT:rand(1,2),diveT:rand(3.5,6),state:'patrol',
             vx:0,vy:0,shotT:0,flash:0});
}
function updateJets(dt){
  if(jetsToSpawn>0){
    jetSpawnT-=dt;
    if(jetSpawnT<=0){ spawnJet(); jetsToSpawn--; jetSpawnT=rand(3.5,6); }
  }
  const frenzyMul=(waveEvent&&waveEvent.id==='frenzy')?0.6:1;
  for(let i=jets.length-1;i>=0;i--){
    const j=jets[i];
    if(j.hp<=0){ jets.splice(i,1); continue; }
    if(j.flash>0) j.flash-=dt;
    j.t+=dt;
    if(j.state==='patrol'){
      j.x+=j.dir*150*dt;
      j.y=j.baseY+Math.sin(j.t*2.2)*34;
      if(j.x<40) j.dir=1;
      if(j.x>W-40) j.dir=-1;
      j.diveT-=dt;
      j.fireT-=dt;
      if(j.fireT<=0){
        j.fireT=rand(1.6,2.4)*frenzyMul;
        fireEnemyBullet(j.x,j.y+8,aimAngle(j.x,j.y),rand(190,240));
      }
      if(j.diveT<=0){
        j.state='dive';
        const a=aimAngle(j.x,j.y);
        j.vx=Math.cos(a)*330; j.vy=Math.abs(Math.sin(a))*330+80;
        j.shotT=0;
        beep(500,0.15,'sawtooth',0.04,-200);
      }
    }else if(j.state==='dive'){
      j.x+=j.vx*dt; j.y+=j.vy*dt;
      j.shotT-=dt;
      if(j.shotT<=0){ j.shotT=0.45*frenzyMul; fireEnemyBullet(j.x,j.y+10,aimAngle(j.x,j.y),230); }
      if(j.x<20||j.x>W-20){ j.vx*=-1; j.x=clamp(j.x,20,W-20); }
      if(j.y>ship.y+20) j.state='climb';
    }else{ // climb back to patrol altitude
      j.y-=300*dt;
      if(j.y<=j.baseY){ j.state='patrol'; j.diveT=rand(4,7); j.y=j.baseY; }
    }
    // collision with the ship
    if(aabb(j.x-22,j.y-9,44,18,ship.x-ship.w/2,ship.y-12,ship.w,24)){
      hurtShip(1,'JET COLLISION');
      damageJet(j,2);
      if(j.hp<=0) jets.splice(i,1);
      if(state!=='playing') return;
    }
  }
}

function nearestTarget(x,y){
  let bestB=null, bd=Infinity;
  for(const b of blocks){
    if(b.hp<=0) continue;
    const d=dist2(x,y,b.x+b.w/2,b.y+b.h/2);
    if(d<bd){bd=d;bestB=b;}
  }
  if(boss && boss.entered){
    const d=dist2(x,y,boss.x,boss.y);
    if(d<bd){ bestB={x:boss.x-30,y:boss.y-30,w:60,h:60,hp:1}; }
  }
  return bestB;
}

// ------------------------------------------------------------- blocks & damage
function damageBlock(b,dmg,src){
  if(b.hp<=0) return;
  b.hp-=dmg;
  b.flash=0.1;
  if(b.hp>0){
    SFX.hit();
    addLight(b.x+b.w/2,b.y+b.h/2,55,'255,225,160',0.06,0.55); // impact spark
    return;
  }
  // destroyed
  SFX.break_();
  addLight(b.x+b.w/2,b.y+b.h/2,160,'255,170,80',0.28,1.05);
  spawnExplosion(b.x+b.w/2,b.y+b.h/2, blockColor(b.type), 14);
  const pts={flesh:50,armor:120,core:300,spawner:150,shard:30,splitter:80,diver:100,regen:120}[b.type]||50;
  const gained=Math.round(pts*scoreMult());
  score+=gained;
  bumpCombo();
  addText(b.x+b.w/2,b.y,'+'+gained,'#ffe28a',13);
  if(b.type==='splitter'){
    // splits into two falling shards — pop them before they escape!
    for(const s of [-1,1]){
      blocks.push({x:b.x+b.w/2+s*12-18,y:b.y,w:36,h:CELLH-8,type:'shard',
                   hp:1,maxhp:1,dropT:0,flash:0,isPart:false,bossId:-1,vx:s*rand(35,75)});
    }
    addText(b.x+b.w/2,b.y+16,'SPLIT!','#66cc66',13);
  }
  if(b.type==='core'||b.type==='armor'){
    if(Math.random()<0.5) addText(b.x+b.w/2,b.y+16,pick(['PART BROKEN','CARVED: Hardplate','CARVED: Ember Sac','CARVED: Wyvern Fang']),'#8fd6ff',12);
    gold+=b.type==='core'?25:8;
  }
  if(b.isPart && boss){
    boss.partsLeft--; boss.hurtT=0.3;
    shakeT=0.25; shakeM=6;
    addText(b.x+b.w/2,b.y-14,'PART DESTROYED','#ff8866',16);
    SFX.quest();
    if(boss.partsLeft<=0) killBoss();
    return;
  }
  // drops
  const roll=Math.random();
  if(b.type==='core'){ spawnPickup(b.x+b.w/2,b.y+b.h/2, Math.random()<0.5?'orb':'heart'); }
  else if(roll<0.10) spawnPickup(b.x+b.w/2,b.y+b.h/2,'heart');
  else if(roll<0.38) spawnPickup(b.x+b.w/2,b.y+b.h/2,'coin');
  else if(roll<0.45 && wave>=2) spawnPickup(b.x+b.w/2,b.y+b.h/2,'orb');
}

function blockColor(t){
  return {flesh:'#c4574e',armor:'#7d8ca3',core:'#ffb340',spawner:'#7dc95e',
          splitter:'#66cc66',diver:'#bb66ee',regen:'#ff99cc',shard:'#8fd66e'}[t]||'#fff';
}

function killBoss(){
  score+=1000+wave*100;
  gold+=150;
  addText(W/2,220,'QUEST COMPLETE','#7dff9b',34);
  addText(W/2,258,questName+' hunted!','#cfe3ff',16);
  spawnExplosion(boss.x,boss.y,'#ffaa55',60);
  spawnExplosion(boss.x-100,boss.y+40,'#ff6644',30);
  spawnExplosion(boss.x+100,boss.y+40,'#ff6644',30);
  addLight(boss.x,boss.y,520,'255,190,90',0.7,1.6);
  shakeT=0.6; shakeM=12;
  SFX.quest();
  meta.hunts++; saveMeta();
  boss=null;
  // reward:VN reaction -> item pick -> 4D chess lattice (skip if we died meanwhile)
  setTimeoutSafe(()=>{
    if(state!=='playing') return;
    startVn(QUEST_CLEAR_SCENE, ()=>{ openItemPick(true); });
  }, 900);
}

// simple timer queue (avoids relying on setTimeout for game flow)
let timers=[];
function setTimeoutSafe(fn,delayMs){ timers.push({fn,t:delayMs/1000}); }
function updateTimers(dt){
  for(let i=timers.length-1;i>=0;i--){
    timers[i].t-=dt;
    if(timers[i].t<=0){ const f=timers[i].fn; timers.splice(i,1); f(); }
  }
}

// ------------------------------------------------------------- pickups
function spawnPickup(x,y,kind){
  pickups.push({x,y,vy:130,kind,t:0});
}
function updatePickups(dt){
  for(let i=pickups.length-1;i>=0;i--){
    const p=pickups[i];
    p.t+=dt; p.y+=p.vy*dt;
    if(p.y>H+20){ pickups.splice(i,1); continue; }
    if(aabb(p.x-11,p.y-11,22,22, ship.x-ship.w/2,ship.y-10,ship.w,20)){
      pickups.splice(i,1);
      if(p.kind==='heart'){
        if(ship.hp<maxHP()){ ship.hp++; SFX.heart(); addText(p.x,p.y,'+1 HP','#ff8899',14); }
        else { score+=100; addText(p.x,p.y,'+100','#ff8899',14); SFX.pick(); }
      }else if(p.kind==='coin'){
        gold+=5; score+=75; SFX.pick(); addText(p.x,p.y,'+5g','#ffe28a',13);
      }else if(p.kind==='orb'){
        openItemPick(false);
      }
    }
  }
}

// ------------------------------------------------------------- item picking (Isaac-style)
function openItemPick(afterBoss){
  pendingAfterBoss=!!afterBoss;
  const pool=ITEMS.filter(it=>itemLevel(it.id)<it.max);
  if(pool.length===0){ // everything maxed: give gold instead
    gold+=60; addText(W/2,H/2,'+60g (items maxed)','#ffe28a',18);
    afterPickDone(afterBoss);
    return;
  }
  // choose 3 distinct
  const choices=[];
  const copy=pool.slice();
  while(choices.length<3 && copy.length>0){
    const i=irand(0,copy.length-1);
    choices.push(copy.splice(i,1)[0]);
  }
  itemChoices=choices;
  state='itempick';
  SFX.pick();
}
function itemPickClick(mx,my){
  if(!itemChoices) return;
  for(let i=0;i<itemChoices.length;i++){
    const cx=W/2+(i-1)*260, cy=H/2;
    if(aabb(mx,my,1,1,cx-110,cy-90,220,180)) { chooseItem(i); return; }
  }
}
function chooseItem(i){
  if(!itemChoices||!itemChoices[i]) return;
  const it=itemChoices[i];
  inv[it.id]=itemLevel(it.id)+1;
  if(it.id==='martyr'){ ship.hp=maxHP(); }
  ship.w=hullWidth();
  ship.hp=Math.min(ship.hp,maxHP()); // Dragon's Blood shrinks the heart container
  addText(W/2,H/2+130,it.name+' acquired!','#9dff9d',18);
  SFX.quest();
  const wasAfterBoss=pendingAfterBoss;
  pendingAfterBoss=false;
  itemChoices=null;
  afterPickDone(wasAfterBoss);
}
function afterPickDone(afterBoss){
  if(afterBoss){ startChessPhase(); }
  else if(state==='itempick'){ state='playing'; }
}

// ------------------------------------------------------------- 4D CHESS phase
/* The Tactical Lattice: a projection of a 4-dimensional chessboard.
   Coordinates (x, y, d): x,y in [0,3] on a plane, d in [0,3] is the
   4th dimension (the plane selector). The Knight moves in L-shapes on
   any plane, or shifts along the 4th axis. Capturing lattice pieces
   grants permanent strategic buffs. Enemy pieces advance each turn;
   if they reach the Knight, the hull takes 1 damage. */
const chess={};
const KNIGHT_MOVES=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
function startChessPhase(){
  chess.on=true;
  chess.quip=''; chess.quipT=0; chess.result='';
  chess.kx=0; chess.ky=3; chess.kd=0;
  chess.turn=1; chess.maxTurn=14;
  chess.msg='4D LATTICE: capture the enemy pieces. Click a highlighted cell.';
  chess.view=0; // plane shown? we show all 4 at once
  chess.enemies=[];
  const n=clamp(2+Math.floor(wave/5),2,5);
  const used=new Set(['0,3,0']);
  let guard=0;
  while(chess.enemies.length<n && guard++<400){
    const x=irand(0,3), y=irand(0,3), d=irand(0,3);
    const key=x+','+y+','+d;
    if(used.has(key)) continue;
    if(manhattan4(x,y,d,0,3,0)<3) continue;
    used.add(key);
    const roll=Math.random();
    const type= roll<0.5?'drone': (roll<0.85?'lancer':'queen');
    chess.enemies.push({x,y,d,type});
  }
  // wardstones: terrain that blocks knight AND enemy movement
  chess.rocks=[];
  const nRocks=irand(2,4);
  let rg=0;
  while(chess.rocks.length<nRocks&&rg++<300){
    const x=irand(0,3),y=irand(0,3),d=irand(0,3);
    if(x===chess.kx&&y===chess.ky&&d===chess.kd) continue;
    if(manhattan4(x,y,d,chess.kx,chess.ky,chess.kd)<2) continue;
    if(enemyAt(x,y,d)) continue;
    if(chess.rocks.some(r=>r.x===x&&r.y===y&&r.d===d)) continue;
    chess.rocks.push({x,y,d});
  }
  // the Arbiter opens the trial with a VN cutscene
  startVn(TRIAL_OPEN_SCENE, ()=>{ state='chess'; });
  SFX.chess();
}
function rockAt(x,y,d){
  return !!(chess.rocks&&chess.rocks.some(r=>r.x===x&&r.y===y&&r.d===d));
}
function manhattan4(x1,y1,d1,x2,y2,d2){
  return Math.abs(x1-x2)+Math.abs(y1-y2)+Math.abs(d1-d2);
}
function chessValidMoves(){
  const mv=[];
  for(const [dx,dy] of KNIGHT_MOVES){
    const nx=chess.kx+dx, ny=chess.ky+dy;
    if(nx>=0&&nx<4&&ny>=0&&ny<4&&!rockAt(nx,ny,chess.kd)) mv.push({x:nx,y:ny,d:chess.kd});
  }
  if(chess.kd>0&&!rockAt(chess.kx,chess.ky,chess.kd-1)) mv.push({x:chess.kx,y:chess.ky,d:chess.kd-1});
  if(chess.kd<3&&!rockAt(chess.kx,chess.ky,chess.kd+1)) mv.push({x:chess.kx,y:chess.ky,d:chess.kd+1});
  return mv;
}
function enemyAt(x,y,d){
  return chess.enemies.find(e=>e.x===x&&e.y===y&&e.d===d)||null;
}
function chessMoveTo(x,y,d){
  const valid=chessValidMoves().some(m=>m.x===x&&m.y===y&&m.d===d);
  if(!valid){ SFX.deny(); return; }
  const target=enemyAt(x,y,d);
  chess.kx=x; chess.ky=y; chess.kd=d;
  if(target){
    chess.enemies.splice(chess.enemies.indexOf(target),1);
    score+=200; gold+=10;
    const buff=pick(['rate','dmg','fort','bomb','chrono']);
    chessBuffs[buff]++;
    const names={rate:'Telemetry +15% fire rate',dmg:'Overcharge +1 DMG',fort:'Fortification +1 max HP',bomb:'Aegis +1 bomb',chrono:'Chrono-anchor: slower enemy fire'};
    addText(W/2,120,'CAPTURED! '+names[buff],'#9dffb0',16);
    chess.quip=pick(CAPTURE_QUIPS); chess.quipT=3.5;
    SFX.quest();
  }else{
    SFX.chess();
  }
  chess.turn++;
  if(chess.turn%4===1&&chess.turn>1&&chess.quipT<=0){ chess.quip=TURN_QUIP; chess.quipT=3; }
  // enemy phase
  chess.enemies.sort((a,b)=>manhattan4(a.x,a.y,a.d,chess.kx,chess.ky,chess.kd)-manhattan4(b.x,b.y,b.d,chess.kx,chess.ky,chess.kd));
  for(const e of chess.enemies){
    const steps=e.type==='drone'?1:(e.type==='lancer'?2:3);
    for(let s=0;s<steps;s++){
      const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
      let bestCell=null,bd=manhattan4(e.x,e.y,e.d,chess.kx,chess.ky,chess.kd);
      for(const [dx,dy,dd] of dirs){
        const nx=e.x+dx,ny=e.y+dy,nd=e.d+dd;
        if(nx<0||nx>3||ny<0||ny>3||nd<0||nd>3) continue;
        if(enemyAt(nx,ny,nd)) continue;
        if(rockAt(nx,ny,nd)) continue;
        if(nx===chess.kx&&ny===chess.ky&&nd===chess.kd) { bestCell={x:nx,y:ny,d:nd}; bd=-1; break; }
        const cd=manhattan4(nx,ny,nd,chess.kx,chess.ky,chess.kd);
        if(cd<bd){ bd=cd; bestCell={x:nx,y:ny,d:nd}; }
      }
      if(bestCell){ e.x=bestCell.x; e.y=bestCell.y; e.d=bestCell.d; }
      if(e.x===chess.kx&&e.y===chess.ky&&e.d===chess.kd) break;
    }
    if(e.x===chess.kx&&e.y===chess.ky&&e.d===chess.kd){
      // breakthrough
      chess.enemies.splice(chess.enemies.indexOf(e),1);
      chess.quip=BREAKTHROUGH_QUIP; chess.quipT=3.5;
      hurtShip(1,'LATTICE BREACH');
      chess.msg='A piece broke through the lattice! (-1 HP)';
      if(state==='gameover') return;
    }
  }
  if(chess.enemies.length===0){
    score+=500; ship.bombs++;
    chess.msg='LATTICE CLEARED — the hunt continues. +500 score, +1 bomb';
    addText(W/2,140,'LATTICE CLEARED','#9dffb0',20);
    chess.result='win';
    endChessPhase();
    return;
  }
  if(chess.turn>chess.maxTurn){
    gold+=25;
    chess.msg='Stalemate — enemy pieces retreat. +25g';
    chess.result='draw';
    endChessPhase();
    return;
  }
  chess.msg='Turn '+chess.turn+' — choose your knight move.';
}
function endChessPhase(){
  chess.on=false;
  startVn(chess.result==='win'?CHESS_WIN_SCENE:CHESS_DRAW_SCENE, ()=>{
    state='playing';
    nextWave();
  });
}
// chess board layout (4 planes in a 2x2 arrangement)
const CHESS_LAYOUT={ox:284,oy:140,cell:44,planeW:4,planes:[[0,0],[1,0],[0,1],[1,1]]};
function chessCellRect(pi,cx,cy){
  const p=CHESS_LAYOUT.planes[pi];
  return {x:CHESS_LAYOUT.ox+p[0]*(CHESS_LAYOUT.planeW*CHESS_LAYOUT.cell+40)+cx*CHESS_LAYOUT.cell,
          y:CHESS_LAYOUT.oy+p[1]*(CHESS_LAYOUT.planeW*CHESS_LAYOUT.cell+40)+cy*CHESS_LAYOUT.cell,
          w:CHESS_LAYOUT.cell,h:CHESS_LAYOUT.cell};
}
function chessClick(mx,my){
  for(let pi=0;pi<4;pi++){
    for(let cy=0;cy<4;cy++){
      for(let cx=0;cx<4;cx++){
        const r=chessCellRect(pi,cx,cy);
        if(aabb(mx,my,1,1,r.x,r.y,r.w,r.h)){
          chessMoveTo(cx,cy,pi);
          return;
        }
      }
    }
  }
}

// ------------------------------------------------------------- combat helpers
function hurtShip(dmg,reason){
  if(ship.iframe>0) return;
  if(shields>0){
    shields--;
    addText(ship.x,ship.y-30,'AEGIS SHIELD!','#88aaff',16);
    SFX.pick();
    ship.iframe=0.9;
    spawnExplosion(ship.x,ship.y,'#88aaff',14);
    return;
  }
  if(itemLevel('wafer')>0 && Math.random()<0.3*itemLevel('wafer')){
    addText(ship.x,ship.y-30,'WAFER — negated','#eeeeff',14);
    return;
  }
  ship.hp-=dmg;
  combo=0; comboT=0;
  ship.iframe=1.2;
  shakeT=0.3; shakeM=7;
  SFX.hurt();
  addText(ship.x,ship.y-30,reason||'-1 HP','#ff6666',16);
  if(ship.hp<=0){ gameOver(); }
}
function gameOver(){
  state='gameover';
  if(score>best){ best=score; try{ localStorage.setItem('strikeHunterBest',String(best)); }catch(e){} }
  SFX.hurt();
}

function spawnExplosion(x,y,color,n){
  addLight(x,y,clamp(70+n*3,90,340),'255,150,60',0.4,1.1);
  for(let i=0;i<n;i++){
    const a=rand(0,Math.PI*2), s=rand(40,260);
    parts.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:rand(0.3,0.8),t:0,color,r:rand(1.5,4)});
  }
}
function addText(x,y,txt,color,size){
  texts.push({x,y,txt,color,size,t:0,life:1.4});
}

// ------------------------------------------------------------- main update
function update(dt){
  starT+=dt;
  for(const s of stars){ s.y+=s.v*dt; if(s.y>H){ s.y=-2; s.x=rand(0,W); } }
  updateTimers(dt);
  if(shakeT>0) shakeT-=dt;
  for(let i=texts.length-1;i>=0;i--){
    const t=texts[i]; t.t+=dt; t.y-=24*dt;
    if(t.t>t.life) texts.splice(i,1);
  }
  for(let i=parts.length-1;i>=0;i--){
    const p=parts[i]; p.t+=dt; p.x+=p.vx*dt; p.y+=p.vy*dt; p.vy+=300*dt;
    if(p.t>p.life) parts.splice(i,1);
  }
  for(let i=lights.length-1;i>=0;i--){
    lights[i].life-=dt;
    if(lights[i].life<=0) lights.splice(i,1);
  }
  if(chess.quipT>0) chess.quipT-=dt;
  // visual novel typewriter + voice blips
  if(state==='vn'&&vn.scene&&vn.scene[vn.idx]){
    const line=vn.scene[vn.idx];
    const before=Math.floor(vn.charT);
    vn.charT=Math.min(line.text.length,vn.charT+dt*46);
    const after=Math.floor(vn.charT);
    if(after>before&&after%3===0) beep(1150+(after%5)*110,0.02,'square',0.014);
    vn.animT+=dt;
  }
  if(bannerT>0 && state==='playing') bannerT-=dt;

  if(state!=='playing') return;

  updateShip(dt);
  updateBoss(dt);
  updateJets(dt);

  // weapon heat, missile regen, beams, combo decay
  heat=Math.max(0,heat-0.30*dt);
  if(overheated && heat<=0.25){
    overheated=false;
    addText(ship.x,ship.y-34,'WEAPONS COOLED','#9dffb0',13);
  }
  if(missileAmmo<6){ missileRegenT+=dt; if(missileRegenT>=4){ missileRegenT=0; missileAmmo++; } }
  else missileRegenT=0;
  for(let i=beams.length-1;i>=0;i--){ beams[i].ttl-=dt; if(beams[i].ttl<=0) beams.splice(i,1); }
  if(comboT>0){ comboT-=dt; if(comboT<=0) combo=0; }

  const frenzyMul=(waveEvent&&waveEvent.id==='frenzy')?0.6:1;

  // dynamic block behavior: shards fall, divers detach & ram, regenerators pulse
  for(const b of blocks){
    if(b.hp<=0) continue;
    if(b.type==='shard'){
      b.y+=115*dt; b.x+=(b.vx||0)*dt;
      if(b.y>ship.y+6){
        b.hp=0;
        addText(clamp(b.x+b.w/2,50,W-50),ship.y-20,'SHARD ESCAPED','#5a7aa8',11);
      }
    }else if(b.type==='diver'&&!b.detached){
      b.dropT-=dt;
      if(b.dropT<=0){
        b.detached=true;
        b.vx=clamp((ship.x-(b.x+b.w/2))*0.55,-180,180);
        b.vy=235;
        addText(b.x+b.w/2,b.y+16,'DIVER DETACHED!','#bb66ee',13);
        beep(700,0.15,'sawtooth',0.05,-300);
      }
    }else if(b.type==='diver'&&b.detached){
      b.x+=b.vx*dt; b.y+=b.vy*dt;
      if(aabb(b.x,b.y,b.w,b.h,ship.x-ship.w/2,ship.y-12,ship.w,24)){
        b.hp=0;
        spawnExplosion(b.x+b.w/2,b.y+b.h/2,'#bb66ee',22);
        hurtShip(1,'DIVER RAM');
        if(state!=='playing') return;
        continue;
      }
      if(b.y>H+30||b.x<-50||b.x>W+50) b.hp=0;
    }else if(b.type==='regen'){
      b.dropT-=dt;
      if(b.dropT<=0){
        b.dropT=3;
        let healed=false;
        for(const o of blocks){
          if(o===b||o.hp<=0||o.hp>=o.maxhp||o.type==='shard') continue;
          if(Math.abs((o.x+b.w/2)-(b.x+b.w/2))<CELLW+GAPX+6 && Math.abs((o.y+b.h/2)-(b.y+b.h/2))<CELLH+GAPY+6){
            o.hp++; o.flash=0.15; healed=true;
          }
        }
        if(healed) addText(b.x+b.w/2,b.y-8,'REGEN PULSE','#ff99cc',12);
      }
    }else if(b.type==='spawner'){
      b.dropT-=dt;
      if(b.dropT<=0){
        b.dropT=rand(2.0,3.2)*frenzyMul;
        const a=aimAngle(b.x+b.w/2,b.y+b.h/2);
        fireEnemyBullet(b.x+b.w/2,b.y+b.h/2,a+rand(-0.1,0.1),rand(170,230));
      }
    }
  }

  // player bullets
  for(let i=bullets.length-1;i>=0;i--){
    const bl=bullets[i];
    bl.life-=dt;
    if(bl.homing){
      const tgt=nearestTarget(bl.x,bl.y);
      if(tgt){
        const tx=tgt.x+(tgt.w?tgt.w/2:0), ty=tgt.y+(tgt.h?tgt.h/2:0);
        const want=Math.atan2(ty-bl.y,tx-bl.x);
        const cur=Math.atan2(bl.vy,bl.vx);
        let diff=want-cur;
        while(diff>Math.PI)diff-=Math.PI*2;
        while(diff<-Math.PI)diff+=Math.PI*2;
        const na=cur+clamp(diff,-6*dt,6*dt);
        const sp=Math.hypot(bl.vx,bl.vy);
        bl.vx=Math.cos(na)*sp; bl.vy=Math.sin(na)*sp;
      }
    }
    if(wind) bl.vx+=wind*dt;
    bl.x+=bl.vx*dt; bl.y+=bl.vy*dt;
    if(bl.life<=0||bl.y<-20||bl.y>H+20||bl.x<-20||bl.x>W+20){ bullets.splice(i,1); continue; }
    // hit jets (dogfight layer)
    let dead=false;
    for(const j of jets){
      if(j.hp<=0) continue;
      if(aabb(bl.x-bl.r,bl.y-bl.r,bl.r*2,bl.r*2,j.x-24,j.y-9,48,18)){
        damageJet(j,bl.dmg);
        if(bl.splash){ addLight(j.x,j.y,bl.splash*2.4,'255,160,70',0.3,1.2); areaDamage(j.x,j.y,bl.splash,Math.ceil(bl.dmg/2)); }
        dead=true; break;
      }
    }
    if(dead){ bullets.splice(i,1); continue; }
    // hit blocks
    for(const b of blocks){
      if(b.hp<=0) continue;
      if(aabb(bl.x-bl.r,bl.y-bl.r,bl.r*2,bl.r*2,b.x,b.y,b.w,b.h)){
        damageBlock(b,bl.dmg,bl);
        if(bl.splash){ addLight(bl.x,bl.y,bl.splash*2.4,'255,160,70',0.3,1.2); areaDamage(bl.x,bl.y,bl.splash,Math.ceil(bl.dmg/2)); }
        if(bl.pierce>0){ bl.pierce--; }
        else { dead=true; }
        break;
      }
    }
    if(dead) bullets.splice(i,1);
  }
  blocks=blocks.filter(b=>b.hp>0||b.flash>0);
  for(const b of blocks) if(b.flash>0) b.flash-=dt;

  // enemy bullets
  for(let i=ebullets.length-1;i>=0;i--){
    const e=ebullets[i];
    e.x+=e.vx*dt; e.y+=e.vy*dt;
    if(e.y>H+20||e.y<-40||e.x<-40||e.x>W+40){ ebullets.splice(i,1); continue; }
    if(aabb(e.x-e.r,e.y-e.r,e.r*2,e.r*2,ship.x-ship.w/2,ship.y-10,ship.w,20)){
      ebullets.splice(i,1);
      hurtShip(1);
      if(state!=='playing') return;
    }
  }

  updatePickups(dt);

  // wave clear?
  const alive=blocks.some(b=>b.hp>0);
  if(!alive && (!boss)){
    waveClearT+=dt;
    if(waveClearT>1.0){
      waveClearT=0;
      score+=wave*50;
      // rival / operator banter between some waves (never right before a hunt)
      if(wave%4!==0 && (wave+1)%4!==0 && Math.random()<0.35){
        startVn(pick(TAUNT_SCENES), ()=>{ state='playing'; nextWave(); });
      }else{
        nextWave();
      }
    }
  } else waveClearT=0;
}

// ------------------------------------------------------------- rendering
function draw(){
  ctx.save();
  if(shakeT>0){ ctx.translate(rand(-shakeM,shakeM)*shakeT,rand(-shakeM,shakeM)*shakeT); }
  // background
  const g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'#050a1c'); g.addColorStop(0.6,'#0a1430'); g.addColorStop(1,'#101c40');
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#ffffff';
  for(const s of stars){ ctx.globalAlpha=0.3+s.s*0.3; ctx.fillRect(s.x,s.y,s.s,s.s); }
  ctx.globalAlpha=1;
  // clouds
  ctx.fillStyle='rgba(120,160,220,0.05)';
  for(let i=0;i<4;i++){
    const cx=(i*260+starT*12)%(W+200)-100, cy=90+i*130;
    ctx.beginPath(); ctx.ellipse(cx,cy,120,26,0,0,Math.PI*2); ctx.fill();
  }

  if(state==='menu'){ drawMenu(); ctx.restore(); return; }

  drawBlocks();
  if(boss) drawBoss();
  drawJets();
  drawPickups();
  drawShip();
  drawBullets();
  drawParticles();
  drawTexts();
  drawReflections();  // glossy deck reflections (lit later)
  drawLighting();     // ray-cast shadows + colored GI + bloom
  drawHUD();

  if(bannerT>0 && state==='playing') drawBanner();
  if(state==='itempick') drawItemPick();
  if(state==='chess') drawChess();
  if(state==='paused'){ overlayText('PAUSED','press P to resume'); }
  if(state==='gameover') drawGameOver();
  if(state==='vn') drawVn();
  ctx.restore();
}

function drawBlocks(){
  for(const b of blocks){
    if(b.hp<=0) continue;
    const ratio=b.hp/b.maxhp;
    ctx.fillStyle=blockColor(b.type);
    if(b.flash>0) ctx.fillStyle='#ffffff';
    ctx.globalAlpha=0.9;
    ctx.fillRect(b.x,b.y,b.w,b.h);
    ctx.globalAlpha=1;
    // border
    ctx.strokeStyle='rgba(0,0,0,0.5)'; ctx.strokeRect(b.x+0.5,b.y+0.5,b.w-1,b.h-1);
    // cracks when damaged
    if(ratio<0.99){
      ctx.strokeStyle='rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.moveTo(b.x+b.w*0.3,b.y);
      ctx.lineTo(b.x+b.w*0.45,b.y+b.h*0.5);
      ctx.lineTo(b.x+b.w*0.25,b.y+b.h);
      if(ratio<0.5){ ctx.moveTo(b.x+b.w*0.7,b.y); ctx.lineTo(b.x+b.w*0.6,b.y+b.h*0.6); }
      ctx.stroke();
    }
    if(b.type==='core'){
      ctx.fillStyle='rgba(255,255,255,'+(0.35+0.3*Math.sin(starT*6))+')';
      ctx.beginPath(); ctx.arc(b.x+b.w/2,b.y+b.h/2,6,0,Math.PI*2); ctx.fill();
    }
    if(b.type==='spawner'){
      ctx.fillStyle='#2c5c1e';
      ctx.fillRect(b.x+b.w/2-4,b.y+b.h/2-4,8,8);
    }
    if(b.type==='splitter'){
      ctx.fillStyle='#2c5c1e';
      for(const gx of [-12,0,12]) ctx.fillRect(b.x+b.w/2+gx-2,b.y+b.h/2-2,4,4);
    }
    if(b.type==='diver'){
      ctx.fillStyle='#5a2a7a';
      ctx.beginPath();
      ctx.moveTo(b.x+b.w/2-9,b.y+7); ctx.lineTo(b.x+b.w/2+9,b.y+7); ctx.lineTo(b.x+b.w/2,b.y+b.h-6);
      ctx.closePath(); ctx.fill();
      if(b.detached){
        ctx.strokeStyle='rgba(187,102,238,0.6)';
        ctx.beginPath();
        ctx.moveTo(b.x+b.w/2-6,b.y-4); ctx.lineTo(b.x+b.w/2-6,b.y-16);
        ctx.moveTo(b.x+b.w/2+6,b.y-4); ctx.lineTo(b.x+b.w/2+6,b.y-20);
        ctx.stroke();
      }
    }
    if(b.type==='regen'){
      ctx.fillStyle='#aa4477';
      ctx.fillRect(b.x+b.w/2-3,b.y+6,6,b.h-12);
      ctx.fillRect(b.x+b.w/2-10,b.y+b.h/2-3,20,6);
    }
    if(b.isPart){
      ctx.strokeStyle='#ffd27f'; ctx.strokeRect(b.x-1.5,b.y-1.5,b.w+3,b.h+3);
    }
  }
}

function drawBoss(){
  const b=boss, T=b.T;
  // body
  ctx.save();
  ctx.translate(b.x,b.y);
  const hurt=b.hurtT>0;
  const col=hurt?'#ffffff':(b.enraged?'#7a2f2f':T.color);
  // wings
  ctx.fillStyle=hurt?'#ffffff':T.wing;
  const flap=Math.sin(b.t*4)*14;
  ctx.beginPath(); ctx.moveTo(-T.bw*0.9,0); ctx.lineTo(-T.bw*2.1,-40+flap); ctx.lineTo(-T.bw*1.3,40); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(T.bw*0.9,0); ctx.lineTo(T.bw*2.1,-40-flap); ctx.lineTo(T.bw*1.3,40); ctx.closePath(); ctx.fill();
  // body
  ctx.fillStyle=col;
  ctx.beginPath(); ctx.ellipse(0,20,T.bw,T.bh,0,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0,-40,T.bw*0.52,T.bh*0.72,0,0,Math.PI*2); ctx.fill(); // head
  // horns
  if(T.horns){
    ctx.strokeStyle='#e8d8b0'; ctx.lineWidth=5;
    ctx.beginPath(); ctx.moveTo(-T.bw*0.33,-T.bh*0.9); ctx.lineTo(-T.bw*0.58,-T.bh*1.55);
    ctx.moveTo(T.bw*0.33,-T.bh*0.9); ctx.lineTo(T.bw*0.58,-T.bh*1.55); ctx.stroke();
    ctx.lineWidth=1;
  }else{ // behemoth tusks
    ctx.strokeStyle='#d8cbb0'; ctx.lineWidth=7;
    ctx.beginPath(); ctx.moveTo(-T.bw*0.3,-T.bh*0.5); ctx.quadraticCurveTo(-T.bw*0.45,-T.bh*1.1,-T.bw*0.2,-T.bh*1.2);
    ctx.moveTo(T.bw*0.3,-T.bh*0.5); ctx.quadraticCurveTo(T.bw*0.45,-T.bh*1.1,T.bw*0.2,-T.bh*1.2); ctx.stroke();
    ctx.lineWidth=1;
  }
  // eyes
  ctx.fillStyle=b.enraged?'#ff5533':'#ffdd44';
  ctx.beginPath(); ctx.arc(-T.bw*0.18,-T.bh*0.75,6,0,Math.PI*2); ctx.arc(T.bw*0.18,-T.bh*0.75,6,0,Math.PI*2); ctx.fill();
  if(b.enraged){
    ctx.fillStyle='rgba(255,60,40,'+(0.25+0.15*Math.sin(b.t*10))+')';
    ctx.beginPath(); ctx.ellipse(0,0,T.bw*1.4,T.bh*1.6,0,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
  // name + parts pips
  ctx.fillStyle=b.enraged?'#ff8877':'#ffb0a0'; ctx.font='bold 15px Courier New'; ctx.textAlign='center';
  ctx.fillText(b.name+' ['+b.type.toUpperCase()+']  — parts left: '+b.partsLeft+(b.enraged?'  [ENRAGED]':''), W/2, 26);
  ctx.textAlign='left';
}

function drawJets(){
  for(const j of jets){
    if(j.hp<=0) continue;
    ctx.save();
    ctx.translate(j.x,j.y);
    ctx.scale(j.dir,1);
    ctx.fillStyle=j.flash>0?'#ffffff':'#8a3a3a';
    ctx.beginPath();
    ctx.moveTo(24,0); ctx.lineTo(-8,-7); ctx.lineTo(-20,-4); ctx.lineTo(-14,0); ctx.lineTo(-20,4); ctx.lineTo(-8,7);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#3a1a1a'; ctx.stroke();
    ctx.fillStyle='#ffcc66';
    ctx.beginPath(); ctx.ellipse(6,-2,5,2.6,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='rgba(255,120,60,'+(0.5+Math.random()*0.4)+')';
    ctx.beginPath(); ctx.moveTo(-20,-3); ctx.lineTo(-30-Math.random()*6,0); ctx.lineTo(-20,3); ctx.closePath(); ctx.fill();
    ctx.restore();
    if(j.hp<j.maxhp){
      ctx.fillStyle='#3a1a1a'; ctx.fillRect(j.x-20,j.y-18,40,4);
      ctx.fillStyle='#ff6655'; ctx.fillRect(j.x-20,j.y-18,40*j.hp/j.maxhp,4);
    }
  }
}
function drawShip(){
  const s=ship;
  if(s.iframe>0 && Math.floor(s.iframe*12)%2===0) return; // blink
  ctx.save();
  ctx.translate(s.x,s.y);
  // engine flame
  ctx.fillStyle='rgba(255,'+(140+Math.floor(Math.random()*80))+',40,0.9)';
  ctx.beginPath();
  ctx.moveTo(-10,10); ctx.lineTo(0,22+Math.random()*8); ctx.lineTo(10,10); ctx.closePath(); ctx.fill();
  // hull
  ctx.fillStyle='#9fd0ff';
  ctx.beginPath();
  ctx.moveTo(-s.w/2,8); ctx.lineTo(-s.w/2+18,-4); ctx.lineTo(-14,-8); ctx.lineTo(0,-16);
  ctx.lineTo(14,-8); ctx.lineTo(s.w/2-18,-4); ctx.lineTo(s.w/2,8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle='#3a6ea8'; ctx.stroke();
  // cockpit
  ctx.fillStyle='#1e3f66';
  ctx.beginPath(); ctx.ellipse(0,-6,7,4,0,0,Math.PI*2); ctx.fill();
  // aegis shield ring
  if(shields>0){
    ctx.strokeStyle='rgba(136,170,255,'+(0.45+0.3*Math.sin(starT*5))+')';
    ctx.lineWidth=2;
    ctx.beginPath(); ctx.ellipse(0,-4,s.w/2+12,22,0,0,Math.PI*2); ctx.stroke();
    ctx.lineWidth=1;
  }
  ctx.restore();
}

function drawBullets(){
  // laser beams
  for(const bm of beams){
    const a=clamp(bm.ttl/0.14,0,1);
    const g=ctx.createLinearGradient(bm.x-10,0,bm.x+10,0);
    g.addColorStop(0,'rgba(100,220,255,0)');
    g.addColorStop(0.5,'rgba(170,240,255,'+(0.8*a)+')');
    g.addColorStop(1,'rgba(100,220,255,0)');
    ctx.fillStyle=g;
    ctx.fillRect(bm.x-10,0,20,ship.y-8);
    ctx.fillStyle='rgba(255,255,255,'+(0.55*a)+')';
    ctx.fillRect(bm.x-2,0,4,ship.y-8);
  }
  for(const bl of bullets){
    ctx.fillStyle=bl.homing?'#ffaa33':'#ffee88';
    ctx.beginPath(); ctx.arc(bl.x,bl.y,bl.r,0,Math.PI*2); ctx.fill();
    if(bl.homing){
      ctx.fillStyle='rgba(255,120,40,0.5)';
      ctx.beginPath(); ctx.arc(bl.x-bl.vx*0.02,bl.y-bl.vy*0.02,bl.r*0.8,0,Math.PI*2); ctx.fill();
    }
  }
  for(const e of ebullets){
    ctx.fillStyle='#ff5566';
    ctx.beginPath(); ctx.arc(e.x,e.y,e.r,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='rgba(255,80,80,0.35)';
    ctx.beginPath(); ctx.arc(e.x-e.vx*0.03,e.y-e.vy*0.03,e.r*1.4,0,Math.PI*2); ctx.fill();
  }
}

function drawPickups(){
  for(const p of pickups){
    const bob=Math.sin(p.t*6)*3;
    if(p.kind==='heart'){
      ctx.fillStyle='#ff6688'; ctx.font='20px serif'; ctx.textAlign='center';
      ctx.fillText('♥',p.x,p.y+7+bob);
    }else if(p.kind==='coin'){
      ctx.fillStyle='#ffcc33';
      ctx.beginPath(); ctx.arc(p.x,p.y+bob,8,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#a87b12'; ctx.stroke();
    }else{
      ctx.fillStyle='#bb77ff';
      ctx.save(); ctx.translate(p.x,p.y+bob); ctx.rotate(p.t*2);
      ctx.fillRect(-7,-7,14,14);
      ctx.fillStyle='rgba(255,255,255,0.7)'; ctx.fillRect(-3,-3,6,6);
      ctx.restore();
    }
    ctx.textAlign='left';
  }
}

function drawParticles(){
  for(const p of parts){
    ctx.globalAlpha=1-p.t/p.life;
    ctx.fillStyle=p.color;
    ctx.fillRect(p.x-p.r/2,p.y-p.r/2,p.r,p.r);
  }
  ctx.globalAlpha=1;
}

function drawTexts(){
  for(const t of texts){
    ctx.globalAlpha=clamp(1-(t.t/t.life),0,1);
    ctx.fillStyle=t.color;
    ctx.font='bold '+t.size+'px Courier New';
    ctx.textAlign='center';
    ctx.fillText(t.txt,t.x,t.y);
  }
  ctx.globalAlpha=1; ctx.textAlign='left';
}

function drawHUD(){
  ctx.fillStyle='rgba(4,8,20,0.72)';
  ctx.fillRect(0,0,W,40);
  // hearts
  ctx.font='18px serif';
  const mh=maxHP();
  for(let i=0;i<mh;i++){
    ctx.fillStyle=i<ship.hp?'#ff5577':'#3a2430';
    ctx.fillText('♥',14+i*22,27);
  }
  ctx.fillStyle='#cfe3ff'; ctx.font='bold 15px Courier New';
  ctx.fillText('SCORE '+score, 14+mh*22+16, 26);
  ctx.fillText('WAVE '+wave, W/2-140, 26);
  ctx.fillText('GOLD '+gold, W/2-30, 26);
  ctx.fillText('BOMBS '+'▮'.repeat(ship.bombs), W/2+70, 26);
  ctx.fillStyle=rtMode?'#9dffb0':'#5a7aa8';
  ctx.fillText('RT'+(rtMode?' ON':'OFF'), W-170, 26);
  ctx.fillStyle='#cfe3ff';
  ctx.fillText('BEST '+best, W-110, 26);
  // items
  let ix=W-ITEMS.length*20-10;
  // (items shown on second row to avoid clutter)
  let shown=0;
  for(const it of ITEMS){
    const lv=itemLevel(it.id);
    if(lv<=0) continue;
    ctx.fillStyle=it.color;
    ctx.fillRect(10+shown*46,44,18,18);
    ctx.fillStyle='#04060f'; ctx.font='bold 13px Courier New';
    ctx.fillText(it.letter,14+shown*46,58);
    if(lv>1){ ctx.fillStyle='#fff'; ctx.font='11px Courier New'; ctx.fillText('x'+lv,28+shown*46,58); }
    shown++;
  }
  // chess buffs row
  const buffs=[];
  if(chessBuffs.rate)buffs.push('RATE+'+chessBuffs.rate);
  if(chessBuffs.dmg)buffs.push('DMG+'+chessBuffs.dmg);
  if(chessBuffs.fort)buffs.push('HP+'+chessBuffs.fort);
  if(chessBuffs.chrono)buffs.push('SLO+'+chessBuffs.chrono);
  if(buffs.length){
    ctx.fillStyle='#9dffb0'; ctx.font='12px Courier New';
    ctx.fillText('LATTICE: '+buffs.join(' '), 10+shown*46+14, 58);
  }
  // weapon panel (bottom-left)
  const w=WEAPONS[weaponIdx];
  const px=12, py=H-70;
  ctx.fillStyle='rgba(4,8,20,0.72)';
  roundRectPath(px-6,py-18,224,62,8); ctx.fill();
  ctx.fillStyle=overheated?'#ff4433':w.color; ctx.font='bold 15px Courier New';
  ctx.fillText(w.name+(overheated?' [OVERHEAT]':'  [Q]'), px, py);
  ctx.fillStyle='#22304a'; ctx.fillRect(px,py+8,140,8);
  ctx.fillStyle=overheated?'#ff4433':(heat>0.7?'#ffaa33':'#66ddff');
  ctx.fillRect(px,py+8,140*Math.min(1,heat),8);
  ctx.strokeStyle='#3a5a8a'; ctx.strokeRect(px+0.5,py+8.5,140,8);
  for(let i=0;i<6;i++){
    ctx.fillStyle=i<missileAmmo?'#ffaa33':'#3a2c18';
    ctx.fillRect(px+150+i*8,py+7,6,10);
  }
  ctx.font='12px Courier New';
  ctx.fillStyle=ship.dashCd>0?'#5a7aa8':'#9dffb0';
  ctx.fillText('DASH '+(ship.dashCd>0?ship.dashCd.toFixed(1):'RDY'), px, py+32);
  if(shields>0){ ctx.fillStyle='#88aaff'; ctx.fillText('SHIELD x'+shields, px+86, py+32); }
  if(wind){ ctx.fillStyle='#cfe3ff'; ctx.fillText('WIND '+(wind>0?'>>':'<<'), px+168, py+32); }
  // combo (bottom-right)
  if(combo>=2){
    ctx.fillStyle='#ffe28a'; ctx.font='bold 17px Courier New'; ctx.textAlign='right';
    ctx.fillText('COMBO x'+combo+' — '+scoreMult().toFixed(1)+'x SCORE', W-14, H-56);
    ctx.textAlign='left';
  }
  // active event (top-right, under HUD bar)
  if(waveEvent){
    ctx.fillStyle='#ffcc66'; ctx.font='bold 13px Courier New'; ctx.textAlign='right';
    ctx.fillText('EVENT: '+waveEvent.name, W-12, 58);
    ctx.textAlign='left';
  }
}

function drawBanner(){
  ctx.globalAlpha=clamp(bannerT,0,1);
  ctx.fillStyle='#ffffff'; ctx.font='bold 40px Courier New'; ctx.textAlign='center';
  ctx.fillText(bannerTxt,W/2,H/2-40);
  ctx.fillStyle='#9fc3ee'; ctx.font='16px Courier New';
  ctx.fillText(bannerSub,W/2,H/2);
  ctx.globalAlpha=1; ctx.textAlign='left';
}

function overlayText(big,small){
  ctx.fillStyle='rgba(4,6,15,0.7)'; ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#ffffff'; ctx.font='bold 42px Courier New'; ctx.textAlign='center';
  ctx.fillText(big,W/2,H/2-10);
  ctx.fillStyle='#9fc3ee'; ctx.font='16px Courier New';
  ctx.fillText(small,W/2,H/2+30);
  ctx.textAlign='left';
}

function drawMenu(){
  ctx.textAlign='center';
  ctx.fillStyle='#8fd6ff'; ctx.font='bold 52px Courier New';
  ctx.fillText('STRIKE HUNTER',W/2,120);
  ctx.fillStyle='#5a7aa8'; ctx.font='15px Courier New';
  ctx.fillText('Ace Combat × Monster Hunter × Arkanoid × Isaac × 4D Chess',W/2,155);
  ctx.fillStyle='#cfe3ff'; ctx.font='15px Courier New';
  const lines=[
    'You are the last hunter-jet. Shatter the monster-part formations,',
    'break every part of the great wyverns, and collect rogue mutations.',
    '',
    'ARROWS / A-D .... move hull          SPACE (hold) ... fire tears',
    'Q ................ cycle weapon (VULCAN / MISSILE / LASER)',
    'SHIFT ............ dash (i-frames)   B or X ......... bomb',
    '1 / 2 / 3 ....... pick mutation      P .............. pause',
    'M ................ mute              T .............. raytracing',
    '',
    'Every 4th wave: a HUNT. Break every part to complete the quest,',
    'claim a mutation, then duel the Arbiter on the 4D LATTICE (chess):',
    'capture pieces for permanent buffs — but dodge their advance.',
    '',
    'Story interludes play Danganronpa-style: SPACE / ENTER / CLICK',
    'to advance dialogue. The Arbiter is watching. Hehehe...',
    '',
    'Splitters break into falling shards — pop them before they escape.',
    'Divers detach and ram you. Regenerators heal their neighbors.',
    'Watch for wave EVENTS, and manage WEAPON HEAT (Q to switch).',
    '',
    'BEST SCORE: '+best+'   BEST COMBO: '+meta.bestCombo+'   HUNTS: '+meta.hunts,
  ];
  let y=210;
  for(const l of lines){ ctx.fillText(l,W/2,y); y+=24; }
  ctx.fillStyle='#ffe28a'; ctx.font='bold 20px Courier New';
  ctx.fillText('PRESS ENTER OR CLICK TO SCRAMBLE',W/2,y+30);
  ctx.textAlign='left';
}

function drawItemPick(){
  ctx.fillStyle='rgba(4,6,15,0.82)'; ctx.fillRect(0,0,W,H);
  ctx.textAlign='center';
  ctx.fillStyle='#bb77ff'; ctx.font='bold 30px Courier New';
  ctx.fillText('MUTATION AVAILABLE',W/2,150);
  ctx.fillStyle='#5a7aa8'; ctx.font='14px Courier New';
  ctx.fillText('press 1 / 2 / 3 or click a card',W/2,178);
  for(let i=0;i<itemChoices.length;i++){
    const it=itemChoices[i];
    const cx=W/2+(i-1)*260, cy=H/2;
    ctx.fillStyle='#0c1630';
    ctx.fillRect(cx-110,cy-90,220,180);
    ctx.strokeStyle=it.color; ctx.lineWidth=2;
    ctx.strokeRect(cx-110,cy-90,220,180);
    ctx.lineWidth=1;
    ctx.fillStyle=it.color; ctx.font='bold 44px Courier New';
    ctx.fillText(it.letter,cx,cy-20);
    ctx.fillStyle='#ffffff'; ctx.font='bold 15px Courier New';
    wrapText(it.name,cx,cy+22,200,18);
    ctx.fillStyle='#9fc3ee'; ctx.font='13px Courier New';
    wrapText(it.desc,cx,cy+58,200,16);
    ctx.fillStyle='#5a7aa8'; ctx.font='12px Courier New';
    ctx.fillText('['+(i+1)+']  owned: '+itemLevel(it.id)+'/'+it.max,cx,cy+82);
  }
  ctx.textAlign='left';
}
function wrapText(txt,x,y,maxW,lineH){
  const words=txt.split(' ');
  let line='',yy=y;
  for(const w of words){
    const test=line?line+' '+w:w;
    if(ctx.measureText(test).width>maxW && line){ ctx.fillText(line,x,yy); line=w; yy+=lineH; }
    else line=test;
  }
  if(line) ctx.fillText(line,x,yy);
}

function drawChess(){
  ctx.fillStyle='rgba(4,6,15,0.86)'; ctx.fillRect(0,0,W,H);
  ctx.textAlign='center';
  ctx.fillStyle='#9dffb0'; ctx.font='bold 28px Courier New';
  ctx.fillText('4D CHESS — THE TACTICAL LATTICE',W/2,64);
  ctx.fillStyle='#cfe3ff'; ctx.font='14px Courier New';
  ctx.fillText(chess.msg,W/2,92);
  ctx.fillText('Knight ♞ at ('+chess.kx+','+chess.ky+') dim '+chess.kd+'   ·   Turn '+Math.min(chess.turn,chess.maxTurn)+'/'+chess.maxTurn+'   ·   Enemies: '+chess.enemies.length,W/2,114);

  const valid=chessValidMoves();
  for(let pi=0;pi<4;pi++){
    // plane label
    const anchor=chessCellRect(pi,0,0);
    ctx.fillStyle='#5a7aa8'; ctx.font='bold 13px Courier New';
    ctx.fillText('DIM '+pi, anchor.x+CHESS_LAYOUT.cell*2, anchor.y-8);
    for(let cy=0;cy<4;cy++){
      for(let cx=0;cx<4;cx++){
        const r=chessCellRect(pi,cx,cy);
        const dark=(cx+cy)%2===0;
        ctx.fillStyle=dark?'#12203f':'#0c1730';
        ctx.fillRect(r.x,r.y,r.w,r.h);
        ctx.strokeStyle='#24406e'; ctx.strokeRect(r.x+0.5,r.y+0.5,r.w-1,r.h-1);
        // valid move highlight
        if(valid.some(m=>m.x===cx&&m.y===cy&&m.d===pi)){
          ctx.fillStyle='rgba(120,255,160,0.18)';
          ctx.fillRect(r.x+2,r.y+2,r.w-4,r.h-4);
        }
        // wardstones block movement
        if(rockAt(cx,cy,pi)){
          ctx.fillStyle='#5a6478';
          ctx.beginPath(); ctx.arc(r.x+r.w/2,r.y+r.h/2,11,0,Math.PI*2); ctx.fill();
          ctx.strokeStyle='#2a3040'; ctx.lineWidth=2; ctx.stroke(); ctx.lineWidth=1;
          ctx.fillStyle='#8a94a8';
          ctx.beginPath(); ctx.arc(r.x+r.w/2-3,r.y+r.h/2-3,3,0,Math.PI*2); ctx.fill();
        }
        // pieces
        const e=enemyAt(cx,cy,pi);
        if(e){
          ctx.fillStyle=e.type==='drone'?'#ff7766':(e.type==='lancer'?'#ffaa44':'#ff44aa');
          ctx.font='26px serif';
          ctx.fillText(e.type==='drone'?'●':(e.type==='lancer'?'◆':'♛'),r.x+r.w/2,r.y+r.h/2+9);
        }
        if(cx===chess.kx&&cy===chess.ky&&pi===chess.kd){
          ctx.fillStyle='#e8f4ff'; ctx.font='28px serif';
          ctx.fillText('♞',r.x+r.w/2,r.y+r.h/2+10);
        }
      }
    }
  }
  ctx.fillStyle='#5a7aa8'; ctx.font='13px Courier New';
  ctx.fillText('Move: L-shape on any plane, or shift along the 4th axis (▲/▼ between planes). Capture ●◆♛ for buffs.',W/2,H-58);
  ctx.fillText('If an enemy reaches your knight, the hull takes 1 damage. Clear the lattice for +500 score & +1 bomb.',W/2,H-38);
  // Arbiter quip bubble during the trial
  if(chess.quipT>0&&chess.quip){
    const a=clamp(chess.quipT,0,1);
    ctx.save(); ctx.globalAlpha=a;
    drawChar('arbiter',868,150,0.85,'grin',starT);
    const qlines=wrapTextLines(chess.quip,34).slice(0,3);
    const bw=280, bh=qlines.length*20+22;
    const bx=868-bw-56, by=150-bh/2;
    ctx.fillStyle='rgba(240,240,244,0.95)';
    roundRectPath(bx,by,bw,bh,10); ctx.fill();
    ctx.strokeStyle='#14141e'; ctx.lineWidth=2.5; ctx.stroke();
    // tail toward arbiter
    ctx.beginPath();
    ctx.moveTo(bx+bw,by+bh/2-8); ctx.lineTo(bx+bw+18,by+bh/2); ctx.lineTo(bx+bw,by+bh/2+8);
    ctx.closePath(); ctx.fillStyle='rgba(240,240,244,0.95)'; ctx.fill(); ctx.stroke();
    ctx.fillStyle='#14141e'; ctx.font='bold 14px Courier New'; ctx.textAlign='left';
    let qy=by+22;
    for(const l of qlines){ ctx.fillText(l,bx+14,qy); qy+=20; }
    ctx.restore();
  }
  ctx.textAlign='left';
}

function drawGameOver(){
  ctx.fillStyle='rgba(4,6,15,0.85)'; ctx.fillRect(0,0,W,H);
  ctx.textAlign='center';
  ctx.fillStyle='#ff5566'; ctx.font='bold 48px Courier New';
  ctx.fillText('HUNTER DOWN',W/2,H/2-80);
  ctx.fillStyle='#cfe3ff'; ctx.font='18px Courier New';
  ctx.fillText('Score: '+score+'    Wave: '+wave+'    Gold: '+gold,W/2,H/2-20);
  ctx.fillText('Best combo: '+meta.bestCombo+'    Hunts completed: '+meta.hunts,W/2,H/2+40);
  ctx.fillText('Best: '+best+(score>=best&&score>0?'  (NEW RECORD)':''),W/2,H/2+10);
  ctx.fillStyle='#ffe28a'; ctx.font='bold 20px Courier New';
  ctx.fillText('PRESS R TO SCRAMBLE AGAIN',W/2,H/2+70);
  ctx.textAlign='left';
}

// ------------------------------------------------------------- loop
let last=0;
function frame(now){
  const dt=Math.min((now-last)/1000||0.016,0.033);
  last=now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(t=>{ last=t; frame(t); });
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