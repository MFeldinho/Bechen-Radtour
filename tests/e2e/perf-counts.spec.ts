import { expect } from "@playwright/test";
import { test, waitUntilReady } from "./helpers";

async function readCounts(page: import("@playwright/test").Page, search: string) {
  await page.goto(`/${search}`);
  await waitUntilReady(page);
  await page.waitForFunction(() => Boolean((window as Window & { __bechenPerf?: { triangles: number; calls: number } }).__bechenPerf), null, {
    timeout: 30_000,
  });
  return page.evaluate(() => {
    const perf = (window as Window & { __bechenPerf?: { triangles: number; calls: number; profile: string } }).__bechenPerf;
    if (!perf) throw new Error("Zählwerte fehlen");
    return perf;
  });
}

const DESKTOP_TRIANGLE_LIMIT = 4_285_732;

test("hält Dreiecke und Draw-Calls an beiden Messstellen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Zählwerte einmal auf Desktop");
  for (const second of [10, 25]) {
    const desktop = await readCounts(page, `?perf=1&t=${second}`);
    const handy = await readCounts(page, `?perf=1&t=${second}&profil=handy`);
    expect(desktop.calls).toBeLessThanOrEqual(140);
    expect(handy.calls).toBeLessThanOrEqual(140);
    expect(desktop.triangles).toBeLessThanOrEqual(DESKTOP_TRIANGLE_LIMIT);
    expect(handy.triangles).toBeLessThanOrEqual(2_200_000);
    expect(desktop.profile).toBe("desktop");
    expect(handy.profile).toBe("handy");
  }
});

test("hält detaillierte Handy-Bäume im Nahbereich", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "einmal auf Desktop mit Handy-Profil");
  await page.goto("/?perf=1&t=25&profil=handy");
  await waitUntilReady(page);
  await page.waitForFunction(() => Boolean((window as Window & { __bechenPerf?: unknown }).__bechenPerf), null, {
    timeout: 30_000,
  });
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");
    const veg = world.scene.getObjectByName("vegetation");
    const nearLimit = Number(veg?.userData.lodFarM ?? 0);
    const camera = world.camera.position;
    let detailed = 0;
    let tooFar = 0;
    let farthest = 0;
    veg?.traverse((node: any) => {
      if (!node.isInstancedMesh || node.name !== "tree" || node.userData.lod !== "nah" || !node.count) return;
      const array = node.instanceMatrix.array;
      for (let i = 0; i < node.count; i++) {
        const o = i * 16;
        const distance = Math.hypot((array[o + 12] ?? 0) - camera.x, (array[o + 14] ?? 0) - camera.z);
        detailed += 1;
        farthest = Math.max(farthest, distance);
        if (distance > nearLimit + 1) tooFar += 1;
      }
    });
    return { detailed, tooFar, farthest, nearLimit };
  });
  expect(report.nearLimit).toBeGreaterThanOrEqual(80);
  expect(report.nearLimit).toBeLessThanOrEqual(100);
  expect(report.detailed).toBeGreaterThan(0);
  expect(report.tooFar).toBe(0);
});

test("zeigt ohne Parameter keine Messanzeige", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("perf-panel")).toHaveCount(0);
});
