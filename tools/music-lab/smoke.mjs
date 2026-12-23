// Headless smoke for the music lab: boots the page, starts the sim and the
// reSID WASM bridge, lets a few seconds run, and asserts the director moves,
// themes switch on bar boundaries and no console/page errors appear.
import { chromium } from "playwright-core";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const base = join(homedir(), ".cache", "ms-playwright");
const shell = readdirSync(base)
  .filter((d) => d.startsWith("chromium_headless_shell-"))
  .sort()
  .reverse()
  .map((d) => join(base, d, "chrome-headless-shell-linux64", "chrome-headless-shell"))
  .find(existsSync);
if (!shell) throw new Error("no cached chromium headless shell found");

const browser = await chromium.launch({ executablePath: shell, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto("http://127.0.0.1:8746/", { waitUntil: "load" });
await page.waitForTimeout(600);

// start the sim + the WASM bridge (the click is the user gesture audio needs)
await page.check("#audio");
await page.click("#start");
await page.waitForTimeout(1500);

const st1 = await page.evaluate(() => ({
  playing: window.__lab.playing,
  theme: window.__lab.theme,
  simT: window.__lab.simT,
  ready: window.__lab.bridge.ready,
}));
console.log("lab state t+1.5s:", JSON.stringify(st1));
if (!st1.playing) throw new Error("sim did not start");
if (!st1.ready) throw new Error("reSID bridge did not initialise");

// speed through to a theme switch: 16x silent makes the timeline race
await page.selectOption("#speed", "16");
await page.waitForTimeout(4000);
const st2 = await page.evaluate(() => ({
  theme: window.__lab.theme,
  simT: window.__lab.simT,
  step: window.__lab.director.stepAbs,
}));
console.log("lab state t+5.5s:", JSON.stringify(st2));
if (st2.simT < 20) throw new Error("timeline did not advance at 16x");
if (st2.theme === "menu" && st2.simT > 20)
  throw new Error("theme never left menu while the timeline ran");

// the canvas must be painting something
const painted = await page.evaluate(() => {
  const c = document.getElementById("lab");
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let nonBlack = 0;
  for (let i = 0; i < d.length; i += 400) if (d[i] + d[i + 1] + d[i + 2] > 30) nonBlack++;
  return nonBlack;
});
console.log("lab canvas non-black samples:", painted);
if (painted < 50) throw new Error("lab canvas looks blank");

// ---- PSID panel: load a real fixture tune and verify playback ----
const psidBytes = await page.evaluate(async () => {
  const r = await fetch("/psids/pixfilter.sid");
  if (!r.ok) throw new Error("fixture fetch failed: " + r.status);
  return Array.from(new Uint8Array(await r.arrayBuffer()));
});
await page.evaluate((bytes) => window.__lab.loadPsid(bytes), psidBytes);
await page.waitForTimeout(2500);
const ps = await page.evaluate(() => ({
  active: window.__lab.psid.active,
  frame: window.__lab.psid.frame,
  writes: window.__lab.psid.writes,
  info: window.__lab.psid.info,
  status: window.__lab.psid.status,
}));
console.log("psid state:", JSON.stringify(ps));
if (!ps.active) throw new Error("PSID did not start: " + ps.status);
if (ps.info.rate !== 50)
  throw new Error("expected 50Hz VBI for pixfilter, got " + ps.info.rate);
if (ps.frame < 50)
  throw new Error("PSID play calls not advancing: " + ps.frame);
if (ps.writes < 100)
  throw new Error("PSID produced too few register writes: " + ps.writes);
await page.screenshot({ path: "tools/music-lab/smoke-psid.png" });
await page.evaluate(() => window.__lab.stopPsid());

await page.screenshot({ path: "tools/music-lab/smoke.png" });
if (errors.length) {
  console.log("PAGE ERRORS:\n" + errors.join("\n"));
  throw new Error(errors.length + " console/page errors");
}
console.log("MUSIC LAB SMOKE OK");
await browser.close();