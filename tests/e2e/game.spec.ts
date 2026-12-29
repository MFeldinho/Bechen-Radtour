import { expect, test as base } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

// Ein gemeinsamer SwiftShader-Prozess bleibt nach der schweren Baumszene beschäftigt.
// Jeder Test bekommt deshalb einen eigenen Browser, damit der nächste Start nicht hängt.
const test = base.extend({
  context: async ({ playwright, browserName }, use, testInfo) => {
    const browser = await playwright[browserName].launch();
    const projectUse = testInfo.project.use;
    const context = await browser.newContext({
      viewport: projectUse.viewport,
      userAgent: projectUse.userAgent,
      deviceScaleFactor: projectUse.deviceScaleFactor,
      isMobile: projectUse.isMobile,
      hasTouch: projectUse.hasTouch,
      baseURL: projectUse.baseURL,
    });
    await use(context);
    await context.close();
    await browser.close();
  },
});

function attachErrorGuards(page: import("@playwright/test").Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (/Failed to load resource|net::ERR/i.test(text)) {
      return;
    }
    errors.push(text);
  });
  return errors;
}

async function waitUntilReady(page: import("@playwright/test").Page, dismissStart = true): Promise<void> {
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("game-canvas")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
  await expect(page.getByTestId("status")).toContainText("Gute Fahrt", { timeout: 180_000 });
  if (!dismissStart) return;
  const gate = page.getByTestId("rotate-gate");
  if (await gate.isVisible()) {
    await page.getByTestId("rotate-skip").click({ noWaitAfter: true });
    await expect(gate).toBeHidden({ timeout: 10_000 });
  }
  const start = page.getByTestId("start-go");
  if (await start.isVisible()) {
    await expect(start).toBeEnabled({ timeout: 30_000 });
    // Der Klick startet die Spielschleife. Playwright darf danach nicht auf eine Navigation warten.
    await start.click({ noWaitAfter: true });
    await expect(page.getByTestId("start-screen")).toBeHidden({ timeout: 30_000 });
  }
}

test("startet die App und zeigt das HUD", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByRole("heading", { name: "GTA: Bechen" })).toBeVisible();
  await expect(page.getByTestId("speed")).toContainText("km/h");
  await expect(page.getByTestId("checkpoints")).toContainText("/ 12");
  await expect(page.getByTestId("minimap")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("setzt Checkpoints zurück", async ({ page }) => {
  await page.goto("/");
  await waitUntilReady(page);
  const menu = page.getByTestId("menu-toggle");
  if (await menu.isVisible()) {
    await menu.dispatchEvent("click");
  }
  await expect(page.getByTestId("menu-panel")).toBeVisible();
  await page.getByTestId("checkpoint-reset").dispatchEvent("click");
  await expect(page.getByTestId("checkpoints")).toHaveText("0 / 12", { timeout: 10_000 });
  await expect(page.getByTestId("score")).toHaveText("0 Pkt", { timeout: 10_000 });
  await expect(page.getByTestId("flash")).toContainText("zurückgesetzt", { timeout: 30_000 });
});

test("nimmt Tastatursteuerung an", async ({ page }) => {
  await page.goto("/");
  await waitUntilReady(page);
  await page.keyboard.down("w");
  await page.waitForTimeout(700);
  await page.keyboard.up("w");
  await expect(page.getByTestId("speed")).not.toHaveText("0 km/h");
  await page.keyboard.press("f");
  await page.waitForTimeout(200);
  if ((await page.getByTestId("mode").innerText()) !== "Flug") {
    await page.keyboard.press("f");
  }
  await expect(page.getByTestId("mode")).toHaveText("Flug");
});

test("zeigt Touch-Steuerung auf dem Handy", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur Mobile");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("touch-controls")).toBeVisible();
  await expect(page.getByTestId("joystick")).toBeVisible();
  await expect(page.getByTestId("btn-fly")).toBeVisible();
  await expect(page.getByTestId("btn-hop")).toBeVisible();
  await expect(page.getByTestId("btn-turbo")).toBeVisible();
  await expect(page.getByTestId("menu-toggle")).toBeVisible();
  await expect(page.getByTestId("menu-panel")).toBeHidden();
  await page.getByTestId("menu-toggle").dispatchEvent("click");
  await expect(page.getByTestId("menu-panel")).toBeVisible();
  await expect(page.getByTestId("checkpoint-reset")).toBeVisible();
});

function artifactRoot(): string {
  mkdirSync("test-results/qa-artifacts", { recursive: true });
  return "test-results/qa-artifacts";
}

function ensureArtifacts(): void {
  artifactRoot();
}

function saveShot(path: string, data: Buffer): void {
  writeFileSync(path, data);
}

async function waitForQa(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/?qa=1");
  await waitUntilReady(page);
  await page.waitForFunction(() => Boolean((window as Window & { __bechenQA?: unknown }).__bechenQA), null, {
    timeout: 60_000,
  });
}

async function qaShot(page: import("@playwright/test").Page, mode: string, path: string): Promise<void> {
  await page.evaluate((nextMode) => {
    const qa = (
      window as Window & {
        __bechenQA?: { setMode: (mode: string) => void };
      }
    ).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    qa.setMode(nextMode);
  }, mode);
  await page.waitForFunction(() => document.body.dataset.qaFrame !== "0", null, { timeout: 90_000 });
  const client = await page.context().newCDPSession(page);
  const shot = await client.send("Page.captureScreenshot", { format: "png", fromSurface: true });
  saveShot(path, Buffer.from(shot.data, "base64"));
  await client.detach();
}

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

test("nimmt Handy-Screenshot im Querformat auf", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur Mobile");
  ensureArtifacts();
  const ARTIFACTS = artifactRoot();
  const errors = attachErrorGuards(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await waitForQa(page);
  await expect(page.getByTestId("menu-panel")).toBeHidden();
  await expect(page.getByTestId("btn-hop")).toBeVisible();
  await qaShot(page, "esel", `${ARTIFACTS}/v14-handy-landscape.png`);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("zeigt den Dreh-Hinweis im Hochformat", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-portrait", "nur Hochformat-Projekt");
  ensureArtifacts();
  const ARTIFACTS = artifactRoot();
  const errors = attachErrorGuards(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await waitUntilReady(page, false);
  await expect(page.getByTestId("rotate-gate")).toBeVisible();
  await expect(page.getByText("Handy quer drehen für GTA: Bechen")).toBeVisible();
  await expect(page.locator(".rotate-phone svg")).toBeVisible();
  const client = await page.context().newCDPSession(page);
  const shot = await client.send("Page.captureScreenshot", { format: "png", fromSurface: true });
  saveShot(`${ARTIFACTS}/v14-handy-portrait-hinweis.png`, Buffer.from(shot.data, "base64"));
  await client.detach();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("spielt nach dem Hochkant-Hinweis weiter", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-portrait", "nur Hochformat-Projekt");
  ensureArtifacts();
  const ARTIFACTS = artifactRoot();
  const errors = attachErrorGuards(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await waitUntilReady(page, false);
  await expect(page.getByTestId("rotate-gate")).toBeVisible();
  await page.getByTestId("rotate-skip").click({ noWaitAfter: true });
  await expect(page.getByTestId("rotate-gate")).toBeHidden({ timeout: 5_000 });
  const start = page.getByTestId("start-go");
  if (await start.isVisible()) {
    await expect(start).toBeEnabled({ timeout: 30_000 });
    await start.click({ noWaitAfter: true });
    await expect(page.getByTestId("start-screen")).toBeHidden({ timeout: 15_000 });
  }
  await expect(page.getByTestId("game-canvas")).toBeVisible();
  const client = await page.context().newCDPSession(page);
  const shot = await client.send("Page.captureScreenshot", { format: "png", fromSurface: true });
  saveShot(`${ARTIFACTS}/v14-handy-portrait-spiel.png`, Buffer.from(shot.data, "base64"));
  await client.detach();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("zeigt den GTA-Startscreen auf dem Desktop", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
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
  for (const mode of ["kreisel-fahrt", "kreisel-flug", "esel-oben", "fassade", "gleitschirm", "tonne"] as const) {
    await page.evaluate((nextMode) => {
      const qa = (window as Window & { __bechenQA?: { setMode: (mode: string) => void } }).__bechenQA;
      if (!qa) throw new Error("QA-Hilfe fehlt");
      qa.setMode(nextMode);
    }, mode);
    await page.waitForFunction(() => document.body.dataset.qaFrame !== "0", null, { timeout: 90_000 });
    await expect(page).toHaveScreenshot(`qa-${mode}.png`, {
      maxDiffPixelRatio: 0.01,
      animations: "disabled",
      timeout: 20_000,
    });
    if (mode === "esel-oben" || mode === "fassade" || mode === "kreisel-fahrt") {
      const calls = await page.evaluate(() => {
        const qa = (window as Window & { __bechenQA?: { drawCalls: () => number } }).__bechenQA;
        if (!qa) throw new Error("QA-Hilfe fehlt");
        return qa.drawCalls();
      });
      expect(calls).toBeLessThanOrEqual(140);
    }
  }
});

test("schlägt an, wenn der Kreisel 0,3 m schwebt", async ({ page }, testInfo) => {
  // Der Bildvergleich muss eine große Abweichung sehen. Ein um 0,3 m angehobener
  // Kreiselring verändert die Ansicht kreisel-fahrt deutlich über 1 % der Pixel.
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
      maxDiffPixelRatio: 0.01,
      animations: "disabled",
      timeout: 20_000,
    });
  } catch (error) {
    mismatch = error instanceof Error ? error.message : String(error);
  }
  expect(mismatch, "toHaveScreenshot muss den angehobenen Kreisel melden").toContain("pixels");
  expect(mismatch).toMatch(/ratio 0\.\d+/);
  const ratio = Number(mismatch.match(/ratio ([0-9.]+)/)?.[1] ?? "0");
  expect(ratio).toBeGreaterThan(0.01);
});
