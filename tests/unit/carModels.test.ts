import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RoadFeature } from "../../src/game/worldData";
import { carSpec } from "../../src/world/carSize";
import { createTrafficSim } from "../../src/world/trafficSim";
import { BRAKE_DIM, BRAKE_HOT, brakeLightsOn } from "../../src/world/carLights";

const roads = (JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as { roads: RoadFeature[] }).roads;

function readGlb(path: string): { json: any; bin: Buffer } {
  const data = readFileSync(path);
  const jsonLen = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  return { json, bin: data.subarray(binStart) };
}

function accessorBounds(json: any, bin: Buffer, accessorIndex: number) {
  const acc = json.accessors[accessorIndex];
  const view = json.bufferViews[acc.bufferView];
  const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < acc.count; i++) {
    for (let k = 0; k < 3; k++) {
      const value = bin.readFloatLE(start + (i * 3 + k) * 4);
      min[k] = Math.min(min[k]!, value);
      max[k] = Math.max(max[k]!, value);
    }
  }
  return { min, max, count: acc.count as number };
}

function meshTriangles(json: any): number {
  let tris = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const acc = json.accessors[prim.indices ?? prim.attributes.POSITION];
      tris += acc.count / 3;
    }
  }
  return tris;
}

const MODELS = [
  { kind: 0, file: "public/assets/cars/normal-car-2.glb", length: 4.3 },
  { kind: 1, file: "public/assets/cars/normal-car-1.glb", length: 4.3 },
  { kind: 2, file: "public/assets/cars/suv.glb", length: 4.4 },
];

describe("Automodelle", () => {
  it("nutzt drei Typen und feste Maße aus den angepassten Modellen", () => {
    expect(carSpec(3)).toEqual(carSpec(0));
    for (const model of MODELS) {
      const spec = carSpec(model.kind);
      expect(spec.width).toBeGreaterThanOrEqual(1.75);
      expect(spec.width).toBeLessThanOrEqual(1.9);
      expect(spec.length).toBeGreaterThanOrEqual(4.2);
      expect(spec.length).toBeLessThanOrEqual(4.6);
      expect(spec.wheelRadius * 2).toBeGreaterThanOrEqual(0.62);
      expect(spec.wheelRadius * 2).toBeLessThanOrEqual(0.72);
      if (model.kind === 2) {
        expect(spec.height).toBeGreaterThanOrEqual(1.6);
        expect(spec.height).toBeLessThanOrEqual(1.7);
      } else {
        expect(spec.height).toBeGreaterThanOrEqual(1.4);
        expect(spec.height).toBeLessThanOrEqual(1.5);
      }
      expect(spec.axle).toBeGreaterThan(1);
      expect(spec.halfTrack).toBeGreaterThan(0.6);
    }
    expect(carSpec(2).height).toBeGreaterThan(carSpec(1).height);
  });

  it("hält jedes Modell unter 5000 Dreiecken und zeigt die Front nach -z", () => {
    const wheel = readGlb("public/assets/cars/wheel.glb");
    const wheelTris = meshTriangles(wheel.json);
    for (const model of MODELS) {
      const glb = readGlb(model.file);
      const tris = meshTriangles(glb.json) + wheelTris * 4;
      expect(tris).toBeLessThanOrEqual(5000);
      expect(tris).toBeGreaterThan(500);
      const names = (glb.json.meshes ?? []).map((mesh: { name?: string }) => mesh.name);
      expect(names).toEqual(expect.arrayContaining(["paint", "rest", "brake"]));
      let front = Infinity;
      let back = -Infinity;
      for (const mesh of glb.json.meshes ?? []) {
        for (const prim of mesh.primitives ?? []) {
          const bounds = accessorBounds(glb.json, glb.bin, prim.attributes.POSITION);
          front = Math.min(front, bounds.min[2]!);
          back = Math.max(back, bounds.max[2]!);
        }
      }
      const brake = (glb.json.meshes ?? []).find((mesh: { name?: string }) => mesh.name === "brake");
      const brakeBounds = accessorBounds(glb.json, glb.bin, brake.primitives[0].attributes.POSITION);
      const brakeZ = (brakeBounds.min[2]! + brakeBounds.max[2]!) * 0.5;
      expect(brakeZ).toBeGreaterThan(0);
      expect(front).toBeLessThan(0);
      expect(back).toBeGreaterThan(0);
      const spec = carSpec(model.kind);
      expect(back - front).toBeGreaterThan(spec.length - 0.05);
      expect(back - front).toBeLessThan(spec.length + 0.05);
      const wheelBox = accessorBounds(wheel.json, wheel.bin, wheel.json.meshes[0].primitives[0].attributes.POSITION);
      expect(wheelBox.max[1]! - wheelBox.min[1]!).toBeGreaterThan(0.6);
      const colors = wheel.json.accessors[wheel.json.meshes[0].primitives[0].attributes.COLOR_0];
      expect(colors.count).toBeGreaterThan(80);
    }
  });

  it("vergibt im Verkehr nur die drei Modelltypen", () => {
    const sim = createTrafficSim(roads);
    expect(sim.cars.length).toBeGreaterThan(0);
    expect(sim.cars.every((car) => car.kind === 0 || car.kind === 1 || car.kind === 2)).toBe(true);
  });

  it("schaltet das Bremslicht beim Bremsen und beim Warten ein", () => {
    expect(brakeLightsOn({ parked: false, braking: true, speed: 4 })).toBe(true);
    expect(brakeLightsOn({ parked: false, braking: false, speed: 0 })).toBe(true);
    expect(brakeLightsOn({ parked: false, braking: false, speed: 6 })).toBe(false);
    expect(brakeLightsOn({ parked: true, braking: false, speed: 0 })).toBe(false);
  });

  it("lässt das Bremslicht klar rot und heller als im Ruhezustand leuchten", () => {
    expect(BRAKE_HOT.r).toBeGreaterThan(BRAKE_HOT.g + 0.45);
    expect(BRAKE_HOT.r).toBeGreaterThan(BRAKE_HOT.b + 0.45);
    const hot = BRAKE_HOT.r + BRAKE_HOT.g + BRAKE_HOT.b;
    const dim = BRAKE_DIM.r + BRAKE_DIM.g + BRAKE_DIM.b;
    expect(hot).toBeGreaterThan(dim + 0.6);
    const source = readFileSync("src/world/traffic.ts", "utf8");
    expect(source).toContain("BRAKE_HOT");
    expect(source).toContain("BRAKE_DIM");
  });
});
