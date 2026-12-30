import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createBikeBlocked, type CameraObstacleSource } from "../../src/camera/obstacles";
import { decodeDgm1, sampleDgm1, type Dgm1Meta } from "../../src/game/dgm1";
import { lonLatToLocal } from "../../src/game/coords";
import { createRideState, emptyInput, speedKmh, type RideState } from "../../src/game/physics";
import { POIS } from "../../src/game/pois";
import { advanceRide } from "../../src/game/rideStep";
import { terrainSlope } from "../../src/game/terrainSlope";
import type { BuildingFeature } from "../../src/game/worldData";
import { buildBuildingIndex, insideBuilding } from "../../src/world/spatial";

const DT = 1 / 60;

function source(partial: Partial<CameraObstacleSource> = {}): CameraObstacleSource {
  return {
    insideBuilding: () => false,
    buildingTop: () => 16,
    ground: () => 10,
    trees: [],
    hedges: [],
    donkey: null,
    ...partial,
  };
}

function terrainSampler() {
  const meta = JSON.parse(readFileSync("public/assets/bechen/bechen-dgm1-grid-513.json", "utf8")) as Dgm1Meta;
  const raw = gunzipSync(readFileSync("public/assets/bechen/bechen-dgm1-grid-513.bin.gz"));
  const grid = decodeDgm1(meta, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return (x: number, z: number) => sampleDgm1(grid, x, z);
}

function step(
  state: RideState,
  patch: Partial<ReturnType<typeof emptyInput>>,
  blocked: (x: number, y: number, z: number) => boolean,
  ground: (x: number, z: number) => number,
  slope = 0,
): RideState {
  return advanceRide(state, { ...emptyInput(), ...patch }, DT, { groundHeight: ground(state.x, state.z), slope }, blocked, ground);
}

describe("R3-Nachbesserung", () => {
  it("setzt das Rad von überall an den Start, auch von der Kölner Straße Süd", () => {
    const osm = JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as { buildings: BuildingFeature[] };
    const houses = buildBuildingIndex(osm.buildings);
    const blocked = createBikeBlocked(
      source({
        insideBuilding: (x, z) => insideBuilding(x, z, houses.index, houses.buildings),
        donkey: { x: 19.68, z: -13.03, yaw: -0.3774296071838499, halfLength: 4.055, halfWidth: 1.16, height: 5.379 },
      }),
    );
    const koeln = POIS.find((poi) => poi.id === "koeln-sued")!;
    const from = lonLatToLocal(koeln.lon, koeln.lat);
    let state = createRideState(10);
    state.x = from.x;
    state.z = from.z;
    state.height = 11.05;
    state.speedMps = 6;
    const reset = step(state, { reset: true }, blocked, () => 10);
    expect(reset.x).toBeCloseTo(5, 5);
    expect(reset.z).toBeCloseTo(24, 5);
    expect(reset.mode).toBe("ground");
    expect(reset.speedMps).toBe(0);

    state = createRideState(10);
    state.x = 40;
    state.z = -8;
    state.height = 11.05;
    const again = step(state, { reset: true }, blocked, () => 10);
    expect(again.x).toBeCloseTo(5, 5);
    expect(again.z).toBeCloseTo(24, 5);
  });

  it("landet neben dem Haus im Bodenmodus und lässt den Flug über dem Dach unberührt", () => {
    const house = createBikeBlocked(source({ insideBuilding: (x, z) => Math.abs(x) < 4 && Math.abs(z) < 4, buildingTop: () => 16 }));
    let fly = createRideState(10);
    fly.mode = "fly";
    fly.x = 0;
    fly.z = 0;
    fly.height = 18;
    const landed = step(fly, { toggleFly: true }, house, () => 10);
    expect(landed.mode).toBe("ground");
    expect(house(landed.x, landed.height, landed.z)).toBe(false);
    expect(Math.hypot(landed.x, landed.z)).toBeGreaterThan(4);

    let low = createRideState(10);
    low.mode = "fly";
    low.x = 0;
    low.z = 0;
    low.height = 12;
    const stillFlying = step(low, {}, house, () => 10);
    expect(stillFlying.mode).toBe("fly");
    expect(stillFlying.x).toBeCloseTo(0, 5);
    expect(stillFlying.z).toBeCloseTo(0, 5);
    expect(stillFlying.height).toBeGreaterThan(11.5);
  });

  it("bleibt ohne Eingabe stehen und rollt bergauf mit Gas nicht rückwärts", () => {
    const open = () => false;
    let stand = createRideState(10);
    for (let i = 0; i < 180; i++) stand = step(stand, {}, open, () => 10, 0.1);
    expect(Math.abs(stand.speedMps)).toBeLessThan(0.05);
    expect(speedKmh(stand)).toBeLessThan(0.2);

    let downhill = createRideState(10);
    for (let i = 0; i < 180; i++) downhill = step(downhill, {}, open, () => 10, -0.1);
    expect(Math.abs(downhill.speedMps)).toBeLessThan(0.05);

    let half = createRideState(10);
    for (let i = 0; i < 240; i++) {
      half = step(half, { throttle: 0.5 }, open, () => 10, 0.15);
      expect(half.speedMps).toBeGreaterThanOrEqual(-0.05);
    }
    expect(half.speedMps).toBeGreaterThan(0.4);

    let steep = createRideState(10);
    for (let i = 0; i < 240; i++) {
      steep = step(steep, { throttle: 1 }, open, () => 10, 0.26);
      expect(steep.speedMps).toBeGreaterThanOrEqual(-0.05);
    }
  });

  it("hält mit vollem Gas mindestens 8 km/h auf den steilen Ortswegen", () => {
    const sample = terrainSampler();
    const open = () => false;
    const spots = [
      { x: 696, z: 61, minSlope: 0.18 },
      { x: 136.1, z: -403.5, minSlope: 0.2 },
    ];
    for (const spot of spots) {
      let best = { slope: -1, heading: 0 };
      for (let heading = 0; heading < 360; heading += 5) {
        const slope = terrainSlope(sample, spot.x, spot.z, heading);
        if (slope > best.slope) best = { slope, heading };
      }
      expect(best.slope, `${spot.x},${spot.z}`).toBeGreaterThan(spot.minSlope);
      let state = createRideState(sample(spot.x, spot.z));
      state.x = spot.x;
      state.z = spot.z;
      state.headingDeg = best.heading;
      state.height = sample(spot.x, spot.z) + 1.05;
      let minKmh = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 480; i++) {
        const slope = terrainSlope(sample, state.x, state.z, state.headingDeg);
        state = advanceRide(
          state,
          { ...emptyInput(), throttle: 1 },
          DT,
          { groundHeight: sample(state.x, state.z), slope },
          open,
          sample,
        );
        expect(state.speedMps).toBeGreaterThanOrEqual(-0.05);
        if (i > 120) minKmh = Math.min(minKmh, speedKmh(state));
      }
      expect(minKmh, `${spot.x},${spot.z} bei ${best.slope.toFixed(3)}`).toBeGreaterThanOrEqual(8);
    }
  });

  it("gleitet an einer 45-Grad-Wand und an einem streifenden Stamm weiter", () => {
    const wall = createBikeBlocked(source({ insideBuilding: (x) => x >= 2 }));
    let slide = createRideState(10);
    slide.x = 1.72;
    slide.z = 0;
    slide.headingDeg = 45;
    slide.speedMps = 8;
    slide.height = 11.05;
    const startZ = slide.z;
    for (let i = 0; i < 30; i++) slide = step(slide, { throttle: 1 }, wall, () => 10);
    expect(slide.x).toBeLessThan(2);
    expect(Math.abs(slide.z - startZ)).toBeGreaterThan(1.2);
    expect(slide.speedMps).toBeGreaterThan(5);

    const trunk = createBikeBlocked(source({ trees: [{ x: 0.16, z: -2.2, scale: 1, kind: "leaf" }] }));
    let graze = createRideState(10);
    graze.x = 0;
    graze.z = 0;
    graze.headingDeg = 0;
    graze.speedMps = 8;
    graze.height = 11.05;
    const startGrazeZ = graze.z;
    for (let i = 0; i < 24; i++) graze = step(graze, { throttle: 1 }, trunk, () => 10);
    expect(trunk(graze.x, graze.height, graze.z)).toBe(false);
    expect(graze.z).toBeLessThan(startGrazeZ - 1.5);
    expect(graze.speedMps).toBeGreaterThan(5);
  });

  it("lässt die Turboleiste an einer Wand weiter sinken", () => {
    const wall = createBikeBlocked(source({ insideBuilding: (x) => x >= 2 }));
    let state = createRideState(10);
    state.x = 1.7;
    state.z = 0;
    state.headingDeg = 90;
    state.speedMps = 6;
    state.height = 11.05;
    state.turboCharge = 1;
    for (let i = 0; i < 20; i++) state = step(state, { throttle: 1, turbo: true }, wall, () => 10);
    expect(wall(state.x, state.height, state.z)).toBe(false);
    expect(state.x).toBeLessThan(2);
    expect(state.turboCharge).toBeLessThan(0.92);
  });

  it("setzt ein feststeckendes Rad auf den nächsten freien Punkt", () => {
    const blocked = createBikeBlocked(source({ insideBuilding: (x, z) => Math.abs(x) < 1.2 && Math.abs(z) < 1.2 }));
    let state = createRideState(10);
    state.x = 0;
    state.z = 0;
    state.height = 11.05;
    state.speedMps = 0;
    state = step(state, {}, blocked, () => 10);
    expect(blocked(state.x, state.height, state.z)).toBe(false);
    expect(Math.hypot(state.x, state.z)).toBeGreaterThanOrEqual(1.2);
  });
});
