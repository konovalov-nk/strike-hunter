// Bootstrap: debuff Game loop (fixed-step clock, scenes, scaling) driving
// the PlayScene. The sim is deterministic; the seed comes from ?seed= so a
// run can be replayed exactly.
import { Game } from "@debuffjp/core";
import { PlayScene } from "./play.ts";
import { SIM } from "../engine/defs.ts";
import { orientationAssist } from "./input.ts";

export function boot(): { game: Game; scene: PlayScene } {
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  if (!canvas) throw new Error("missing #game canvas");
  const params = new URLSearchParams(location.search);
  const seed = params.has("seed") ? Number(params.get("seed")) || 1 : (Date.now() % 2147483647) >>> 0;

  // portrait-phone rotation assist must be live before the first fit
  orientationAssist.init();

  const game = new Game({
    canvas,
    width: SIM.W,
    height: SIM.H,
    scale: "fit",
    background: "#050a1c",
    renderer: "2d",
    splash: false,
    clock: { step: SIM.STEP },
  });

  const scene = new PlayScene({ canvas, seed });
  game.add(scene);
  game.go("play");
  game.start();
  // debug/e2e handle (used by tools/smoke.mjs; harmless in production)
  (window as unknown as { __strikeHunter?: unknown }).__strikeHunter = { game, scene };
  return { game, scene };
}

if (typeof document !== "undefined") {
  const start = (): void => {
    boot();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
}