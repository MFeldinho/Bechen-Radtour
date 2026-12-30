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

test("zeigt ohne Parameter keine Messanzeige", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("perf-panel")).toHaveCount(0);
});
