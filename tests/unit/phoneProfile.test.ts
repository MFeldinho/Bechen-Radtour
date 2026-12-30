import { describe, expect, it } from "vitest";
import { phoneProfileActive } from "../../src/game/phoneProfile";

describe("Handy-Profil", () => {
  it("gilt auf Touch-Geräten und nicht nur wegen niedriger Fensterhöhe", () => {
    expect(phoneProfileActive({ coarsePointer: true, qa: false, search: "" })).toBe(true);
    expect(phoneProfileActive({ coarsePointer: false, qa: false, search: "", height: 640 })).toBe(false);
  });

  it("bleibt im QA-Modus aus und lässt sich per Parameter erzwingen", () => {
    expect(phoneProfileActive({ coarsePointer: true, qa: true, search: "" })).toBe(false);
    expect(phoneProfileActive({ coarsePointer: false, qa: true, search: "?qa=1&profil=handy" })).toBe(true);
    expect(phoneProfileActive({ coarsePointer: false, qa: false, search: "?profil=handy" })).toBe(true);
    expect(phoneProfileActive({ coarsePointer: true, qa: false, search: "?profil=alt" })).toBe(false);
  });
});
