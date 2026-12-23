// Tracker-style theme data for the STRIKE HUNTER music director.
// Keygen-era C64 flavour: driving basses, arpeggio leads, staccato perc
// lanes (the wasm API shapes every voice with one global envelope, so
// percussive parts are short high/low pulses, not noise drums).
// Pure data + helpers: no DOM, no audio — unit-testable.

export type ThemeId = "menu" | "vn" | "combat" | "hunt" | "chess" | "gameover";

export type Lane = "bass" | "arp" | "pad" | "perc";

export interface ThemeBase {
  cutoff: number; // 0..1 -> SID cutoff
  resonance: number; // 0..1
  volume: number; // 0..1 -> SID volume
  attack: number; // 0..15 SID envelope
  release: number; // 0..15
  arp: number; // 0..1 arpeggio busyness
  drum: number; // 0..1 perc density
}

export interface ThemeDef {
  id: ThemeId;
  bpm: number;
  /** One loop of 16-step bars. Each lane holds `steps` entries: midi pitch or null. */
  bars: Record<Lane, (number | null)[][]>;
  base: ThemeBase;
}

export const STEPS = 16;

const n = (pattern: (number | null)[]): (number | null)[] => {
  if (pattern.length !== STEPS) throw new Error("lane bar must have 16 steps");
  return pattern;
};
const rep = (bar: (number | null)[], times: number): (number | null)[][] =>
  Array.from({ length: times }, () => [...bar]);

// -- note helpers ---------------------------------------------------------
const R = null;
// midi: A2=45 C3=48 D3=50 E3=52 F3=53 G3=55 A3=57 C4=60 E4=64 G4=67 A4=69

export const THEMES: Record<ThemeId, ThemeDef> = {
  menu: {
    id: "menu",
    bpm: 120,
    bars: {
      bass: rep(n([45, R, 45, R, 52, R, 45, R, 43, R, 43, R, 50, R, 43, R]), 2),
      arp: rep(
        n([
          57, 60, 64, 67, 64, 60, 57, 60, 62, 65, 69, 72, 69, 65, 62, 65,
        ]),
        2
      ),
      pad: rep(n([57, R, R, R, R, R, R, R, 55, R, R, R, R, R, R, R]), 2),
      perc: rep(n([R, R, 76, R, R, R, 76, R, R, R, 76, R, R, R, 79, R]), 2),
    },
    base: { cutoff: 0.55, resonance: 0.25, volume: 0.6, attack: 3, release: 6, arp: 0.6, drum: 0.4 },
  },
  vn: {
    id: "vn",
    bpm: 84,
    bars: {
      bass: rep(n([41, R, R, R, R, R, R, R, 48, R, R, R, R, R, R, R]), 2),
      arp: rep(
        n([
          R, R, R, R, 77, R, R, R, R, R, R, R, 72, R, R, R,
        ]),
        2
      ),
      pad: rep(n([53, R, R, R, R, R, R, R, 57, R, R, R, R, R, R, R]), 2),
      perc: rep(n([R, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2),
    },
    base: { cutoff: 0.35, resonance: 0.1, volume: 0.45, attack: 8, release: 12, arp: 0.25, drum: 0 },
  },
  combat: {
    id: "combat",
    bpm: 140,
    bars: {
      bass: rep(n([45, 45, 57, 45, 45, 57, 45, 57, 43, 43, 55, 43, 43, 55, 43, 55]), 2),
      arp: rep(
        n([
          69, 72, 76, 72, 69, 72, 76, 79, 67, 71, 74, 71, 67, 71, 74, 76,
        ]),
        2
      ),
      pad: rep(n([57, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2),
      perc: rep(n([R, R, 81, R, 76, R, 81, R, R, R, 81, R, 76, R, 84, R]), 2),
    },
    base: { cutoff: 0.7, resonance: 0.4, volume: 0.75, attack: 1, release: 3, arp: 0.85, drum: 0.7 },
  },
  hunt: {
    id: "hunt",
    bpm: 168,
    bars: {
      // phrygian gallop on D with the flat-second bite
      bass: rep(n([38, 38, 50, 38, 39, 39, 51, 39, 38, 38, 50, 38, 43, 43, 55, 43]), 2),
      arp: rep(
        n([
          62, 65, 69, 65, 62, 65, 69, 74, 60, 64, 67, 64, 60, 64, 67, 72,
        ]),
        2
      ),
      pad: rep(n([50, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2),
      perc: rep(n([84, R, 84, R, 79, R, 84, R, 84, R, 84, R, 79, R, 86, R]), 2),
    },
    base: { cutoff: 0.8, resonance: 0.55, volume: 0.85, attack: 0, release: 2, arp: 1, drum: 0.85 },
  },
  chess: {
    id: "chess",
    bpm: 112,
    bars: {
      // modal ostinato with the minor-2nd tension of the lattice
      bass: rep(n([40, R, 40, 46, R, 40, R, 46, R, 40, 40, 46, R, 40, R, 46]), 2),
      arp: rep(
        n([
          R, 64, R, 65, R, 64, R, 71, R, 64, R, 65, R, 72, R, 71,
        ]),
        2
      ),
      pad: rep(n([52, R, R, R, R, R, R, R, 53, R, R, R, R, R, R, R]), 2),
      perc: rep(n([R, R, R, R, 78, R, R, R, R, R, R, R, 78, R, R, R]), 2),
    },
    base: { cutoff: 0.5, resonance: 0.6, volume: 0.65, attack: 4, release: 8, arp: 0.5, drum: 0.35 },
  },
  gameover: {
    id: "gameover",
    bpm: 70,
    bars: {
      bass: rep(n([45, R, R, R, R, R, R, R, 43, R, R, R, R, R, R, R]), 2),
      arp: rep(
        n([
          69, R, R, R, 67, R, R, R, 65, R, R, R, 62, R, R, R,
        ]),
        2
      ),
      pad: rep(n([45, R, R, R, R, R, R, R, 43, R, R, R, R, R, R, R]), 2),
      perc: rep(n([R, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R]), 2),
    },
    base: { cutoff: 0.3, resonance: 0.15, volume: 0.5, attack: 10, release: 14, arp: 0.2, drum: 0 },
  },
};

export const THEME_IDS: ThemeId[] = ["menu", "vn", "combat", "hunt", "chess", "gameover"];