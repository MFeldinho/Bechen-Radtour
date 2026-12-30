import { describe, expect, it } from "vitest";
import { createCameraBlocked, type CameraObstacleSource } from "../../src/camera/obstacles";

function source(partial: Partial<CameraObstacleSource> = {}): CameraObstacleSource {
  return {
    insideBuilding: () => false,
    buildingTop: () => 15,
    ground: () => 10,
    trees: [],
    hedges: [],
    donkey: null,
    ...partial,
  };
}

describe("Kamerahindernisse", () => {
  it("lässt die Kamera über einem 5 m hohen Haus frei", () => {
    const blocked = createCameraBlocked(
      source({
        insideBuilding: () => true,
        buildingTop: () => 15,
      }),
    );
    expect(blocked(0, 16.2, 0)).toBe(false);
  });

  it("hält die Kamera in einem höheren Haus", () => {
    const blocked = createCameraBlocked(
      source({
        insideBuilding: () => true,
        buildingTop: () => 18.4,
      }),
    );
    expect(blocked(0, 16.2, 0)).toBe(true);
  });

  it("meldet eine Hecke über das Suchraster", () => {
    const blocked = createCameraBlocked(
      source({
        hedges: [{ x: 4, z: 0, yaw: 0, width: 0.5, length: 2.4 }],
      }),
    );
    expect(blocked(4, 11.0, 0)).toBe(true);
    expect(blocked(8, 11.0, 0)).toBe(false);
  });

  it("meldet die Eselstatue", () => {
    const blocked = createCameraBlocked(
      source({
        donkey: { x: 19.68, z: -13.03, yaw: 0, halfLength: 2.4, halfWidth: 1.1, height: 5.4 },
      }),
    );
    expect(blocked(19.68, 13.2, -13.03)).toBe(true);
    expect(blocked(19.68, 16.2, -13.03)).toBe(false);
  });

  it("meldet Gelände unter der Kamera", () => {
    const blocked = createCameraBlocked(source({ ground: () => 12 }));
    expect(blocked(0, 12.1, 0)).toBe(true);
    expect(blocked(0, 13.4, 0)).toBe(false);
  });

  it("blockiert 1,1 m entlang der echten Hecke bei 45 Grad", () => {
    const yaw = Math.PI / 4;
    const hedge = { x: 4, z: -2, yaw, width: 0.46, length: 2.4 };
    const blocked = createCameraBlocked(source({ hedges: [hedge] }));
    // Three.js dreht die lokale Längsachse +Z mit rotateY(yaw).
    const along = 1.1;
    const x = hedge.x + Math.sin(yaw) * along;
    const z = hedge.z + Math.cos(yaw) * along;
    expect(blocked(x, 11.0, z)).toBe(true);
    expect(blocked(hedge.x + Math.cos(yaw) * along, 11.0, hedge.z - Math.sin(yaw) * along)).toBe(false);
  });

  it("blockiert 2 m entlang des Esels im echten Winkel und mit den Statuenmaßen", () => {
    const yaw = Math.atan2(-(24 - -13.03), 5 - 19.68) + Math.PI * 0.5;
    const donkey = {
      x: 19.68,
      z: -13.03,
      yaw,
      halfLength: 4.055,
      halfWidth: 1.16,
      height: 5.379,
    };
    const blocked = createCameraBlocked(source({ donkey }));
    // Die Statue liegt mit der Länge auf der lokalen x-Achse.
    const along = 2;
    const x = donkey.x + Math.cos(yaw) * along;
    const z = donkey.z - Math.sin(yaw) * along;
    expect(blocked(x, 12.4, z)).toBe(true);
    expect(blocked(donkey.x + Math.sin(yaw) * along, 12.4, donkey.z + Math.cos(yaw) * along)).toBe(false);
    expect(blocked(donkey.x, 10 + donkey.height + 0.2, donkey.z)).toBe(false);
  });
});
