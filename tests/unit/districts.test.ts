import { describe, expect, it } from "vitest";
import { districtName } from "../../src/game/districts";

describe("Straßennamen", () => {
  it("nennt den Startbereich Bechener Esel", () => {
    expect(districtName(5, 24, "Kölner Straße")).toBe("Bechener Esel");
  });

  it("nennt den Kirchhügel St. Antonius", () => {
    expect(districtName(-120, -8, "Odenthaler Straße")).toBe("St. Antonius · Kirchplatz");
    expect(districtName(-80, -0.4, "Alte Schulstraße")).toBe("St. Antonius · Kirchplatz");
  });

  it("nennt die Hauptachse Kölner Straße", () => {
    expect(districtName(40, -20, "Kölner Straße")).toBe("Kölner Straße");
  });
});
