import { emptyInput, type RideInput } from "./physics";

const BLOCKED_KEYS = new Set([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"]);

export class InputController {
  private keys = new Set<string>();
  private flyLatch = false;
  private hopLatch = false;
  private resetLatch = false;
  touchThrottle = 0;
  touchSteer = 0;
  touchTurbo = false;
  touchClimb = 0;
  touchFly = false;
  touchHop = false;
  touchReset = false;

  constructor() {
    window.addEventListener("keydown", this.onKeyDown, { capture: true });
    window.addEventListener("keyup", this.onKeyUp, { capture: true });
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
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key.toLowerCase());
    if (event.code === "Space") {
      this.keys.delete(" ");
    }
  };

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

    const flyPressed = this.keys.has("f") || this.touchFly;
    input.toggleFly = flyPressed && !this.flyLatch;
    this.flyLatch = flyPressed;

    const hopPressed = this.keys.has(" ") || this.touchHop;
    input.hop = hopPressed && !this.hopLatch;
    this.hopLatch = hopPressed;

    const resetPressed = this.keys.has("r") || this.touchReset;
    input.reset = resetPressed && !this.resetLatch;
    this.resetLatch = resetPressed;
    this.touchReset = false;
    return input;
  }
}
