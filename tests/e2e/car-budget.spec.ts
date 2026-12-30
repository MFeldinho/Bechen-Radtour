import { expect } from "@playwright/test";
import { test, waitUntilReady } from "./helpers";

test("hält Auto-Dreiecke, Auto-Draw-Calls und die Gesamtgrenze mit Verkehr", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Zählwerte einmal auf Desktop");
  await page.goto("/?perf=1&verkehr=1&t=10");
  await waitUntilReady(page);
  await page.waitForFunction(() => Boolean((window as Window & { __bechenPerf?: unknown }).__bechenPerf), null, {
    timeout: 30_000,
  });
  const report = await page.evaluate(() => {
    const perf = (window as Window & { __bechenPerf?: { calls: number; triangles: number } }).__bechenPerf;
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    if (!perf || !world) throw new Error("Messwerte fehlen");
    const traffic = world.scene.getObjectByName("traffic");
    let carCalls = 0;
    let shadowCalls = 0;
    let maxTris = 0;
    const trisByKind = [0, 0, 0];
    traffic?.traverse((node: any) => {
      if (!node.isInstancedMesh || !node.count) return;
      const name = String(node.name || "");
      if (!name.startsWith("car-")) return;
      carCalls += 1;
      if (node.castShadow) shadowCalls += 1;
      const geo = node.geometry;
      const index = geo.index ? geo.index.count : geo.attributes.position.count;
      const tris = index / 3;
      const kind = Number(name.split("-")[2] ?? "0");
      if (name.startsWith("car-body-") || name.startsWith("car-rest-") || name.startsWith("car-brake-")) {
        trisByKind[kind] = (trisByKind[kind] ?? 0) + tris;
      }
    });
    const wheel = traffic?.getObjectByName("car-wheel");
    const wheelTris = wheel ? (wheel.geometry.index ? wheel.geometry.index.count : wheel.geometry.attributes.position.count) / 3 : 0;
    maxTris = Math.max(...trisByKind.map((tris) => tris + wheelTris * 4));
    return {
      calls: perf.calls,
      carCalls,
      shadowCalls,
      maxTris,
      trafficVisible: Boolean(traffic?.visible),
    };
  });
  expect(report.trafficVisible).toBe(true);
  expect(report.maxTris).toBeLessThanOrEqual(5000);
  expect(report.carCalls).toBeLessThanOrEqual(17);
  expect(report.shadowCalls).toBeLessThanOrEqual(5);
  expect(report.calls).toBeLessThanOrEqual(140);
});
