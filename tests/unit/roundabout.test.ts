import { describe, expect, it } from "vitest";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_OUTER_R } from "../../src/world/landmarks";
import { ribbonOverlapsRoundabout } from "../../src/world/roads";

describe("Kreisverkehr", () => {
  it("erkennt Fahrbahnbänder, die in den Kreisel ragen", () => {
    const inside: [number, number][] = [
      [ROUNDABOUT_ISLAND.x + 4, ROUNDABOUT_ISLAND.z],
      [ROUNDABOUT_ISLAND.x + 8, ROUNDABOUT_ISLAND.z],
      [ROUNDABOUT_ISLAND.x + 8, ROUNDABOUT_ISLAND.z + 2],
      [ROUNDABOUT_ISLAND.x + 4, ROUNDABOUT_ISLAND.z + 2],
    ];
    const outside: [number, number][] = [
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R + 1.6, ROUNDABOUT_ISLAND.z],
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R + 4.8, ROUNDABOUT_ISLAND.z],
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R + 4.8, ROUNDABOUT_ISLAND.z + 2],
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R + 1.6, ROUNDABOUT_ISLAND.z + 2],
    ];
    const mouth: [number, number][] = [
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R - 0.7, ROUNDABOUT_ISLAND.z - 3.4],
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R - 0.7, ROUNDABOUT_ISLAND.z + 3.4],
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R + 2.4, ROUNDABOUT_ISLAND.z + 3.4],
      [ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R + 2.4, ROUNDABOUT_ISLAND.z - 3.4],
    ];
    const spanning: [number, number][] = [
      [ROUNDABOUT_ISLAND.x - 16, ROUNDABOUT_ISLAND.z - 1.2],
      [ROUNDABOUT_ISLAND.x + 16, ROUNDABOUT_ISLAND.z - 1.2],
      [ROUNDABOUT_ISLAND.x + 16, ROUNDABOUT_ISLAND.z + 1.2],
      [ROUNDABOUT_ISLAND.x - 16, ROUNDABOUT_ISLAND.z + 1.2],
    ];
    expect(ribbonOverlapsRoundabout(inside)).toBe(true);
    expect(ribbonOverlapsRoundabout(outside)).toBe(false);
    expect(ribbonOverlapsRoundabout(spanning)).toBe(true);
    expect(ribbonOverlapsRoundabout(mouth)).toBe(false);
  });
});
