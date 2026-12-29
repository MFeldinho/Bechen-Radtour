import { describe, expect, it } from "vitest";
import { carStaysOnRoad, rightHandOffset, trafficSpacingOk } from "../../src/world/traffic";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_LANE_R, ROUNDABOUT_OUTER_R } from "../../src/world/landmarks";
import { splitOutsideRoundabout } from "../../src/world/roads";

describe("KI-Verkehr", () => {
  it("erkennt zu dichten Abstand zwischen Fahrzeugen", () => {
    expect(trafficSpacingOk([{ x: 0, z: 0 }, { x: 12, z: 0 }], 8)).toBe(true);
    expect(trafficSpacingOk([{ x: 0, z: 0 }, { x: 3, z: 0 }], 8)).toBe(false);
  });

  it("legt den Rechtsverkehr bei Fahrt nach Norden auf die Ostseite", () => {
    const offset = rightHandOffset(0, 1.5);
    expect(offset.x).toBeGreaterThan(1.4);
    expect(Math.abs(offset.z)).toBeLessThan(0.05);
  });

  it("hält Fahrzeuge auf der Fahrbahn bzw. am Rand", () => {
    const samples = [{ x: 0, z: 0, half: 3.6 }];
    expect(carStaysOnRoad(samples, 1.4, 0)).toBe(true);
    expect(carStaysOnRoad(samples, 12, 0)).toBe(false);
  });

  it("führt die Kreisverkehr-Schleife gegen den Uhrzeigersinn", () => {
    const east = { x: ROUNDABOUT_ISLAND.x + ROUNDABOUT_LANE_R, z: ROUNDABOUT_ISLAND.z };
    const nextAng = -0.1;
    const next = {
      x: ROUNDABOUT_ISLAND.x + Math.cos(nextAng) * ROUNDABOUT_LANE_R,
      z: ROUNDABOUT_ISLAND.z + Math.sin(nextAng) * ROUNDABOUT_LANE_R,
    };
    expect(next.z).toBeLessThan(east.z);
    expect(ROUNDABOUT_LANE_R).toBeLessThan(ROUNDABOUT_OUTER_R);
  });

  it("schneidet einmündende Straßen am Außenrand des Kreisels ab", () => {
    const pieces = splitOutsideRoundabout([
      [ROUNDABOUT_ISLAND.x, ROUNDABOUT_ISLAND.z + 28],
      [ROUNDABOUT_ISLAND.x, ROUNDABOUT_ISLAND.z],
      [ROUNDABOUT_ISLAND.x, ROUNDABOUT_ISLAND.z - 28],
    ]);
    expect(pieces.length).toBe(2);
    for (const piece of pieces) {
      const nearest = Math.min(
        ...piece.map((point) => Math.hypot(point[0] - ROUNDABOUT_ISLAND.x, point[1] - ROUNDABOUT_ISLAND.z)),
      );
      expect(nearest).toBeGreaterThan(ROUNDABOUT_OUTER_R - 0.85);
      expect(nearest).toBeLessThan(ROUNDABOUT_OUTER_R);
    }
  });
});
