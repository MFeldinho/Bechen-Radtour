export class GameAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  unlock(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        return;
      }
      this.ctx = new Ctor();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  playBoost(): void {
    this.tone(180, 0.12, "sawtooth", 0.05, 420);
  }

  playCollect(): void {
    this.tone(660, 0.09, "triangle", 0.07, 990);
  }

  playTakeoff(): void {
    this.tone(240, 0.18, "sine", 0.06, 520);
  }

  playJump(): void {
    this.tone(140, 0.16, "square", 0.04, 90);
    this.tone(320, 0.12, "triangle", 0.035, 180);
  }

  playLand(): void {
    this.tone(90, 0.1, "sine", 0.05, 50);
  }

  private tone(startHz: number, duration: number, type: OscillatorType, gainValue: number, endHz: number): void {
    if (this.muted) {
      return;
    }
    this.unlock();
    if (!this.ctx) {
      return;
    }
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), now + duration);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
