import { describe, expect, it } from "vitest";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_OUTER_R } from "../../src/world/landmarks";
import {
  ASPHALT_MAIN_LIFT,
  ASPHALT_MAIN_POLY_OFFSET,
  ROAD_LINE_POLY_OFFSET,
  ROUNDABOUT_APPROACH_SPLIT_R,
  ROUNDABOUT_RING_LIFT,
  ROUNDABOUT_RING_POLY_OFFSET,
  approachRoadLift,
} from "../../src/world/roads";

describe("Kreiselhöhe", () => {
  it("legt den Fahrbahnring höchstens 5 cm über die Zufahrt", () => {
    expect(ROUNDABOUT_RING_LIFT - ASPHALT_MAIN_LIFT).toBeLessThan(0.05);
    expect(ROUNDABOUT_RING_LIFT).toBeGreaterThanOrEqual(ASPHALT_MAIN_LIFT);
  });

  it("zieht die Zufahrt am Kreiselrand auf die Ringhöhe, ohne Stufe", () => {
    const x = ROUNDABOUT_ISLAND.x + ROUNDABOUT_APPROACH_SPLIT_R;
    const z = ROUNDABOUT_ISLAND.z;
    expect(approachRoadLift(x, z, ASPHALT_MAIN_LIFT)).toBeCloseTo(ROUNDABOUT_RING_LIFT, 5);
    expect(ROUNDABOUT_APPROACH_SPLIT_R).toBeLessThan(ROUNDABOUT_OUTER_R);
  });

  it("hält den Kreiselring per Polygon-Offset vor Fahrbahn und Linien, gegen Schlieren", () => {
    expect(ROUNDABOUT_RING_POLY_OFFSET).toBeLessThan(ROAD_LINE_POLY_OFFSET);
    expect(ROAD_LINE_POLY_OFFSET).toBeLessThan(ASPHALT_MAIN_POLY_OFFSET);
  });
});
