import { describe, expect, it } from "vitest";
import { lonLatToUtm32, utm32ToLonLat } from "../../src/geo/utm32";

describe("UTM32 für Bechen", () => {
  it("rechnet Bechen Mitte hin und zurück", () => {
    const utm = lonLatToUtm32(7.2099, 51.0402);
    expect(utm.easting).toBeGreaterThan(370000);
    expect(utm.easting).toBeLessThan(390000);
    expect(utm.northing).toBeGreaterThan(5650000);
    const geo = utm32ToLonLat(utm.easting, utm.northing);
    expect(geo.lon).toBeCloseTo(7.2099, 5);
    expect(geo.lat).toBeCloseTo(51.0402, 5);
  });

  it("wandelt echte Bechen-UTM-Koordinaten nach WGS84", () => {
    const geo = utm32ToLonLat(374400, 5655800);
    expect(geo.lat).toBeGreaterThan(51.03);
    expect(geo.lat).toBeLessThan(51.05);
    expect(geo.lon).toBeGreaterThan(7.20);
    expect(geo.lon).toBeLessThan(7.22);
    expect(geo.lat).toBeCloseTo(51.04, 2);
    expect(geo.lon).toBeCloseTo(7.21, 2);
  });

  it("trifft den I3S-Root grob in NRW", () => {
    const geo = utm32ToLonLat(406005.86, 5699008.85);
    expect(geo.lat).toBeGreaterThan(50);
    expect(geo.lat).toBeLessThan(53);
    expect(geo.lon).toBeGreaterThan(6);
    expect(geo.lon).toBeLessThan(9);
  });
});
