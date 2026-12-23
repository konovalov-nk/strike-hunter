import { chromium } from "playwright-core";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
const base = join(homedir(), ".cache", "ms-playwright");
const shell = readdirSync(base).filter(d => d.startsWith("chromium_headless_shell-")).sort().reverse()
  .map(d => join(base, d, "chrome-headless-shell-linux64", "chrome-headless-shell")).find(existsSync);
const browser = await chromium.launch({ executablePath: shell, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await page.goto("http://127.0.0.1:8745/", { waitUntil: "load" });
await page.waitForTimeout(2500);
const frame = page.frames().find(f => f.url().includes("strike-hunter.html"));
if (!frame) throw new Error("iframe frame never attached: " + page.frames().map(f => f.url()).join(", "));
console.log("iframe found:", frame.url());
// focus the iframe, then start the run through it
await page.mouse.click(640, 400);
await page.keyboard.press("Space");
await page.waitForTimeout(300);
for (let i = 0; i < 10; i++) {
  await page.keyboard.press("Space");
  await page.waitForTimeout(100);
}
await page.waitForTimeout(800);
const painted = await page.evaluate(() => {
  const c = document.querySelector("iframe");
  return c ? "iframe-present" : "no-iframe";
});
console.log(painted, "| errors:", errors.length ? errors.join(" | ") : "none");
await page.screenshot({ path: "/tmp/iframe-smoke.png" });
await browser.close();
if (errors.length) process.exit(1);
console.log("IFRAME SMOKE OK");
