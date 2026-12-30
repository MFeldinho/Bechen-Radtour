import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  crownSitsOnTrunk,
  gardenTreeSize,
  treeCrownGeometry,
  treeFitScale,
  treeModelGeometry,
  treeModelSize,
  treeTrunkGeometry,
  trunkStandsOnGround,
} from "../../src/world/vegetation";
import { loadTreeFixtures } from "./treeFixtures";
import { readPng } from "./png";

beforeAll(async () => {
  await loadTreeFixtures();
});

function triangleCount(kind: "leaf" | "pine" | "bush", lod: "nah" | "fern"): number {
  const geometry = treeModelGeometry(kind, lod);
  const count = geometry.index ? geometry.index.count / 3 : geometry.getAttribute("position").count / 3;
  geometry.dispose();
  return count;
}

const MAIN_GARDEN = { height: 2.1379, width: 1.3551 };
const MAIN_HEIGHT = { leaf: 5.837110996246338, pine: 6.783999919891357, bush: 1.2002830505371094 };
const LEAF_COLLISION_RADIUS = 0.22;

describe("Vegetation", () => {
  it("setzt jede Krone auf einen Stamm und jeden Stamm auf den Boden, nah und fern", () => {
    for (const lod of ["nah", "fern"] as const) {
      for (const kind of ["leaf", "pine", "bush"] as const) {
        const trunk = treeTrunkGeometry(kind, lod);
        const crown = treeCrownGeometry(kind, lod);
        expect(trunkStandsOnGround(trunk), `${kind} ${lod} Stamm`).toBe(true);
        expect(crownSitsOnTrunk(crown, trunk), `${kind} ${lod} Krone`).toBe(true);
        crown.computeBoundingBox();
        trunk.computeBoundingBox();
        expect(crown.boundingBox!.min.y, `${kind} ${lod} Lücke`).toBeLessThanOrEqual(trunk.boundingBox!.max.y + 0.02);
        trunk.dispose();
        crown.dispose();
      }
    }
  });

  it("hält Gartenbäume in der Höhe nahe am Stand auf main", () => {
    const size = gardenTreeSize(1);
    expect(Math.abs(size.height - MAIN_GARDEN.height) / MAIN_GARDEN.height).toBeLessThanOrEqual(0.15);
  });

  it("gibt der fernen Stufe deutlich weniger Dreiecke", () => {
    for (const kind of ["leaf", "pine", "bush"] as const) {
      const nah = triangleCount(kind, "nah");
      const fern = triangleCount(kind, "fern");
      expect(fern, `${kind} fern`).toBeLessThanOrEqual(450);
      expect(fern, `${kind} weniger`).toBeLessThan(nah * 0.35);
    }
  });

  it("hält Höhe und Breite zwischen naher und ferner Stufe innerhalb von 5 Prozent", () => {
    for (const kind of ["leaf", "pine", "bush"] as const) {
      const nah = treeModelSize(kind, "nah");
      const fern = treeModelSize(kind, "fern");
      expect(Math.abs(nah.height - fern.height) / nah.height, `${kind} Höhe`).toBeLessThanOrEqual(0.05);
      expect(Math.abs(nah.width - fern.width) / nah.width, `${kind} Breite`).toBeLessThanOrEqual(0.05);
    }
  });

  it("richtet die Waldbaumhöhe gleichmäßig an main aus", () => {
    for (const kind of ["leaf", "pine", "bush"] as const) {
      const height = treeModelSize(kind, "nah").height * treeFitScale(kind);
      expect(Math.abs(height - MAIN_HEIGHT[kind]) / MAIN_HEIGHT[kind], kind).toBeLessThanOrEqual(0.02);
    }
  });

  it("hält den sichtbaren Laubstamm nahe an der unveränderten Kollision", () => {
    const trunk = treeTrunkGeometry("leaf", "nah");
    const position = trunk.getAttribute("position");
    let radius = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < 0.3 || position.getY(i) > 1.2) continue;
      radius = Math.max(radius, Math.hypot(position.getX(i), position.getZ(i)));
    }
    trunk.dispose();
    const visible = radius * treeFitScale("leaf");
    expect(visible).toBeLessThanOrEqual(LEAF_COLLISION_RADIUS * 1.15);
    expect(visible).toBeGreaterThan(LEAF_COLLISION_RADIUS * 0.7);
  });

  it("färbt das Laub im Atlas grün, auch bei den Büschen", () => {
    const png = readPng(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/assets/trees/atlas.png")));
    const regions = [
      { name: "leaf nah", x: 256, y: 0, w: 256, h: 256 },
      { name: "pine nah", x: 512, y: 0, w: 256, h: 256 },
      { name: "bush nah", x: 768, y: 0, w: 256, h: 256 },
      { name: "leaf fern", x: 256, y: 256, w: 256, h: 512 },
      { name: "pine fern", x: 512, y: 256, w: 256, h: 512 },
      { name: "bush fern", x: 768, y: 256, w: 256, h: 256 },
    ];
    for (const region of regions) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = region.y; y < region.y + region.h; y++) {
        for (let x = region.x; x < region.x + region.w; x++) {
          const i = (y * png.width + x) * 4;
          if (png.data[i + 3]! < 24) continue;
          r += png.data[i]!;
          g += png.data[i + 1]!;
          b += png.data[i + 2]!;
          n += 1;
        }
      }
      expect(n, region.name).toBeGreaterThan(200);
      expect(g / n, `${region.name} grün`).toBeGreaterThan(r / n);
      expect(g / n, `${region.name} blau`).toBeGreaterThan(b / n);
    }
  });

  it("lässt um jedes Fernbild mindestens 16 Pixel freien Rand", () => {
    const png = readPng(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/assets/trees/atlas.png")));
    const boards = [
      { name: "leaf", x: 256, y: 256, w: 256, h: 512 },
      { name: "pine", x: 512, y: 256, w: 256, h: 512 },
      { name: "bush", x: 768, y: 256, w: 256, h: 256 },
    ];
    for (const board of boards) {
      let minX = board.x + board.w;
      let minY = board.y + board.h;
      let maxX = board.x;
      let maxY = board.y;
      for (let y = board.y; y < board.y + board.h; y++) {
        for (let x = board.x; x < board.x + board.w; x++) {
          if (png.data[(y * png.width + x) * 4 + 3]! < 24) continue;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
      expect(minX - board.x, `${board.name} links`).toBeGreaterThanOrEqual(16);
      expect(minY - board.y, `${board.name} oben`).toBeGreaterThanOrEqual(16);
      expect(board.x + board.w - 1 - maxX, `${board.name} rechts`).toBeGreaterThanOrEqual(16);
      expect(board.y + board.h - 1 - maxY, `${board.name} unten`).toBeGreaterThanOrEqual(16);
    }
  });

  it("baut die ferne Stufe ohne zusätzlichen Zylinderstamm", () => {
    for (const kind of ["leaf", "pine", "bush"] as const) {
      expect(triangleCount(kind, "fern"), kind).toBeLessThanOrEqual(12);
    }
  });
});
