// Evidence tests for the music director: bar-quantized theme flow,
// procedural dynamics and determinism. No DOM, no audio.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Director } from "../music/director.ts";
import { STEPS, THEMES, THEME_IDS } from "../music/themes.ts";

const DT = 1 / 60;

function settle(d: Director, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) d.update(DT);
}

test("themes are well-formed tracker data", () => {
  for (const id of THEME_IDS) {
    const t = THEMES[id];
    assert.equal(t.id, id);
    for (const lane of ["bass", "arp", "pad", "perc"] as const) {
      assert.ok(t.bars[lane].length >= 1, id + "/" + lane + " has bars");
      for (const bar of t.bars[lane]) {
        assert.equal(bar.length, STEPS, id + "/" + lane + " bar has 16 steps");
        for (const p of bar) {
          assert.ok(p === null || (Number.isInteger(p) && p >= 12 && p <= 127), id + " pitch sane");
        }
      }
    }
    const b = t.base;
    for (const v of [b.cutoff, b.resonance, b.volume, b.arp, b.drum]) {
      assert.ok(v >= 0 && v <= 1, id + " base param in 0..1");
    }
    assert.ok(b.attack >= 0 && b.attack <= 15 && b.release >= 0 && b.release <= 15);
    assert.ok(t.bpm >= 60 && t.bpm <= 200, id + " bpm sane");
  }
});

test("director switches themes only at bar boundaries", () => {
  const d = new Director(7);
  settle(d, 4.5); // 4.5s at 120bpm = pos 36 steps -> mid-bar (step 4)
  let sawSwitchFrame = false;
  let framesToSwitch = -1;
  d.setMood({ zone: "chess", intensity: 0.6 });
  for (let i = 0; i < 600; i++) {
    const f = d.update(DT);
    if (f.switched) {
      sawSwitchFrame = true;
      framesToSwitch = i;
      assert.equal(f.step, 0, "the switch lands on step 0 of a bar");
      assert.equal(f.theme, "chess");
      assert.ok(f.transitionT > 0.9, "the transition window opens at the switch");
      break;
    }
  }
  assert.ok(sawSwitchFrame, "the mood change eventually takes effect");
  // mid-bar mood change must wait for the boundary: 12 steps left in the bar
  assert.ok(framesToSwitch > 0, "did not switch instantly mid-bar");
  // menu runs at 120bpm -> one bar is 2s; the switch must wait at most a bar
  assert.ok(framesToSwitch * DT <= 2.0 + 0.2, "switch waited no longer than a bar");
});

test("intensity maps monotonically onto the param frame", () => {
  const lo = new Director(11);
  const hi = new Director(11);
  lo.setMood({ zone: "combat", intensity: 0.05 });
  hi.setMood({ zone: "combat", intensity: 0.95 });
  settle(lo, 12);
  settle(hi, 12);
  const fl = lo.update(DT).params;
  const fh = hi.update(DT).params;
  assert.ok(fh.cutoff > fl.cutoff, "higher intensity opens the filter");
  assert.ok(fh.resonance > fl.resonance, "higher intensity adds resonance");
  assert.ok(fh.volume > fl.volume, "higher intensity lifts the volume");
  assert.ok(fh.attack <= fl.attack, "higher intensity shortens the attack");
  assert.ok(fh.release <= fl.release, "higher intensity shortens the release");
});

test("same seed and mood script replay identically", () => {
  const script = (d: Director): string[] => {
    const out: string[] = [];
    d.setMood({ zone: "combat", intensity: 0.3 });
    for (let i = 0; i < 900; i++) {
      if (i === 300) d.setMood({ zone: "hunt", intensity: 0.9 });
      if (i === 600) d.setMood({ zone: "vn", intensity: 0.2 });
      const f = d.update(DT);
      out.push(
        JSON.stringify({
          n: f.notes,
          p: f.params,
          s: f.switched,
          t: f.theme,
          b: f.bar,
          st: f.step,
          tt: Number(f.transitionT.toFixed(6)),
        })
      );
    }
    return out;
  };
  assert.deepEqual(script(new Director(42)), script(new Director(42)));
  assert.notDeepEqual(script(new Director(42)), script(new Director(43)), "seed matters");
});

test("perc density and arp busyness follow intensity", () => {
  const count = (intensity: number, lane: "perc" | "arp"): number => {
    const d = new Director(5);
    d.setMood({ zone: "combat", intensity });
    settle(d, 2); // let intensity converge
    let n = 0;
    for (let i = 0; i < 60 * 8; i++) {
      // 8s of combat at 140bpm = ~18 bars
      for (const ev of d.update(DT).notes) if (ev.lane === lane) n++;
    }
    return n;
  };
  assert.ok(count(0.9, "perc") > count(0.1, "perc"), "denser perc at high intensity");
  assert.ok(count(0.9, "arp") > count(0.1, "arp"), "busier arp at high intensity");
});

test("transition window decays within one bar", () => {
  const d = new Director(3);
  settle(d, 3);
  d.setMood({ zone: "chess", intensity: 0.5 });
  let switched = false;
  let tAtSwitch = -1;
  let decayedAfter = -1;
  for (let i = 0; i < 600; i++) {
    const f = d.update(DT);
    if (!switched && f.switched) {
      switched = true;
      tAtSwitch = i;
    }
    if (switched && f.transitionT === 0 && decayedAfter < 0) decayedAfter = i;
  }
  assert.ok(switched && tAtSwitch >= 0);
  const barSeconds = (60 / THEMES.chess.bpm) * 4; // chess bpm
  assert.ok(decayedAfter > tAtSwitch, "the window closes after the switch");
  assert.ok((decayedAfter - tAtSwitch) * DT <= barSeconds * 1.5 + 0.2, "and within ~one bar");
});

test("voice budget stays under the polyphony ceiling", () => {
  // worst-case concurrency: track note lifetimes across the emitted stream
  const d = new Director(9);
  d.setMood({ zone: "hunt", intensity: 1 });
  settle(d, 4);
  const held: number[] = []; // absolute step each held note ends at
  let maxConcurrent = 0;
  for (let i = 0; i < 60 * 10; i++) {
    const f = d.update(DT);
    const cur = f.stepAbs;
    for (let k = held.length - 1; k >= 0; k--) if (held[k] <= cur) held.splice(k, 1);
    for (const ev of f.notes) {
      held.push(cur + ev.steps);
      if (held.length > maxConcurrent) maxConcurrent = held.length;
    }
  }
  assert.ok(maxConcurrent <= 8, "max concurrent voices <= 8 (chip has 12): got " + maxConcurrent);
});