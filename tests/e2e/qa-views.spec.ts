import { expect } from "@playwright/test";
import { attachErrorGuards, test, waitForQa } from "./helpers";

test("hält Kreisel, Gleitschirm und Props am Boden", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  const errors = attachErrorGuards(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const qa = (
      window as Window & {
        __bechenQA?: {
          setMode: (mode: string) => void;
          setFlight: (on: boolean) => boolean;
          gliderVisible: () => boolean;
          propFeet: () => {
            trees: { gap: number }[];
            bins: { gap: number }[];
            benches: { gap: number }[];
            signs: { gap: number }[];
            pedestrians: { gap: number }[];
            cars: { gap: number }[];
            islandGap: number;
          };
          roundaboutLift: () => number;
        };
      }
    ).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    qa.setMode("kreisel-fahrt");
    const flying = qa.setFlight(true);
    const landed = qa.setFlight(false);
    return {
      flying,
      landed,
      gliderVisible: qa.gliderVisible(),
      feet: qa.propFeet(),
      ringLift: qa.roundaboutLift(),
    };
  });
  expect(report.flying).toBe(true);
  expect(report.landed).toBe(false);
  expect(report.gliderVisible).toBe(false);
  expect(report.ringLift).toBeLessThan(0.05);
  expect(report.feet.islandGap).toBeLessThan(0.05);
  for (const group of [
    report.feet.trees,
    report.feet.bins,
    report.feet.benches,
    report.feet.signs,
    report.feet.pedestrians,
    report.feet.cars,
  ]) {
    expect(group.length).toBeGreaterThan(0);
    for (const item of group) expect(item.gap).toBeLessThan(0.05);
  }
  expect(errors, errors.join("\n")).toEqual([]);
});

test("vergleicht die festen QA-Ansichten", async ({ page }, testInfo) => {
  // Jeder v14-Fehler hat eine eigene Ansicht: Kreisel-Fahrt gegen Schweben und Schlieren,
  // Kreisel-Flug gegen Schlieren, Gleitschirm nach dem Flug, Tonne für Props am Boden.
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.setViewportSize({ width: 1280, height: 720 });
  await waitForQa(page);
  await page.addStyleTag({
    content: "[data-testid=hud], [data-testid=minimap], [data-testid=touch-controls], [data-testid=menu-toggle] { visibility: hidden !important; }",
  });
  await page.evaluate(() => {
    const qa = (window as Window & { __bechenQA?: { hideDrivingCars: () => void } }).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    qa.hideDrivingCars();
  });
  for (const mode of ["kreisel-fahrt", "kreisel-flug", "esel-oben", "fassade", "gleitschirm", "tonne", "zebrastreifen-start", "kreisel-zufahrt"] as const) {
    await page.evaluate((nextMode) => {
      const qa = (window as Window & { __bechenQA?: { setMode: (mode: string) => void } }).__bechenQA;
      if (!qa) throw new Error("QA-Hilfe fehlt");
      qa.setMode(nextMode);
    }, mode);
    await page.waitForFunction(() => document.body.dataset.qaFrame !== "0", null, { timeout: 90_000 });
    await expect.soft(page).toHaveScreenshot(`qa-${mode}.png`, {
      maxDiffPixelRatio:
        mode === "fassade" || mode === "tonne" || mode === "zebrastreifen-start" || mode === "kreisel-zufahrt" ? 0.01 : 0.002,
      animations: "disabled",
      timeout: 20_000,
    });
    if (mode === "esel-oben" || mode === "fassade" || mode === "kreisel-fahrt") {
      const calls = await page.evaluate(() => {
        const qa = (window as Window & { __bechenQA?: { drawCalls: () => number } }).__bechenQA;
        if (!qa) throw new Error("QA-Hilfe fehlt");
        return qa.drawCalls();
      });
      expect.soft(calls).toBeLessThanOrEqual(140);
    }
  }
});

test("schlägt an, wenn der Kreisel 0,3 m schwebt", async ({ page }, testInfo) => {
  // Der Bildvergleich muss eine große Abweichung sehen. Ein um 0,3 m angehobener
  // Kreiselring verändert die Ansicht kreisel-fahrt deutlich über 0,2 % der Pixel.
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.setViewportSize({ width: 1280, height: 720 });
  await waitForQa(page);
  await page.addStyleTag({
    content: "[data-testid=hud], [data-testid=minimap], [data-testid=touch-controls], [data-testid=menu-toggle] { visibility: hidden !important; }",
  });
  await page.evaluate(() => {
    const world = (window as Window & {
      __bechenWorld?: { scene: { getObjectByName: (name: string) => { position: { y: number } } | null } };
    }).__bechenWorld;
    const ring = world?.scene.getObjectByName("roundabout-ring");
    if (!ring) throw new Error("Kreiselring fehlt");
    ring.position.y += 0.3;
    const qa = (window as Window & { __bechenQA?: { setMode: (mode: string) => void } }).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    qa.setMode("kreisel-fahrt");
  });
  await page.waitForFunction(() => document.body.dataset.qaFrame !== "0", null, { timeout: 90_000 });
  let mismatch = "";
  try {
    await expect(page).toHaveScreenshot("qa-kreisel-fahrt.png", {
      maxDiffPixelRatio: 0.002,
      animations: "disabled",
      timeout: 20_000,
    });
  } catch (error) {
    mismatch = error instanceof Error ? error.message : String(error);
  }
  expect(mismatch, "toHaveScreenshot muss den angehobenen Kreisel melden").toContain("pixels");
  expect(mismatch).toMatch(/ratio 0\.\d+/);
  const ratio = Number(mismatch.match(/ratio ([0-9.]+)/)?.[1] ?? "0");
  expect(ratio).toBeGreaterThan(0.002);
});
