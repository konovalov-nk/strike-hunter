// Danganronpa-style VN layer: pure logic, no DOM. The renderer draws what
// the player exposes; tests drive it directly.
export interface VnLine {
  who: string;
  pose: "neutral" | "smug" | "shock" | "angry" | "grin";
  text: string;
}

export interface CharMeta {
  name: string;
  color: string;
}

export const CHARS: Record<string, CharMeta> = {
  mona: { name: "OPERATOR MONA", color: "#59d7ff" },
  volk: { name: 'VOLK "SKREES" RIVALS', color: "#ff8866" },
  arbiter: { name: "THE ARBITER", color: "#d8d8e0" },
};

export type VnResult = "typing" | "line" | "done";

const TYPE_SPEED = 46; // chars per second, matches the shipped game

export class VnPlayer {
  scene: VnLine[] | null = null;
  idx = 0;
  charT = 0;
  animT = 0;
  private onDone: (() => void) | null = null;

  get active(): boolean {
    return this.scene !== null;
  }
  get line(): VnLine | null {
    return this.scene && this.scene[this.idx] ? this.scene[this.idx] : null;
  }
  get meta(): CharMeta {
    const l = this.line;
    return (l && CHARS[l.who]) || { name: "???", color: "#fff" };
  }

  start(lines: VnLine[] | null, onDone?: () => void): void {
    if (!lines || lines.length === 0) {
      if (onDone) onDone();
      return;
    }
    this.scene = lines;
    this.idx = 0;
    this.charT = 0;
    this.animT = 0;
    this.onDone = onDone || null;
  }

  update(dt: number): void {
    if (!this.scene) return;
    const line = this.scene[this.idx];
    if (!line) return;
    this.charT = Math.min(line.text.length, this.charT + dt * TYPE_SPEED);
    this.animT += dt;
  }

  /** SPACE/ENTER/click: finish the typing, then advance a line. */
  advance(): void {
    if (!this.scene) return;
    const line = this.scene[this.idx];
    if (this.charT < line.text.length) {
      this.charT = line.text.length;
      return;
    }
    this.idx++;
    this.charT = 0;
    this.animT = 0;
    if (this.idx >= this.scene.length) {
      const cb = this.onDone;
      this.onDone = null;
      this.scene = null;
      if (cb) cb();
    }
  }

  /** Visible text so far (typewriter). */
  visibleText(): string {
    const line = this.line;
    if (!line) return "";
    return line.text.slice(0, Math.floor(this.charT));
  }

  state(): VnResult {
    if (!this.scene) return "done";
    const line = this.scene[this.idx];
    return this.charT < line.text.length ? "typing" : "line";
  }
}

// ---------------------------------------------------------------- scenarios
export function introScene(): VnLine[] {
  return [
    { who: "mona", pose: "neutral", text: "Pilot, sound off! The lattice has folded space over the hunting grounds once more." },
    { who: "mona", pose: "smug", text: "Your orders are simple: shatter every part, hunt the great wyverns, and survive my briefings." },
    { who: "volk", pose: "smug", text: "Tch. Try to keep up, greenhorn. The sky is not big enough for two aces." },
    { who: "mona", pose: "neutral", text: "Then let us make history! OPERATION: STRIKE HUNTER — LIFT OFF!" },
  ];
}

export function huntBriefing(questName: string): VnLine[] {
  return [
    { who: "mona", pose: "shock", text: "WARNING SIREN! A massive signature is descending — it is a HUNT target!" },
    { who: "arbiter", pose: "grin", text: "Hehehe... a fine beast, and finer prey. I have prepared a little game for its remains..." },
    { who: "mona", pose: "neutral", text: "Target confirmed: " + questName + "! Break all six parts, pilot — carving pays the bills!" },
    { who: "volk", pose: "smug", text: "And after the kill, the Lattice Trial awaits. The Arbiter never plays fair. Do not choke." },
  ];
}

export const QUEST_CLEAR_SCENE: VnLine[] = [
  { who: "mona", pose: "shock", text: "TARGET NEUTRALIZED! Parts carved, quest log updated — that is MY pilot!" },
  { who: "volk", pose: "smug", text: "Hmph. Lucky shooting. I will allow it." },
  { who: "arbiter", pose: "grin", text: "A reward! A prize! A... MUTATION... choose wisely~ your soul depends on it. Probably not." },
];

export const TRIAL_OPEN_SCENE: VnLine[] = [
  { who: "arbiter", pose: "grin", text: "WELCOME, WELCOME, to the LATTICE TRIAL! Four dimensions of pure, unfiltered RULES!" },
  { who: "arbiter", pose: "neutral", text: "Your knight moves in L-shapes across the planes — or slips along the FOURTH axis, hehehe!" },
  { who: "arbiter", pose: "grin", text: "Capture my pieces for power... but let one reach YOU, and it is PUNISHMENT TIME~" },
  { who: "mona", pose: "angry", text: "Pilot, calculate every move. The lattice of the Arbiter remembers." },
];

export const CHESS_WIN_SCENE: VnLine[] = [
  { who: "arbiter", pose: "shock", text: "NOOO! My beautiful pieces! Fine, fine — take your little buff and GO!" },
  { who: "volk", pose: "smug", text: "Pathetic. Even my ground crew calculates faster than that." },
];

export const CHESS_DRAW_SCENE: VnLine[] = [
  { who: "arbiter", pose: "grin", text: "Stalemate? How DULL. Take your gold and scram before I change the rules!" },
];

export const TAUNT_SCENES: VnLine[][] = [
  [
    { who: "volk", pose: "angry", text: "You call that evasive? My grandmother transport drone dodges better than you." },
    { who: "mona", pose: "neutral", text: "Enemy formation inbound! Stay sharp, pilot — the sky is watching." },
  ],
  [{ who: "volk", pose: "smug", text: "If you die out there, I am taking your parking spot. Forever." }],
  [
    { who: "mona", pose: "shock", text: "Carve every part you can, pilot! Mutations keep hunters alive out here." },
    { who: "volk", pose: "neutral", text: "...She is not wrong. Do not tell her I said so." },
  ],
];

export const CAPTURE_QUIPS = [
  "A fine capture! The lattice thanks you for the offering~",
  "Ooh! A piece bites the dust! I do love drama.",
  "Careful, hunter... greed slows the knight.",
];

export const BREAKTHROUGH_QUIP = "My my, one of MY pieces reached you! PUNISHMENT TIME is not over~";
export const TURN_QUIP = "Tick tock, hunter. The fourth axis is watching.";

export function pickTaunt(seed: number): VnLine[] {
  return TAUNT_SCENES[seed % TAUNT_SCENES.length];
}