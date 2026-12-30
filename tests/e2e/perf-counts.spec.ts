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

test("zeichnet im Handy-Profil weniger Dreiecke bei höchstens 140 Draw-Calls", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Zählwerte einmal auf Desktop");
  const previous = await readCounts(page, "?perf=1&t=10&profil=alt");
  const next = await readCounts(page, "?perf=1&t=10&profil=handy");
  expect(previous.calls).toBeLessThanOrEqual(140);
  expect(next.calls).toBeLessThanOrEqual(140);
  expect(next.triangles).toBeLessThanOrEqual(previous.triangles * 0.6);
  expect(next.profile).toBe("handy");
  expect(previous.profile).toBe("alt");
});

test("zeigt ohne Parameter keine Messanzeige", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("perf-panel")).toHaveCount(0);
});
