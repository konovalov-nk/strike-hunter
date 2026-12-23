// Browser smoke test for the portable build: boots the page, starts a run,
// advances the intro VN, plays a few seconds, and asserts the canvas is
// actually rendering (no blank frame, no console errors).
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

// locate the cached headless shell (no browser download needed)
function findShell() {
  const base = join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(base)) return null;
  const dirs = readdirSync(base)
    .filter((d) => d.startsWith("chromium_headless_shell-"))
    .sort()
    .reverse();
  for (const d of dirs) {
    const bin = join(base, d, "chrome-headless-shell-linux64", "chrome-headless-shell");
    if (existsSync(bin)) return bin;
  }
  return null;
}

const url = pathToFileURL(resolve("dist/strike-hunter.html")).href;
const shell = findShell();
if (!shell) throw new Error("no cached chromium headless shell found");
const browser = await chromium.launch({ executablePath: shell, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1500);

// menu should be rendering
const menuShot = await page.evaluate(() => {
  const c = document.getElementById("game");
  const ctx = c.getContext("2d");
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let nonBlack = 0;
  for (let i = 0; i < d.length; i += 400) if (d[i] + d[i + 1] + d[i + 2] > 30) nonBlack++;
  return { w: c.width, h: c.height, nonBlack };
});
console.log("menu frame:", JSON.stringify(menuShot));
if (menuShot.nonBlack < 10) throw new Error("menu frame looks blank");
await page.screenshot({ path: "dist/smoke-menu.png" });

// start the run + blow through the intro VN
await page.keyboard.press("Space");
await page.waitForTimeout(400);
for (let i = 0; i < 12; i++) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(120);
}
await page.waitForTimeout(1000);

// play: move + fire for a couple of seconds
for (let i = 0; i < 20; i++) {
  await page.keyboard.down(i % 2 === 0 ? "ArrowRight" : "ArrowLeft");
  await page.keyboard.down("Space");
  await page.waitForTimeout(100);
  await page.keyboard.up("Space");
  await page.keyboard.up(i % 2 === 0 ? "ArrowRight" : "ArrowLeft");
}

const playShot = await page.evaluate(() => {
  const c = document.getElementById("game");
  const ctx = c.getContext("2d");
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let nonBlack = 0;
  for (let i = 0; i < d.length; i += 400) if (d[i] + d[i + 1] + d[i + 2] > 30) nonBlack++;
  return nonBlack;
});
console.log("play frame non-black samples:", playShot);
if (playShot < 10) throw new Error("play frame looks blank");

// ESC opens the options menu (sim frozen); ESC closes it back to play
await page.keyboard.press("Escape");
await page.waitForTimeout(250);
const optMode = await page.evaluate(() => window.__strikeHunter.scene.inspect().mode);
if (optMode !== "options") throw new Error("ESC did not open the options menu: " + optMode);
const optShot = await page.evaluate(() => {
  const c = document.getElementById("game");
  const ctx = c.getContext("2d");
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let nonBlack = 0;
  for (let i = 0; i < d.length; i += 400) if (d[i] + d[i + 1] + d[i + 2] > 30) nonBlack++;
  return nonBlack;
});
if (optShot < 10) throw new Error("options menu frame looks blank");
await page.keyboard.press("Escape");
await page.waitForTimeout(250);
const backMode = await page.evaluate(() => window.__strikeHunter.scene.inspect().mode);
if (backMode !== "play" && backMode !== "paused")
  throw new Error("ESC did not close the options menu: " + backMode);
console.log("desktop ESC menu: open + close OK");

await page.screenshot({ path: "dist/smoke.png" });

// ---- mobile: portrait rotation assist + touch controls ----
const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
mob.on("console", (m) => {
  if (m.type() === "error") errors.push("mobile: " + m.text());
});
mob.on("pageerror", (e) => errors.push("mobile: " + String(e)));
await mob.goto(url, { waitUntil: "load" });
await mob.waitForTimeout(1500);

const rotState = await mob.evaluate(() => {
  const c = document.getElementById("game");
  const r = c.getBoundingClientRect();
  return {
    rotated: document.body.classList.contains("rotated"),
    transform: getComputedStyle(c).transform,
    bw: Math.round(r.width),
    bh: Math.round(r.height),
  };
});
console.log("mobile portrait:", JSON.stringify(rotState));
if (!rotState.rotated) throw new Error("body.rotated missing on portrait touch viewport");
if (!rotState.transform.startsWith("matrix(0, -1"))
  throw new Error("canvas not rotated -90deg: " + rotState.transform);
if (rotState.bw >= rotState.bh)
  throw new Error("rotated canvas bbox not swapped: " + rotState.bw + "x" + rotState.bh);

// tap through menu + intro VN into play (adaptive: VN needs ~2 taps/line)
let mstate = { mode: "?", vn: false };
for (let i = 0; i < 30; i++) {
  mstate = await mob.evaluate(() => {
    const st = window.__strikeHunter.scene.inspect();
    return { mode: st.mode, vn: st.vn };
  });
  if (mstate.mode === "play" && !mstate.vn) break;
  await mob.touchscreen.tap(195, 422);
  await mob.waitForTimeout(150);
}
await mob.waitForTimeout(300);
console.log("mobile after taps:", JSON.stringify(mstate));
if (mstate.vn || mstate.mode !== "play")
  throw new Error("mobile: did not reach play mode: " + JSON.stringify(mstate));

// drag-to-steer: pointer down in the left zone, drag toward screen-up;
// in rotated view that must move the ship toward game-right (+x).
const drag = await mob.evaluate(async () => {
  const s = window.__strikeHunter.scene;
  const c = document.getElementById("game");
  const r = c.getBoundingClientRect();
  const cw = r.height, ch = r.width; // rotated bbox: axes swapped
  const scale = Math.min(cw / 960, ch / 640);
  const ox = (cw - 960 * scale) / 2, oy = (ch - 640 * scale) / 2;
  // inverse of the rotated mapping: lx = bottom - clientY, ly = clientX - left
  const toClient = (gx, gy) => ({ x: r.left + oy + gy * scale, y: r.bottom - ox - gx * scale });
  const pe = (type, x, y, id) =>
    c.dispatchEvent(
      new PointerEvent(type, {
        pointerId: id, clientX: x, clientY: y, bubbles: true,
        cancelable: true, pointerType: "touch", isPrimary: true,
      })
    );
  const p0 = toClient(200, 400);
  const before = s.run.ship.x;
  pe("pointerdown", p0.x, p0.y, 7);
  for (let i = 1; i <= 6; i++) {
    pe("pointermove", p0.x, p0.y - i * 20, 7);
    await new Promise((res) => setTimeout(res, 30));
  }
  await new Promise((res) => setTimeout(res, 300));
  const during = s.run.ship.x;
  pe("pointerup", p0.x, p0.y - 120, 7);
  return { before, during };
});
console.log("mobile drag:", JSON.stringify(drag));
if (!(drag.during > drag.before + 5))
  throw new Error("mobile: drag did not steer the ship right (rotated view)");

// FIRE button: hold pointerdown on the button, bullets must appear
const fired = await mob.evaluate(async () => {
  const s = window.__strikeHunter.scene;
  const c = document.getElementById("game");
  const r = c.getBoundingClientRect();
  const cw = r.height, ch = r.width;
  const scale = Math.min(cw / 960, ch / 640);
  const ox = (cw - 960 * scale) / 2, oy = (ch - 640 * scale) / 2;
  // fire button lives at logical (876, 522)
  const x = r.left + oy + 522 * scale;
  const y = r.bottom - ox - 876 * scale;
  const pe = (type) =>
    c.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 9, clientX: x, clientY: y, bubbles: true,
        cancelable: true, pointerType: "touch", isPrimary: true,
      })
    );
  pe("pointerdown");
  await new Promise((res) => setTimeout(res, 400));
  const n = s.run.bullets.length;
  pe("pointerup");
  return n;
});
console.log("mobile fire button bullets:", fired);
if (fired < 1) throw new Error("mobile: FIRE button produced no bullets");

// TILT toggle flips state on tap
const tilt = await mob.evaluate(() => {
  const s = window.__strikeHunter.scene;
  const hub = s.input; // private in TS only; runtime access is fine for a smoke
  const before = hub.touch.tiltOn;
  const c = document.getElementById("game");
  const r = c.getBoundingClientRect();
  const cw = r.height, ch = r.width;
  const scale = Math.min(cw / 960, ch / 640);
  const ox = (cw - 960 * scale) / 2, oy = (ch - 640 * scale) / 2;
  // tilt button lives at logical (914, 74)
  const x = r.left + oy + 74 * scale;
  const y = r.bottom - ox - 914 * scale;
  const pe = (type) =>
    c.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 11, clientX: x, clientY: y, bubbles: true,
        cancelable: true, pointerType: "touch", isPrimary: true,
      })
    );
  pe("pointerdown");
  pe("pointerup");
  return { before, after: hub.touch.tiltOn };
});
console.log("mobile tilt toggle:", JSON.stringify(tilt));
if (tilt.before === tilt.after) throw new Error("mobile: TILT button did not toggle tilt");
if (!tilt.after) throw new Error("mobile: TILT did not turn on");

// MENU button opens the options menu; the RESUME row closes it
const menuRes = await mob.evaluate(async () => {
  const s = window.__strikeHunter.scene;
  const c = document.getElementById("game");
  const r = c.getBoundingClientRect();
  const cw = r.height, ch = r.width;
  const scale = Math.min(cw / 960, ch / 640);
  const ox = (cw - 960 * scale) / 2, oy = (ch - 640 * scale) / 2;
  const toClient = (gx, gy) => ({ x: r.left + oy + gy * scale, y: r.bottom - ox - gx * scale });
  const pe = (type, x, y, id) =>
    c.dispatchEvent(
      new PointerEvent(type, {
        pointerId: id, clientX: x, clientY: y, bubbles: true,
        cancelable: true, pointerType: "touch", isPrimary: true,
      })
    );
  // MENU button lives at logical (46, 74)
  let p = toClient(46, 74);
  pe("pointerdown", p.x, p.y, 21);
  pe("pointerup", p.x, p.y, 21);
  await new Promise((res) => setTimeout(res, 150));
  const opened = s.inspect().mode === "options";
  return { opened };
});
if (!menuRes.opened) throw new Error("mobile: MENU button did not open the options menu");
await mob.screenshot({ path: "dist/smoke-options-mobile.png" });
const resumeRes = await mob.evaluate(async () => {
  const s = window.__strikeHunter.scene;
  const c = document.getElementById("game");
  const r = c.getBoundingClientRect();
  const cw = r.height, ch = r.width;
  const scale = Math.min(cw / 960, ch / 640);
  const ox = (cw - 960 * scale) / 2, oy = (ch - 640 * scale) / 2;
  const toClient = (gx, gy) => ({ x: r.left + oy + gy * scale, y: r.bottom - ox - gx * scale });
  // RESUME row: panel y=110, top=84, rowH=46 -> row 4 centre y = 110+84+4*46+20
  const p = toClient(480, 398);
  c.dispatchEvent(
    new PointerEvent("pointerdown", {
      pointerId: 22, clientX: p.x, clientY: p.y, bubbles: true,
      cancelable: true, pointerType: "touch", isPrimary: true,
    })
  );
  c.dispatchEvent(
    new PointerEvent("pointerup", {
      pointerId: 22, clientX: p.x, clientY: p.y, bubbles: true,
      cancelable: true, pointerType: "touch", isPrimary: true,
    })
  );
  await new Promise((res) => setTimeout(res, 150));
  return s.inspect().mode;
});
console.log("mobile MENU button: opened + RESUME row ->", menuRes.opened, resumeRes);
if (resumeRes !== "play")
  throw new Error("mobile: RESUME row did not close the options menu: " + resumeRes);

await mob.screenshot({ path: "dist/smoke-mobile.png" });

// turning the phone landscape drops the rotation
await mob.setViewportSize({ width: 844, height: 390 });
await mob.waitForTimeout(400);
const stillRotated = await mob.evaluate(() => document.body.classList.contains("rotated"));
if (stillRotated) throw new Error("mobile: rotated class stuck after landscape");
console.log("mobile landscape: rotation dropped OK");
await mob.close();

if (errors.length > 0) {
  console.log("PAGE ERRORS:\n" + errors.join("\n"));
  throw new Error(errors.length + " console/page errors");
}

console.log("SMOKE OK");
await browser.close();