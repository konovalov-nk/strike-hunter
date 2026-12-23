// Tiny WebAudio SFX synth (ported from the shipped game's beep/SFX set).
// Degrades to silence when WebAudio is unavailable.
export class Sfx {
  private ctx: AudioContext | null = null;
  muted = false;

  private ac(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = typeof AudioContext !== "undefined" ? AudioContext : null;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  beep(freq: number, dur: number, type: OscillatorType = "square", vol = 0.03, slide = 0): void {
    const ac = this.ac();
    if (!ac) return;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ac.currentTime + dur);
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + dur);
  }

  shoot(): void {
    this.beep(880, 0.05, "square", 0.015, -300);
  }
  hit(): void {
    this.beep(220, 0.06, "sawtooth", 0.02, -80);
  }
  break_(): void {
    this.beep(140, 0.12, "sawtooth", 0.03, -60);
  }
  hurt(): void {
    this.beep(110, 0.2, "sawtooth", 0.05, -40);
  }
  pick(): void {
    this.beep(1200, 0.06, "triangle", 0.02, 200);
  }
  heart(): void {
    this.beep(700, 0.1, "sine", 0.03, 300);
  }
  quest(): void {
    this.beep(520, 0.12, "triangle", 0.04, 260);
    setTimeout(() => this.beep(780, 0.16, "triangle", 0.04, 200), 110);
  }
  deny(): void {
    this.beep(160, 0.09, "square", 0.02, -40);
  }
  bomb(): void {
    this.beep(70, 0.4, "sawtooth", 0.06, -30);
  }
  chess(): void {
    this.beep(440, 0.08, "triangle", 0.03, 120);
  }
}