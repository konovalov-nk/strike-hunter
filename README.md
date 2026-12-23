# STRIKE HUNTER

Ace Combat × Monster Hunter × Arkanoid × The Binding of Isaac × 4D chess,
with Danganronpa-style visual-novel interludes.

Two artifacts live in this repo:

| Artifact | What it is |
| --- | --- |
| `index.html` | The original hand-written single-file game (raytraced lighting, full VN). Playable as-is. |
| `dist/strike-hunter.html` | The **restructured** build: deterministic `engine/` + debuff-based `client/`, bundled to one portable file. |

## Structure (the-binding-of-tpot discipline)

```
engine/            deterministic simulation — zero dependencies, no DOM
  rng.ts           seeded PRNG (mulberry32) + math helpers
  types.ts         sim entity/input/event types
  defs.ts          tuning tables (weapons, blocks, bosses, items, chess)
  sim.ts           Run: fixed-step sim with flow gates and event emission
client/            presentation — owns nothing but pixels and words
  main.ts          boot: debuff Game loop (fixed clock, scenes, scaling)
  play.ts          PlayScene: gate orchestration, FX, VN wiring
  render.ts        canvas renderer (draws sim state; no logic)
  vn.ts            VN player + scenario scripts (pure, testable)
  sprites.ts       procedural character art
  input.ts         keyboard + touch + tilt -> sim Input (edge-triggered one-shots)
  audio.ts         WebAudio SFX synth
tests/             Node --test evidence (no browser needed)
  sim.test.ts      engine behaviour + determinism + soak
  client.test.ts   VN machine, input mapping, scene orchestration
  catalog.test.ts  spec-catalog evidence lint
tools/
  build.mjs        esbuild bundle -> dist/game.js
  portable.mjs     inline bundle -> dist/strike-hunter.html
.coherence/
  catalog.jsonl    specs with acceptance criteria + verified_by links
```

### Determinism contract

- `Run.step(input)` advances exactly one fixed tick (1/60 s).
- All randomness comes from the seeded `Rng` — never `Math.random`.
- A seed + an input script always replays identically (`?seed=N` in the URL).
- Narrative flow is gated: the sim emits events and waits
  (`waveClear` / `questClear` / `trial` / `chessEnd`); the client plays the
  VN interlude, then calls `continueAfter*()` / `begin*()`.
- Every gate is consumed exactly once by its resume call and never re-arms:
  a resolved gate can never restart its VN over an open phase (SH-022).

## Commands

```sh
npm run compile    # tsc --noEmit (engine + client)
npm test           # compile + all Node evidence tests
npm run portable   # dist/strike-hunter.html (single file, zero deps)
npm run dev        # esbuild watch
```

## Controls

Keyboard: ARROWS/AD move · SPACE fire · Q weapon · SHIFT dash · B/X bomb ·
1/2/3 mutations · P pause · L lighting · M mute · R restart

Mobile (auto-detected): drag the left half of the field to steer, on-screen
FIRE/Q/DSH/BMB buttons on the right, and a TILT toggle that steers with the
gyroscope (deviceorientation gamma, with the iOS permission prompt handled).
On a portrait phone the landscape game is rotated 90° via CSS so it fills the
screen; turning the device sideways drops the rotation for the native fit.

Options menu — ESC on desktop, the MENU button (top-left) on touch: control
scheme (AUTO / TOUCH / KEYS — manual override of the phone/PC detection, handy
for touchscreen laptops), portrait rotation (AUTO / ON / OFF), lighting,
sound, resume / restart / title. The sim freezes while it is open and the
choices persist across sessions (localStorage).

## Smoke

```sh
npm run smoke      # headless Chromium: desktop play + mobile rotation/touch
```

## Music lab

The soundtrack is a separate debug component until it earns its place in the
game: `music/` holds the pure, deterministic core (tracker-style theme data +
the bar-quantized, intensity-driven director), and `tools/music-lab/` is a
standalone page that simulates a ~3m20s session and shows what changes —
theme zones on a timeline, the intensity curve, 16-step lane cursors, the
transition filter sweep and a switch log. It talks to the reSID WASM engine
(vendored from reSID-web) for real audio.

```sh
npm run musiclab         # build + serve http://127.0.0.1:8746/
npm run musiclab:smoke   # headless: sim, WASM bridge, theme switches, PSID panel
```

The lab also carries a **PSID pilot panel**: pick local `.sid` files and the
page parses them with `music/psid.ts`, runs the tune's own 6502 player on
`music/cpu6502.ts` and drives the SID through the raw register bus that a
patched reSID WASM build exposes (`sid_write`/`sid_read`/`sid_set_model` + a
raw-mode flag that keeps the wrapper's PWM LFO from rewriting tune registers).
`music/psidplayer.ts` is the synchronous play-call player; the bridge paces
its `play()` calls from the audio callback at the tune's VBI/CIA rate and
passes the output through a DC blocker. A register-write roll at the bottom of
the canvas shows the tune's live SID activity. Tunes with `playAddress = 0`
(interrupt-driven) are rejected until VIC/CIA IRQ emulation lands.

```sh
node tools/music-lab/rawbus-smoke.mjs   # Node check of the raw-bus exports
```

Game integration plan: `PlayScene` already knows the state (menu / VN / waves /
hunt / chess / gameover, boss enrage, combo, HP) — it will emit a `Mood`
(zone + intensity) per tick into the Director, and the bridge will feed notes
from the audio callback instead of the lab's rAF loop.

For the research behind the SID work — the register map, the reSID-web wrapper
audit, the 4-step plan and reference players — see
`research/sid-c64-sound.md`, including the GPL licensing decision that game
integration requires.