import { describe, expect, it } from "vitest";
import { lonLatToLocal, localToLonLat } from "../../src/game/coords";
import { elevationRange, sampleElevationGrid, sampleGroundHeight } from "../../src/game/elevation";
import type { ElevationGrid } from "../../src/game/worldData";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const sampleGrid: ElevationGrid = {
  gridN: 2,
  south: 0,
  north: 1,
  west: 0,
  east: 1,
  elevations: [10, 20, 30, 40],
};

describe("Koordinaten und Höheninterpolation", () => {
  it("legt den Bechener Esel auf den lokalen Ursprung", () => {
    const origin = lonLatToLocal(7.209935, 51.040517);
    expect(origin.x).toBeCloseTo(0, 6);
    expect(origin.z).toBeCloseTo(0, 6);
    const back = localToLonLat(0, 0);
    expect(back.lon).toBeCloseTo(7.209935, 6);
    expect(back.lat).toBeCloseTo(51.040517, 6);
  });

  it("trifft die Gitterpunkte exakt", () => {
    expect(sampleElevationGrid(sampleGrid, 0, 1)).toBeCloseTo(10);
    expect(sampleElevationGrid(sampleGrid, 1, 1)).toBeCloseTo(20);
    expect(sampleElevationGrid(sampleGrid, 0, 0)).toBeCloseTo(30);
    expect(sampleElevationGrid(sampleGrid, 1, 0)).toBeCloseTo(40);
  });

  it("interpoliert die Mitte weich zwischen den Stützstellen", () => {
    const mid = sampleElevationGrid(sampleGrid, 0.5, 0.5);
    expect(mid).toBeGreaterThan(10);
    expect(mid).toBeLessThan(40);
    expect(mid).toBeCloseTo(25, 0);
  });

  it("liest das echte EU-DEM-Raster von Bechen", () => {
    const raw = JSON.parse(readFileSync(resolve("public/data/bechen-world-data.json"), "utf8")) as {
      elevation: ElevationGrid;
    };
    const range = elevationRange(raw.elevation);
    expect(range.min).toBeCloseTo(159.1, 1);
    expect(range.max).toBeCloseTo(289.5, 1);
    const height = sampleGroundHeight(raw.elevation, 0, 0);
    expect(height).toBeGreaterThan(200);
    expect(height).toBeLessThan(270);
  });
});
