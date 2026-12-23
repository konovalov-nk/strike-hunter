// Public engine surface: deterministic sim only. No DOM, no debuff, no audio.
export { Run } from "./sim.ts";
export type { Gate } from "./sim.ts";
export { Rng, dist2, aabb, clamp } from "./rng.ts";
export * from "./defs.ts";
export * from "./types.ts";