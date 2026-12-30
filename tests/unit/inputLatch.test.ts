import { afterEach, describe, expect, it } from "vitest";
import { InputController } from "../../src/game/input";

type Listener = (event: { key: string; code: string; preventDefault: () => void }) => void;

function installWindow(): { down: (key: string, code?: string) => void; up: (key: string, code?: string) => void } {
  const listeners = new Map<string, Listener[]>();
  const fake = {
    addEventListener(type: string, listener: Listener) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((item) => item !== listener),
      );
    },
  };
  (globalThis as { window?: typeof fake }).window = fake;
  const fire = (type: string, key: string, code: string) => {
    for (const listener of listeners.get(type) ?? []) {
      listener({ key, code, preventDefault() {} });
    }
  };
  return {
    down: (key, code = key) => fire("keydown", key, code),
    up: (key, code = key) => fire("keyup", key, code),
  };
}

describe("Eingaben merken", () => {
  let input: InputController | undefined;

  afterEach(() => {
    input?.dispose();
    input = undefined;
  });

  it("merkt einen kurzen Druck auf F, R und Leertaste bis zum Verbrauch", () => {
    const keys = installWindow();
    input = new InputController();
    keys.down("f");
    keys.up("f");
    keys.down("r");
    keys.up("r");
    keys.down(" ", "Space");
    keys.up(" ", "Space");
    const step = input.sample();
    expect(step.toggleFly).toBe(true);
    expect(step.reset).toBe(true);
    expect(step.hop).toBe(true);
    const again = input.sample();
    expect(again.toggleFly).toBe(false);
    expect(again.reset).toBe(false);
    expect(again.hop).toBe(false);
  });

  it("wirkt bei gehaltener Taste genau einmal", () => {
    const keys = installWindow();
    input = new InputController();
    keys.down("f");
    expect(input.sample().toggleFly).toBe(true);
    expect(input.sample().toggleFly).toBe(false);
    keys.up("f");
    keys.down("f");
    expect(input.sample().toggleFly).toBe(true);
  });

  it("merkt Touch-Fliegen und Touch-Sprung bis zum Verbrauch", () => {
    installWindow();
    input = new InputController();
    input.touchFly = true;
    input.touchHop = true;
    input.touchFly = false;
    input.touchHop = false;
    const step = input.sample();
    expect(step.toggleFly).toBe(true);
    expect(step.hop).toBe(true);
    expect(input.sample().toggleFly).toBe(false);
    expect(input.sample().hop).toBe(false);
  });
});
