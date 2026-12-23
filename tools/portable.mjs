// Produce the portable single-file artifact: dist/strike-hunter.html with
// the bundle inlined. Zero external resources, same discipline as the
// hand-written index.html.
import { readFile, writeFile } from "node:fs/promises";

const js = await readFile("dist/game.js", "utf8");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no, maximum-scale=1">
<title>STRIKE HUNTER — portable build</title>
<style>
  html, body { margin: 0; height: 100%; background: #050a1c; overflow: hidden; overscroll-behavior: none; }
  body { display: flex; align-items: center; justify-content: center; }
  #stage {
    position: relative; width: 100vw; height: 100vh;
    display: flex; align-items: center; justify-content: center;
  }
  canvas {
    display: block;
    touch-action: none; user-select: none; -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  /* Portrait phone: the landscape game is rotated 90deg (CSS) so it fills
     the screen instead of letterboxing into a strip. main.js toggles
     body.rotated; debuff re-fits the canvas through its ResizeObserver. */
  body.rotated #stage {
    position: fixed; top: 50%; left: 50%;
    width: 100vh; height: 100vw;
    width: 100dvh; height: 100dvw;
    transform: translate(-50%, -50%);
  }
  body.rotated #game { transform: rotate(-90deg); }
  body.rotated #foot { display: none; }
  #rot {
    display: none; position: fixed; top: 8px; left: 0; right: 0; text-align: center;
    color: #5a7aa8; font: 11px "Courier New", monospace; pointer-events: none;
  }
  body.rotated #rot { display: block; }
  #foot {
    position: fixed; bottom: 4px; left: 0; right: 0; text-align: center;
    color: #5a7aa8; font: 11px "Courier New", monospace; pointer-events: none;
  }
</style>
</head>
<body>
<div id="stage"><canvas id="game" width="960" height="640"></canvas></div>
<div id="rot">ROTATE DEVICE SIDEWAYS ↻ — OR KEEP PORTRAIT: TILT BUTTON ENABLES GYRO STEERING</div>
<div id="foot">TOUCH: drag left side = move · FIRE/Q/DSH/BMB buttons right · TILT toggle — or KEYS: ARROWS/AD · SPACE · Q · SHIFT · B/X · 1/2/3 · P · L · M · R</div>
<script>
${js}
</script>
</body>
</html>
`;

await writeFile("dist/strike-hunter.html", html);
console.log("portable: dist/strike-hunter.html (" + (html.length / 1024).toFixed(1) + " kB)");