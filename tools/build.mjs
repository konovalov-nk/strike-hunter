// Bundle client/main.ts (+ engine) into dist/game.js with esbuild.
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });

const watch = process.argv.includes("--watch");

const options = {
  entryPoints: ["client/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  outfile: "dist/game.js",
  sourcemap: false,
  minify: !watch,
  legalComments: "none",
  logLevel: "info",
};

if (watch) {
  const ctx = await import("esbuild");
  await ctx.context(options);
  console.log("watching…");
} else {
  await build(options);
}