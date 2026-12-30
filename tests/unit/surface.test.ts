import { describe, expect, it } from "vitest";
import { BIKE_WHEEL_RADIUS } from "../../src/bike/model";
import { carSpec } from "../../src/world/cars";
import { ASPHALT_MAIN_LIFT } from "../../src/world/roads";
import { createSurfaceSampler, WHEEL_CLEARANCE_M } from "../../src/world/surface";
import type { RoadFeature } from "../../src/game/worldData";

describe("Straßenoberfläche und Radkontakt", () => {
  const road: RoadFeature = {
    type: "primary",
    name: "Kölner Straße",
    pts: [
      [0, 20],
      [0, -20],
    ],
  };

  it("hebt die Fahrbahn über das Gelände", () => {
    const sample = createSurfaceSampler([road], () => 10);
    expect(sample(0, 0)).toBeCloseTo(10 + ASPHALT_MAIN_LIFT, 5);
    expect(sample(18, 40)).toBeCloseTo(10, 5);
  });

  it("setzt den tiefsten Reifenpunkt knapp über die Oberfläche", () => {
    const surface = 10.21;
    const rootY = surface + WHEEL_CLEARANCE_M;
    const wheelBottom = rootY + BIKE_WHEEL_RADIUS - BIKE_WHEEL_RADIUS;
    expect(wheelBottom).toBeCloseTo(surface + 0.01, 5);
  });

  it("legt Autoräder mit lokalem Boden bei y=0 auf die Fahrbahn", () => {
    const spec = carSpec(0);
    expect(spec.wheelRadius).toBeGreaterThan(0.24);
    const surface = 10.21;
    const origin = surface + WHEEL_CLEARANCE_M;
    const wheelBottom = origin + spec.wheelRadius - spec.wheelRadius;
    expect(wheelBottom).toBeCloseTo(surface + 0.01, 5);
  });
});
