import { describe, expect, it } from "vitest";
import {
  ASPHALT_MAIN_LIFT,
  ASPHALT_MAIN_POLY_OFFSET,
  ROAD_LINE_POLY_OFFSET,
  ROUNDABOUT_RING_LIFT,
  ROUNDABOUT_RING_POLY_OFFSET,
} from "../../src/world/roads";

describe("Kreiselhöhe", () => {
  it("legt den Fahrbahnring höchstens 5 cm über die Zufahrt", () => {
    expect(ROUNDABOUT_RING_LIFT - ASPHALT_MAIN_LIFT).toBeLessThan(0.05);
    expect(ROUNDABOUT_RING_LIFT).toBeGreaterThanOrEqual(ASPHALT_MAIN_LIFT);
  });

  it("hält den Kreiselring per Polygon-Offset vor Fahrbahn und Linien, gegen Schlieren", () => {
    expect(ROUNDABOUT_RING_POLY_OFFSET).toBeLessThan(ROAD_LINE_POLY_OFFSET);
    expect(ROAD_LINE_POLY_OFFSET).toBeLessThan(ASPHALT_MAIN_POLY_OFFSET);
  });
});
