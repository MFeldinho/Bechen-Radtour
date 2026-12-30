import { expect } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { ensureArtifacts, artifactRoot, attachErrorGuards, qaShot, test, waitForQa, waitUntilReady } from "./helpers";

test("nimmt Desktop-Screenshots und misst Draw-Calls", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  ensureArtifacts();
  const ARTIFACTS = artifactRoot();
  const errors = attachErrorGuards(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await waitForQa(page);
  await expect(page.getByTestId("menu-toggle")).toBeVisible();
  await expect(page.getByTestId("menu-panel")).toBeHidden();
  await qaShot(page, "esel", `${ARTIFACTS}/v14-desktop-esel.png`);
  const rearGap = await page.evaluate(() => {
    const qa = (window as Window & { __bechenQA?: { handGripGap: () => number } }).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    return qa.handGripGap();
  });
  expect(rearGap).toBeLessThan(0.04);
  await qaShot(page, "raeder", `${ARTIFACTS}/v14-desktop-raeder-nah.png`);
  const sideGap = await page.evaluate(() => {
    const qa = (window as Window & { __bechenQA?: { handGripGap: () => number } }).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    return qa.handGripGap();
  });
  expect(sideGap).toBeLessThan(0.04);
  await qaShot(page, "kirche", `${ARTIFACTS}/v14-desktop-kirche.png`);
  await qaShot(page, "fassade", `${ARTIFACTS}/v14-fassaden-nah.png`);
  await qaShot(page, "flug", `${ARTIFACTS}/v14-desktop-flug.png`);
  await expect(page.getByTestId("mode")).toHaveText("Flug");
  const flyGap = await page.evaluate(() => {
    const qa = (window as Window & { __bechenQA?: { handGripGap: () => number } }).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    return qa.handGripGap();
  });
  expect(flyGap).toBeLessThan(0.04);
  await qaShot(page, "passanten", `${ARTIFACTS}/v14-passanten-nah.png`);
  await qaShot(page, "bank", `${ARTIFACTS}/v14-bank-schild-nah.png`);
  await qaShot(page, "zebra", `${ARTIFACTS}/v14-zebra-nah.png`);
  await qaShot(page, "kreisel", `${ARTIFACTS}/v14-kreisel-oben.png`);
  await qaShot(page, "esel-oben", `${ARTIFACTS}/v14-esel-oben.png`);
  await qaShot(page, "esel-fahrer", `${ARTIFACTS}/v14-esel-fahrersicht.png`);
  await qaShot(page, "tonne", `${ARTIFACTS}/v14-tonne.png`);
  await qaShot(page, "ortstafel", `${ARTIFACTS}/v14-ortstafel.png`);
  await qaShot(page, "kreisel-fahrt", `${ARTIFACTS}/v14-kreisel-schlieren-nachher-fahrt.png`);
  await qaShot(page, "kreisel-flug", `${ARTIFACTS}/v14-kreisel-schlieren-nachher-flug.png`);
  const readCalls = async (mode: string) => {
    await page.evaluate((nextMode) => {
      const qa = (window as Window & { __bechenQA?: { setMode: (mode: string) => void } }).__bechenQA;
      if (!qa) throw new Error("QA-Hilfe fehlt");
      qa.setMode(nextMode);
    }, mode);
    await page.waitForFunction(() => document.body.dataset.qaFrame !== "0", null, { timeout: 90_000 });
    return page.evaluate(() => {
      const qa = (window as Window & { __bechenQA?: { drawCalls: () => number } }).__bechenQA;
      if (!qa) throw new Error("QA-Hilfe fehlt");
      return qa.drawCalls();
    });
  };
  const viewCalls = {
    esel: await readCalls("esel"),
    fassade: await readCalls("fassade"),
    kreisel: await readCalls("kreisel-fahrt"),
    dorfkern: await readCalls("dorfkern"),
  };
  const perf = await page.evaluate(() => {
    const qa = (
      window as Window & {
        __bechenQA?: { measureRide: (frames?: number) => { calls: number; avgMs: number; p95Ms: number; fps: number } };
      }
    ).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    return qa.measureRide(80);
  });
  writeFileSync(`${ARTIFACTS}/v14-perf.json`, JSON.stringify({ ...perf, viewCalls }, null, 2));
  expect(viewCalls.esel).toBeLessThanOrEqual(140);
  expect(viewCalls.fassade).toBeLessThanOrEqual(140);
  expect(viewCalls.kreisel).toBeLessThanOrEqual(140);
  expect(viewCalls.dorfkern).toBeLessThanOrEqual(140);
  expect(perf.calls).toBeLessThanOrEqual(140);
  // Software-WebGL in der CI ist langsamer als eine lokale GPU. 7 ms bleibt das lokale Ziel.
  const p95LimitMs = process.env.CI ? 20 : 7;
  expect(perf.p95Ms).toBeLessThan(p95LimitMs);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("zeigt den GTA-Startscreen auf dem Desktop", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  expect(false, "R1b Nachweis: ein roter Shard muss den Check test rot machen").toBe(true);
  ensureArtifacts();
  const errors = attachErrorGuards(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await waitUntilReady(page, false);
  await expect(page.getByTestId("start-screen")).toBeVisible();
  await expect(page.getByTestId("start-go")).toBeEnabled();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("zeigt den GTA-Startscreen auf dem Handy", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur Mobile");
  ensureArtifacts();
  const errors = attachErrorGuards(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await waitUntilReady(page, false);
  await expect(page.getByTestId("start-screen")).toBeVisible();
  await expect(page.getByTestId("start-go")).toBeVisible();
  const scroll = await page.evaluate(() => {
    window.scrollTo(200, 200);
    return {
      x: window.scrollX,
      y: window.scrollY,
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
    };
  });
  expect(scroll.x).toBe(0);
  expect(scroll.y).toBe(0);
  expect(scroll.width).toBeLessThanOrEqual(scroll.innerWidth);
  expect(scroll.height).toBeLessThanOrEqual(scroll.innerHeight);
  expect(errors, errors.join("\n")).toEqual([]);
});
