import { emptyInput, type RideInput } from "./physics";

const BLOCKED_KEYS = new Set([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"]);

export class InputController {
  private keys = new Set<string>();
  private flyHeld = false;
  private hopHeld = false;
  private resetHeld = false;
  private flyPending = false;
  private hopPending = false;
  private resetPending = false;
  private touchFlyHeld = false;
  private touchHopHeld = false;
  touchThrottle = 0;
  touchSteer = 0;
  touchTurbo = false;
  touchClimb = 0;
  touchReset = false;

  constructor() {
    window.addEventListener("keydown", this.onKeyDown, { capture: true });
    window.addEventListener("keyup", this.onKeyUp, { capture: true });
  }

  get touchFly(): boolean {
    return this.touchFlyHeld;
  }

  set touchFly(active: boolean) {
    if (active && !this.touchFlyHeld) this.flyPending = true;
    this.touchFlyHeld = active;
  }

  get touchHop(): boolean {
    return this.touchHopHeld;
  }

  set touchHop(active: boolean) {
    if (active && !this.touchHopHeld) this.hopPending = true;
    this.touchHopHeld = active;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown, { capture: true });
    window.removeEventListener("keyup", this.onKeyUp, { capture: true });
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase();
    if (BLOCKED_KEYS.has(key) || event.code === "Space") {
      event.preventDefault();
    }
    this.keys.add(key);
    if (event.code === "Space") {
      this.keys.add(" ");
    }
    this.armEdges();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key.toLowerCase());
    if (event.code === "Space") {
      this.keys.delete(" ");
    }
    this.flyHeld = this.keys.has("f");
    this.hopHeld = this.keys.has(" ");
    this.resetHeld = this.keys.has("r");
  };

  private armEdges(): void {
    const flyPressed = this.keys.has("f");
    if (flyPressed && !this.flyHeld) this.flyPending = true;
    this.flyHeld = flyPressed;

    const hopPressed = this.keys.has(" ");
    if (hopPressed && !this.hopHeld) this.hopPending = true;
    this.hopHeld = hopPressed;

    const resetPressed = this.keys.has("r");
    if (resetPressed && !this.resetHeld) this.resetPending = true;
    this.resetHeld = resetPressed;
  }

  sample(): RideInput {
    const input = emptyInput();
    const up = this.keys.has("w") || this.keys.has("arrowup");
    const down = this.keys.has("s") || this.keys.has("arrowdown");
    const left = this.keys.has("a") || this.keys.has("arrowleft");
    const right = this.keys.has("d") || this.keys.has("arrowright");
    input.throttle = (up ? 1 : 0) + (down ? -1 : 0) + this.touchThrottle;
    input.steer = (right ? 1 : 0) + (left ? -1 : 0) + this.touchSteer;
    input.turbo = this.keys.has("shift") || this.touchTurbo;
    input.climb = (this.keys.has("e") ? 1 : 0) + (this.keys.has("q") ? -1 : 0) + this.touchClimb;

    if (this.touchReset) {
      this.resetPending = true;
      this.touchReset = false;
    }

    input.toggleFly = this.flyPending;
    input.hop = this.hopPending;
    input.reset = this.resetPending;
    this.flyPending = false;
    this.hopPending = false;
    this.resetPending = false;
    return input;
  }
}
