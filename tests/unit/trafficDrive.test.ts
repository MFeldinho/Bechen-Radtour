import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RoadFeature } from "../../src/game/worldData";
import { START_OFFSET_X, START_OFFSET_Z } from "../../src/game/constants";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_OUTER_R } from "../../src/world/landmarks";
import { roadHasParkingBay } from "../../src/world/roads";
import { collectRoadSamples } from "../../src/world/roadside";
import {
  BUS_STOPS,
  TRAFFIC_SEED,
  carCorners,
  createTrafficSim,
  parkingBayContains,
  playerBlocksLane,
} from "../../src/world/trafficSim";
import { ZEBRA_CROSSING, inZebraMarkingClearZone } from "../../src/world/zebra";

const roads = (JSON.parse(readFileSync("public/assets/bechen/bechen-osm-utm.json", "utf8")) as { roads: RoadFeature[] }).roads;

function overlaps(
  a: { x: number; z: number; yaw: number; kind: number },
  b: { x: number; z: number; yaw: number; kind: number },
): boolean {
  const ca = carCorners(a.x, a.z, a.yaw, a.kind);
  const cb = carCorners(b.x, b.z, b.yaw, b.kind);
  const axes = [
    { x: Math.cos(a.yaw), z: -Math.sin(a.yaw) },
    { x: -Math.sin(a.yaw), z: -Math.cos(a.yaw) },
    { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) },
    { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) },
  ];
  for (const axis of axes) {
    let aMin = Infinity;
    let aMax = -Infinity;
    let bMin = Infinity;
    let bMax = -Infinity;
    for (const p of ca) {
      const d = p.x * axis.x + p.z * axis.z;
      aMin = Math.min(aMin, d);
      aMax = Math.max(aMax, d);
    }
    for (const p of cb) {
      const d = p.x * axis.x + p.z * axis.z;
      bMin = Math.min(bMin, d);
      bMax = Math.max(bMax, d);
    }
    if (aMax < bMin + 0.05 || bMax < aMin + 0.05) return false;
  }
  return true;
}

describe("Verkehrssimulation", () => {
  it("hält fünf Minuten auf dem Bechener Netz Fahrbahn, Abstand und Ortskern", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const driving = sim.cars.filter((car) => !car.parked);
    expect(driving.length).toBeGreaterThan(8);
    const dt = 0.25;
    const steps = Math.round(300 / dt);
    let coreSum = 0;
    let samples = 0;
    let longestStand = 0;
    const stand = driving.map(() => 0);
    const seenRing = driving.map(() => false);
    const ringTravel = driving.map(() => 0);
    const entered = driving.map(() => false);
    const exited = driving.map(() => false);
    let through = 0;

    for (let step = 0; step < steps; step++) {
      sim.step(dt, null);
      let core = 0;
      for (let i = 0; i < driving.length; i++) {
        const car = driving[i]!;
        expect(sim.onCarriageway(car.x, car.z, car.kind, car.yaw)).toBe(true);
        if (car.speed < 0.15) {
          stand[i] += dt;
          longestStand = Math.max(longestStand, stand[i]!);
        } else {
          stand[i] = 0;
        }
        const ringDist = Math.hypot(car.x - ROUNDABOUT_ISLAND.x, car.z - ROUNDABOUT_ISLAND.z);
        if (ringDist < 150) core += 1;
        const onRing = ringDist < ROUNDABOUT_OUTER_R + 0.6 && ringDist > 7.2;
        if (onRing) {
          if (!seenRing[i]) {
            seenRing[i] = true;
            entered[i] = true;
            ringTravel[i] = 0;
          } else {
            ringTravel[i] += car.speed * dt;
          }
        } else if (seenRing[i]) {
          seenRing[i] = false;
          if (entered[i] && ringTravel[i]! > 4) {
            exited[i] = true;
            const lap = ringTravel[i]! / (Math.PI * 2 * 10.15);
            expect(lap).toBeLessThanOrEqual(1.05);
            through += 1;
          }
        }
      }
      for (let i = 0; i < sim.cars.length; i++) {
        for (let j = i + 1; j < sim.cars.length; j++) {
          expect(overlaps(sim.cars[i]!, sim.cars[j]!)).toBe(false);
        }
      }
      if (step % 4 === 0) {
        coreSum += core;
        samples += 1;
      }
    }

    expect(longestStand).toBeLessThanOrEqual(20.5);
    expect(through).toBeGreaterThan(0);
    expect(coreSum / samples).toBeGreaterThanOrEqual(3);
    expect(sim.cars.some((car) => car.parked)).toBe(true);
    expect(sim.cars.filter((car) => car.parked).length).toBeLessThanOrEqual(28);
  }, 20_000);

  it("hält vor dem Spieler mit mindestens 2 m und fährt auch nach der Wartezeit nicht durch", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const car = sim.cars.find((item) => !item.parked)!;
    sim.step(0.2, null);
    const player = { x: car.x - Math.sin(car.yaw) * 28, z: car.z - Math.cos(car.yaw) * 28, flying: false };
    let minGap = Infinity;
    for (let i = 0; i < 80; i++) {
      sim.step(0.25, player);
      const gap = Math.hypot(car.x - player.x, car.z - player.z) - car.length * 0.5;
      minGap = Math.min(minGap, gap);
      const ahead = (player.x - car.x) * -Math.sin(car.yaw) + (player.z - car.z) * -Math.cos(car.yaw);
      expect(ahead).toBeGreaterThan(-0.2);
    }
    expect(minGap).toBeGreaterThanOrEqual(2);
    expect(car.speed).toBeLessThan(0.2);
  });

  it("ignoriert den fliegenden Spieler und den Spieler auf dem Gehweg", () => {
    const flying = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const walker = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const flyCar = flying.cars.find((item) => !item.parked)!;
    const walkCar = walker.cars.find((item) => !item.parked)!;
    flying.step(0.2, null);
    walker.step(0.2, null);
    const flyPlayer = { x: flyCar.x - Math.sin(flyCar.yaw) * 7, z: flyCar.z - Math.cos(flyCar.yaw) * 7, flying: true };
    const side = { x: Math.cos(walkCar.yaw), z: -Math.sin(walkCar.yaw) };
    const walkPlayer = {
      x: walkCar.x + side.x * (walkCar.half + 1.3),
      z: walkCar.z + side.z * (walkCar.half + 1.3),
      flying: false,
    };
    expect(playerBlocksLane(walkCar, walkPlayer, roads)).toBe(false);
    let flyMoved = 0;
    let walkMoved = 0;
    for (let i = 0; i < 24; i++) {
      const fx = flyCar.x;
      const fz = flyCar.z;
      const wx = walkCar.x;
      const wz = walkCar.z;
      flying.step(0.25, flyPlayer);
      walker.step(0.25, walkPlayer);
      flyMoved += Math.hypot(flyCar.x - fx, flyCar.z - fz);
      walkMoved += Math.hypot(walkCar.x - wx, walkCar.z - wz);
    }
    expect(flyMoved).toBeGreaterThan(8);
    expect(walkMoved).toBeGreaterThan(8);
  });

  it("gibt an der Kreuzung der Hauptstraße Vorrang und lässt nur ein Auto durch", () => {
    const cross: RoadFeature[] = [
      { type: "primary", name: "Haupt", pts: [[-40, 0], [40, 0]] },
      { type: "residential", name: "Seite", pts: [[0, -40], [0, 40]] },
    ];
    const sim = createTrafficSim(cross, { seed: 7, park: false, cyclists: false });
    const main = sim.cars.find((car) => car.roadType === "primary")!;
    const sideCar = sim.cars.find((car) => car.roadType === "residential")!;
    expect(main).toBeTruthy();
    expect(sideCar).toBeTruthy();
    sim.place(main, -22, 1.6, -Math.PI / 2, 8);
    sim.place(sideCar, 1.3, -22, 0, 8);
    let mainCrossed = false;
    let sideCrossed = false;
    let bothInside = false;
    for (let i = 0; i < 80; i++) {
      sim.step(0.2, null);
      const mainIn = Math.hypot(main.x, main.z) < 6;
      const sideIn = Math.hypot(sideCar.x, sideCar.z) < 6;
      if (mainIn && sideIn) bothInside = true;
      if (main.x > 6) mainCrossed = true;
      if (sideCar.z > 6) sideCrossed = true;
      if (mainCrossed && !sideCrossed) break;
    }
    expect(bothInside).toBe(false);
    expect(mainCrossed).toBe(true);
    expect(sideCrossed).toBe(false);
  });

  it("lässt den Kreisel vor dem einfahrenden Auto", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED, park: false });
    const ring = sim.cars.find((car) => !car.parked)!;
    const approach = sim.cars.find((car) => !car.parked && car !== ring)!;
    const entry = sim.roundaboutEntries()[0]!;
    sim.placeOnRing(ring, entry.angle - 0.35, 6);
    sim.place(approach, entry.x - Math.sin(entry.yaw) * 10, entry.z - Math.cos(entry.yaw) * 10, entry.yaw, 7);
    let ringHeld = true;
    for (let i = 0; i < 20; i++) {
      sim.step(0.2, null);
      const approachIn = Math.hypot(approach.x - ROUNDABOUT_ISLAND.x, approach.z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_OUTER_R;
      const ringDist = Math.hypot(ring.x - ROUNDABOUT_ISLAND.x, ring.z - ROUNDABOUT_ISLAND.z);
      if (approachIn && ringDist > ROUNDABOUT_OUTER_R + 1) ringHeld = false;
    }
    expect(ringHeld).toBe(true);
    expect(Math.hypot(approach.x - ROUNDABOUT_ISLAND.x, approach.z - ROUNDABOUT_ISLAND.z)).toBeGreaterThan(ROUNDABOUT_OUTER_R - 0.4);
  });

  it("parkt nur auf gezeichneten Buchten und lässt Zebrastreifen, Einmündungen und Haltestellen frei", () => {
    const sim = createTrafficSim(roads, { seed: TRAFFIC_SEED });
    const parked = sim.cars.filter((car) => car.parked);
    expect(parked.length).toBeGreaterThan(0);
    expect(parked.length).toBeLessThanOrEqual(28);
    const samples = collectRoadSamples(roads, 420);
    for (const car of parked) {
      expect(car.speed).toBe(0);
      const road = roads.find((item) => {
        if (!roadHasParkingBay(item) || item.pts.length < 2) return false;
        for (let i = 1; i < item.pts.length; i++) {
          const a = item.pts[i - 1]!;
          const b = item.pts[i]!;
          const dx = b[0] - a[0];
          const dz = b[1] - a[1];
          const len2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((car.x - a[0]) * dx + (car.z - a[1]) * dz) / len2));
          if (Math.hypot(car.x - (a[0] + dx * t), car.z - (a[1] + dz * t)) < 16) return true;
        }
        return false;
      });
      expect(road).toBeTruthy();
      for (const corner of carCorners(car.x, car.z, car.yaw, car.kind)) {
        expect(parkingBayContains(roads, corner.x, corner.z)).toBe(true);
        expect(Math.hypot(corner.x - ROUNDABOUT_ISLAND.x, corner.z - ROUNDABOUT_ISLAND.z)).toBeGreaterThan(ROUNDABOUT_OUTER_R + 2.4);
        expect(inZebraMarkingClearZone(corner.x, corner.z)).toBe(false);
        for (const stop of BUS_STOPS) {
          expect(Math.hypot(corner.x - stop.x, corner.z - stop.z)).toBeGreaterThan(6);
        }
      }
      const nearJunction = samples.some((sample) => Math.hypot(sample.x - car.x, sample.z - car.z) < 7 && sim.isJunction(sample.x, sample.z));
      expect(nearJunction).toBe(false);
    }
    expect(Math.hypot(START_OFFSET_X - ZEBRA_CROSSING.x, START_OFFSET_Z - ZEBRA_CROSSING.z)).toBeGreaterThan(1);
  });
});
