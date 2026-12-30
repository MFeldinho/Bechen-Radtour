import { describe, expect, it } from "vitest";
import { createBikeBlocked, type CameraObstacleSource } from "../../src/camera/obstacles";
import { cullRadiusM, visibleInstances } from "../../src/world/instanceCull";

describe("Instanzschnitt", () => {
  const items = [
    { x: 0, z: 0 },
    { x: 40, z: 0 },
    { x: 180, z: 0 },
    { x: 0, z: -220 },
  ];

  it("zeichnet nur Instanzen im Umkreis und lässt die volle Liste für die Kollision", () => {
    const visible = visibleInstances(items, 0, 0, cullRadiusM(false, 2));
    expect(visible).toHaveLength(2);
    expect(items).toHaveLength(4);

    const source: CameraObstacleSource = {
      insideBuilding: () => false,
      buildingTop: () => 16,
      ground: () => 10,
      trees: items.map((item) => ({ x: item.x, z: item.z, scale: 1, kind: "leaf" as const })),
      hedges: [{ x: 180, z: 0, yaw: 0, width: 0.5, length: 2.4 }],
      donkey: null,
    };
    const blocked = createBikeBlocked(source);
    expect(blocked(180, 11.2, 0)).toBe(true);
    expect(blocked(180, 11.1, 0.1)).toBe(true);
  });

  it("nimmt im Flug einen größeren Umkreis", () => {
    expect(cullRadiusM(true, 18)).toBeGreaterThan(cullRadiusM(false, 2));
    const flying = visibleInstances(items, 0, 0, cullRadiusM(true, 18));
    expect(flying.length).toBeGreaterThan(visibleInstances(items, 0, 0, cullRadiusM(false, 2)).length);
  });
});
