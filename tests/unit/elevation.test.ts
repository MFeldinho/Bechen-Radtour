import { describe, expect, it } from "vitest";
import { lonLatToLocal, localToLonLat } from "../../src/game/coords";
import { decodeDgm1, dgm1Range, sampleDgm1, type Dgm1Meta } from "../../src/game/dgm1";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Koordinaten und Höheninterpolation", () => {
  it("legt den Bechener Esel auf den lokalen UTM-Ursprung", () => {
    const origin = lonLatToLocal(7.209935, 51.040517);
    expect(origin.x).toBeCloseTo(0, 1);
    expect(origin.z).toBeCloseTo(0, 1);
    const back = localToLonLat(0, 0);
    expect(back.lon).toBeCloseTo(7.209935, 4);
    expect(back.lat).toBeCloseTo(51.040517, 4);
  });

  it("legt die Kirche St. Antonius auf die LoD2-Lage", () => {
    const church = lonLatToLocal(7.208228, 51.040732);
    expect(church.x).toBeGreaterThan(-125);
    expect(church.x).toBeLessThan(-110);
    expect(church.z).toBeGreaterThan(-32);
    expect(church.z).toBeLessThan(-20);
  });

  it("liest das echte DGM1-Raster von Bechen", () => {
    const meta = JSON.parse(readFileSync(resolve("public/assets/bechen/bechen-dgm1-grid.json"), "utf8")) as Dgm1Meta;
    const bin = readFileSync(resolve("public/assets/bechen/bechen-dgm1-grid.bin"));
    const grid = decodeDgm1(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const range = dgm1Range(grid);
    expect(meta.gridN).toBe(257);
    expect(range.min).toBeGreaterThan(-110);
    expect(range.max).toBeLessThan(60);
    const height = sampleDgm1(grid, 0, 0);
    expect(height).toBeGreaterThan(8);
    expect(height).toBeLessThan(13);
  });
});
