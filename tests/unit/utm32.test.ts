import { describe, expect, it } from "vitest";
import { POIS } from "../../src/game/pois";
import { lonLatToUtm32, utm32ToLonLat } from "../../src/geo/utm32";

describe("UTM32 für Bechen", () => {
  it("rechnet den Start am Bechener Esel hin und zurück", () => {
    const utm = lonLatToUtm32(7.209935, 51.040517);
    expect(utm.easting).toBeGreaterThan(374000);
    expect(utm.easting).toBeLessThan(375000);
    expect(utm.northing).toBeGreaterThan(5655000);
    expect(utm.northing).toBeLessThan(5657000);
    const geo = utm32ToLonLat(utm.easting, utm.northing);
    expect(geo.lon).toBeCloseTo(7.209935, 5);
    expect(geo.lat).toBeCloseTo(51.040517, 5);
  });

  it("wandelt echte Bechen-UTM-Koordinaten nach WGS84", () => {
    const geo = utm32ToLonLat(374450, 5655850);
    expect(geo.lat).toBeGreaterThan(51.03);
    expect(geo.lat).toBeLessThan(51.05);
    expect(geo.lon).toBeGreaterThan(7.2);
    expect(geo.lon).toBeLessThan(7.22);
  });

  it("legt alle POIs in den lokalen 4-km-Ausschnitt", () => {
    for (const poi of POIS) {
      const utm = lonLatToUtm32(poi.lon, poi.lat);
      expect(Math.abs(utm.easting - 374450)).toBeLessThan(2000);
      expect(Math.abs(utm.northing - 5655850)).toBeLessThan(2000);
    }
  });
});
