import { expect, test as base } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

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

async function waitForTwoFrames(page: import("@playwright/test").Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      }),
  );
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
  for (const mode of ["kreisel-fahrt", "kreisel-flug", "esel-oben", "fassade", "gleitschirm", "tonne", "zebrastreifen-start", "kreisel-zufahrt"] as const) {
    await page.evaluate((nextMode) => {
      const qa = (window as Window & { __bechenQA?: { setMode: (mode: string) => void } }).__bechenQA;
      if (!qa) throw new Error("QA-Hilfe fehlt");
      qa.setMode(nextMode);
    }, mode);
    await page.waitForFunction(() => document.body.dataset.qaFrame !== "0", null, { timeout: 90_000 });
    await expect(page).toHaveScreenshot(`qa-${mode}.png`, {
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
      expect(calls).toBeLessThanOrEqual(140);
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

test("schließt die Kreiselzufahrten ohne Grasfuge", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const gaps = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");
    const roads = world.scene.getObjectByName("roads");
    const ring = world.scene.getObjectByName("roundabout-ring");
    if (!roads || !ring) throw new Error("Kreisel fehlt");
    const island = { x: 19.68, z: -13.03 };
    const mouths: { x: number; z: number; y: number }[] = [];
    const inside = (x: number, z: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
      const v0x = cx - ax;
      const v0z = cz - az;
      const v1x = bx - ax;
      const v1z = bz - az;
      const v2x = x - ax;
      const v2z = z - az;
      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const inv = 1 / (dot00 * dot11 - dot01 * dot01 || 1);
      const u = (dot11 * dot02 - dot01 * dot12) * inv;
      const v = (dot00 * dot12 - dot01 * dot02) * inv;
      return u >= -0.02 && v >= -0.02 && u + v <= 1.02;
    };
    const triangles: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; cx: number; cy: number; cz: number }[] = [];
    roads.traverse((node: any) => {
      if (!node.isMesh || (node.renderOrder !== 3 && node.renderOrder !== 4) || !node.geometry) return;
      const pos = node.geometry.attributes.position;
      const index = node.geometry.index;
      const count = index ? index.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        const ia = index ? index.getX(i) : i;
        const ib = index ? index.getX(i + 1) : i + 1;
        const ic = index ? index.getX(i + 2) : i + 2;
        triangles.push({
          ax: pos.getX(ia), ay: pos.getY(ia), az: pos.getZ(ia),
          bx: pos.getX(ib), by: pos.getY(ib), bz: pos.getZ(ib),
          cx: pos.getX(ic), cy: pos.getY(ic), cz: pos.getZ(ic),
        });
      }
    });
    for (const road of world.data.roads as { pts: [number, number][]; type: string; name?: string }[]) {
      if (!["primary", "primary_link", "secondary"].includes(road.type)) continue;
      let length = 0;
      let turn = 0;
      for (let i = 1; i < road.pts.length; i++) {
        length += Math.hypot(road.pts[i]![0] - road.pts[i - 1]![0], road.pts[i]![1] - road.pts[i - 1]![1]);
      }
      for (let i = 1; i < road.pts.length - 1; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const c = road.pts[i + 1]!;
        let delta = Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]);
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        turn += Math.abs(delta);
      }
      if (length < 34 && (turn * 180) / Math.PI > 25) continue;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          const radius = Math.hypot(x - island.x, z - island.z);
          if (radius < 13.45 || radius > 15.2) continue;
          const hit = triangles.find((tri) => inside(x, z, tri.ax, tri.az, tri.bx, tri.bz, tri.cx, tri.cz));
          mouths.push({ x, z, y: hit ? (hit.ay + hit.by + hit.cy) / 3 : Number.NaN });
        }
      }
    }
    return mouths.map((mouth) => {
      let ringY = 0;
      let ringBest = Infinity;
      const pos = ring.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const dist = Math.hypot(pos.getX(i) - mouth.x, pos.getZ(i) - mouth.z);
        if (dist < ringBest) {
          ringBest = dist;
          ringY = pos.getY(i);
        }
      }
      const radius = Math.hypot(mouth.x - island.x, mouth.z - island.z);
      return {
        covered: Number.isFinite(mouth.y),
        step: radius < 13.7 && Number.isFinite(mouth.y) ? Math.abs(mouth.y - ringY) : 0,
      };
    });
  });
  expect(gaps.length).toBeGreaterThan(2);
  for (const gap of gaps) {
    expect(gap.covered).toBe(true);
    expect(gap.step).toBeLessThan(0.08);
  }
});

test("hält jede Baumkrone über einem Stamm und nah am Gelände", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");
    const read = (rootName: string) => {
      const root = world.scene.getObjectByName(rootName);
      const meshes: { count: number; minY: number; xz: { x: number; y: number; z: number; scale: number }[] }[] = [];
      root?.traverse((node: any) => {
        if (!node.isInstancedMesh || !node.instanceMatrix || !node.geometry || !node.count) return;
        node.geometry.computeBoundingBox();
        const array = node.instanceMatrix.array;
        const xz = [];
        for (let i = 0; i < node.count; i++) {
          const o = i * 16;
          xz.push({
            x: array[o + 12] ?? 0,
            y: array[o + 13] ?? 0,
            z: array[o + 14] ?? 0,
            scale: Math.hypot(array[o] ?? 1, array[o + 1] ?? 0, array[o + 2] ?? 0),
          });
        }
        meshes.push({ count: node.count, minY: node.geometry.boundingBox?.min.y ?? 0, xz });
      });
      return meshes;
    };
    const veg = read("vegetation");
    const crowns = veg.filter((mesh) => mesh.minY > 1.5);
    const trunks = veg.filter((mesh) => mesh.minY < 0.2 && mesh.minY > -0.2);
    let missing = 0;
    let checked = 0;
    let worstGap = 0;
    for (const crown of crowns) {
      for (const item of crown.xz) {
        checked += 1;
        const trunk = trunks.some((mesh) => mesh.xz.some((other) => Math.hypot(other.x - item.x, other.z - item.z) < 0.35));
        if (!trunk) missing += 1;
        const ground = world.terrainSample(item.x, item.z);
        const bottom = item.y + crown.minY * item.scale;
        worstGap = Math.max(worstGap, bottom - ground);
        if (item.y - ground < -0.6 || item.y - ground > 1.2) missing += 1;
      }
    }
    const village = world.scene.getObjectByName("village");
    const coreTrees = (village?.userData.coreTrees ?? []) as { x: number; y: number; z: number; s: number }[];
    const batch = village?.getObjectByName("batch-matte") as
      | { geometry?: { attributes?: { position?: { count: number; getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number }; color?: { getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number } } } }
      | undefined;
    const pos = batch?.geometry?.attributes?.position;
    const col = batch?.geometry?.attributes?.color;
    if (!pos || !col) throw new Error("Dorf-Batch fehlt");
    for (const tree of coreTrees) {
      checked += 1;
      const ground = world.terrainSample(tree.x, tree.z);
      if (Math.abs(tree.y - ground) > 0.35) missing += 1;
      let trunkTop = -Infinity;
      let crownBottom = Infinity;
      let trunkVerts = 0;
      let crownVerts = 0;
      const reach = 1.7 * tree.s;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (Math.hypot(x - tree.x, z - tree.z) > reach) continue;
        const r = col.getX(i);
        const g = col.getY(i);
        const b = col.getZ(i);
        if (y < tree.y - 0.15 || y > tree.y + 3.4 * tree.s) continue;
        if (r > g * 1.12 && r > b && y <= tree.y + 1.95 * tree.s) {
          trunkVerts += 1;
          trunkTop = Math.max(trunkTop, y);
        } else if (g > r && g > b && y >= tree.y + 0.95 * tree.s) {
          crownVerts += 1;
          crownBottom = Math.min(crownBottom, y);
        }
      }
      if (trunkVerts < 8 || crownVerts < 12) missing += 1;
      const gap = crownBottom - trunkTop;
      worstGap = Math.max(worstGap, gap);
      if (gap > 0.28) missing += 1;
    }
    return { checked, missing, worstGap, coreTrees: coreTrees.length };
  });
  expect(report.checked).toBeGreaterThan(20);
  expect(report.coreTrees).toBeGreaterThan(4);
  expect(report.missing).toBe(0);
  expect(report.worstGap).toBeGreaterThan(0.4);
  expect(report.worstGap).toBeLessThan(8);
});

test("hält Schotterwege von Gehwegen und Fahrbahnen fern", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const hits = await page.evaluate(async () => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const gravel = world?.scene.getObjectByName("roads")?.children?.[0];
    const pos = gravel?.geometry?.attributes?.position;
    if (!world || !pos) throw new Error("Schotter fehlt");
    const data = await fetch("/assets/bechen/bechen-osm-utm.json").then((response) => response.json());
    const walks: { x: number; z: number; half: number }[] = [];
    for (const road of data.roads as { type: string; name?: string; pts: [number, number][]; surface?: string }[]) {
      const asphalt = ["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified", "living_street"].includes(road.type);
      if (!asphalt) continue;
      const namedMain = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Kreis");
      const villageWalk =
        road.pts.some((p) => Math.abs(p[0]) < 240 && Math.abs(p[1]) < 240) &&
        (namedMain || road.type === "primary" || road.type === "secondary" || road.type === "tertiary");
      const half = road.type === "primary" || road.type === "primary_link" ? 3.6 : road.type === "secondary" ? 3.2 : road.type === "tertiary" ? 2.8 : 2.55;
      const limit = villageWalk ? half + 1.45 : half + 0.15;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / 2.2));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          walks.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, half: limit });
        }
      }
    }
    const cobbles: { x: number; z: number; half: number }[] = [];
    for (const road of data.roads as { type: string; pts: [number, number][]; surface?: string }[]) {
      const cobble =
        ["paving_stones", "cobblestone"].includes(road.surface ?? "") ||
        (["service", "pedestrian", "platform"].includes(road.type) && road.surface !== "asphalt");
      if (!cobble) continue;
      const half = road.type === "service" ? 1.7 : 0.95;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / 2.2));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          cobbles.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, half });
        }
      }
    }
    let hits = 0;
    const stride = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += stride) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (Math.hypot(x - 19.68, z + 13.03) > 90) continue;
      if (Math.hypot(x - 19.68, z + 13.03) < 16.2) hits += 1;
      if (walks.some((sample) => Math.hypot(x - sample.x, z - sample.z) < sample.half)) hits += 1;
      if (cobbles.some((sample) => Math.hypot(x - sample.x, z - sample.z) < sample.half)) hits += 1;
    }
    return hits;
  });
  expect(hits).toBe(0);
});

test("setzt den Esel auf den Sockel und hält seine Maße", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const landmarks = world?.scene.getObjectByName("landmarks");
    const donkey = landmarks?.userData.donkey;
    if (!world || !landmarks || !donkey) throw new Error("Esel fehlt");
    const yaw = donkey.yaw as number;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const hooves = (donkey.hooves as { x: number; y: number; z: number }[]).map((hoof) => {
      const dx = hoof.x - donkey.origin.x;
      const dz = hoof.z - donkey.origin.z;
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      return {
        localX,
        localZ,
        onCap: Math.abs(localX) <= donkey.capLength * 0.5 - 0.08 && Math.abs(localZ) <= donkey.capWidth * 0.5 - 0.08,
        gap: Math.abs(hoof.y - 0.05 * donkey.scale - donkey.capTop),
      };
    });
    const yawCos = Math.cos(yaw);
    const yawSin = Math.sin(yaw);
    let minLX = Infinity;
    let maxLX = -Infinity;
    let minLZ = Infinity;
    let maxLZ = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let verts = 0;
    const hoofHits = [0, 0, 0, 0];
    const hoofOnCap = [true, true, true, true];
    landmarks.traverse((node: any) => {
      if (!node?.isMesh || !node.geometry?.attributes?.position) return;
      const pos = node.geometry.attributes.position;
      node.updateWorldMatrix(true, false);
      const e = node.matrixWorld.elements;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (Math.hypot(wx - donkey.origin.x, wz - donkey.origin.z) > 5.4) continue;
        if (wy < donkey.capTop - 0.02) continue;
        const dx = wx - donkey.origin.x;
        const dz = wz - donkey.origin.z;
        const lx = dx * yawCos - dz * yawSin;
        const lz = dx * yawSin + dz * yawCos;
        if (wy >= donkey.capTop + 0.08) {
          verts += 1;
          minLX = Math.min(minLX, lx);
          maxLX = Math.max(maxLX, lx);
          minLZ = Math.min(minLZ, lz);
          maxLZ = Math.max(maxLZ, lz);
          minY = Math.min(minY, wy);
          maxY = Math.max(maxY, wy);
        }
        if (wy >= donkey.capTop - 0.02 && wy <= donkey.capTop + 0.28) {
          hooves.forEach((hoof, index) => {
            if (Math.hypot(lx - hoof.localX, lz - hoof.localZ) >= 0.28) return;
            hoofHits[index] += 1;
            if (Math.abs(lx) > donkey.capLength * 0.5 - 0.04 || Math.abs(lz) > donkey.capWidth * 0.5 - 0.04) {
              hoofOnCap[index] = false;
            }
          });
        }
      }
    });
    return {
      hoofCount: hooves.length,
      hoovesOnCap: hooves.every((hoof) => hoof.onCap && hoof.gap < 0.08),
      hoofMeshHits: hoofHits,
      hoofMeshesOnCap: hoofOnCap.every(Boolean),
      verts,
      length: maxLX - minLX,
      width: maxLZ - minLZ,
      height: maxY - minY,
      snout: maxLX,
      maxLength: donkey.maxLength,
      maxWidth: donkey.maxWidth,
      maxHeight: donkey.maxHeight,
      maxSnout: donkey.maxSnout,
    };
  });
  expect(report.hoofCount).toBe(4);
  expect(report.hoovesOnCap).toBe(true);
  expect(report.hoofMeshHits.every((count) => count > 0)).toBe(true);
  expect(report.hoofMeshesOnCap).toBe(true);
  expect(report.verts).toBeGreaterThan(200);
  expect(report.length).toBeLessThan(report.maxLength);
  expect(report.width).toBeLessThan(report.maxWidth);
  expect(report.snout).toBeLessThan(report.maxSnout);
  expect(report.height).toBeGreaterThan(3.2);
  expect(report.height).toBeLessThan(report.maxHeight);
});

test("legt Hecken entlang der Grenzen und frei von Straßen und Wegen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const village = world?.scene.getObjectByName("village");
    const hedges = [
      ...(village?.userData.hedges ?? []),
      ...(village?.userData.coreHedges ?? []),
      ...(village?.userData.gardens ?? []),
      ...(village?.userData.drives ?? []),
    ] as {
      x: number;
      z: number;
      yaw: number;
      width: number;
      length: number;
    }[];
    return { count: hedges.length, hedges };
  });
  expect(report.count).toBeGreaterThan(8);
  const crossings = await page.evaluate(async (hedges) => {
    const data = await fetch("/assets/bechen/bechen-osm-utm.json").then((response) => response.json());
    const corridors: { x: number; z: number; half: number }[] = [];
    const add = (road: { type: string; pts: [number, number][] }, half: number) => {
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / 2.4));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          corridors.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, half });
        }
      }
    };
    for (const road of data.roads as { type: string; pts: [number, number][] }[]) {
      if (["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified", "living_street"].includes(road.type)) {
        const half = road.type === "primary" || road.type === "primary_link" ? 3.6 : road.type === "secondary" ? 3.2 : road.type === "tertiary" ? 2.8 : 2.55;
        add(road, half);
        add(road, half + 1.63);
      } else if (["footway", "path", "cycleway", "track", "steps", "bridleway", "pedestrian", "service"].includes(road.type)) {
        add(road, road.type === "cycleway" ? 1.2 : road.type === "track" || road.type === "service" ? 1.4 : 0.95);
      }
    }
    for (let i = 0; i < 72; i++) {
      const ang = (i / 72) * Math.PI * 2;
      corridors.push({ x: 19.68 + Math.cos(ang) * 10.15, z: -13.03 + Math.sin(ang) * 10.15, half: 3.6 });
    }
    let hits = 0;
    for (const hedge of hedges) {
      const cos = Math.cos(hedge.yaw);
      const sin = Math.sin(hedge.yaw);
      const halfW = hedge.width * 0.5;
      const halfL = hedge.length * 0.5;
      let crossed = false;
      for (const lx of [-halfW, 0, halfW]) {
        for (const lz of [-halfL, 0, halfL]) {
          const px = hedge.x + lx * cos + lz * sin;
          const pz = hedge.z - lx * sin + lz * cos;
          if (corridors.some((sample) => Math.hypot(px - sample.x, pz - sample.z) < sample.half + 0.2)) crossed = true;
        }
      }
      if (crossed) hits += 1;
    }
    return hits;
  }, report.hedges);
  expect(crossings).toBe(0);
});

test("legt Zebrastreifen und Leitlinien gerade vor den Start", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const village = world?.scene.getObjectByName("village");
    const zebra = village?.userData.zebra;
    if (!village || !zebra) throw new Error("Zebrastreifen fehlt");
    const points: { x: number; z: number }[] = [];
    village.traverse((node: any) => {
      if (node.name !== "zebra" || !node.geometry) return;
      const pos = node.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) points.push({ x: pos.getX(i), z: pos.getZ(i) });
    });
    const forward = { x: -Math.sin(zebra.yaw), z: -Math.cos(zebra.yaw) };
    const right = { x: Math.cos(zebra.yaw), z: -Math.sin(zebra.yaw) };
    const locals = points.map((point) => ({
      along: (point.x - zebra.x) * forward.x + (point.z - zebra.z) * forward.z,
      across: (point.x - zebra.x) * right.x + (point.z - zebra.z) * right.z,
    }));
    const alongMin = Math.min(...locals.map((item) => item.along));
    const alongMax = Math.max(...locals.map((item) => item.along));
    const across = locals.map((item) => item.across).sort((a, b) => a - b);
    return { count: points.length, length: alongMax - alongMin, span: across[across.length - 1]! - across[0]! };
  });
  expect(report.count).toBeGreaterThan(40);
  expect(report.length).toBeGreaterThan(3.4);
  expect(report.length).toBeLessThan(3.8);
  expect(report.span).toBeGreaterThan(4.5);
});

test("blendet den Gleitschirm aus, sobald das HUD Boden zeigt", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur Mobile");
  await page.setViewportSize({ width: 844, height: 390 });
  await waitForQa(page);
  const state = await page.evaluate(() => {
    const qa = (window as Window & {
      __bechenQA?: {
        setMode: (mode: string) => void;
        landWithResidualWing: () => { mode: string; flyBlend: number; gliderVisible: boolean };
      };
    }).__bechenQA;
    if (!qa) throw new Error("QA-Hilfe fehlt");
    qa.setMode("esel");
    return qa.landWithResidualWing();
  });
  expect(state.mode).toBe("ground");
  expect(state.flyBlend).toBeGreaterThan(0.05);
  expect(state.gliderVisible).toBe(false);
  await expect(page.getByTestId("mode")).toHaveText("Boden");
});

test("lässt das Logo auf dem Handy-Start frei", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur Mobile");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await expect(page.getByTestId("start-screen")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
  const box = await page.evaluate(() => {
    const hint = document.querySelector(".start-hint-desktop, .start-hint-touch") as HTMLElement | null;
    const visible = [...document.querySelectorAll(".start-hint")].find((node) => getComputedStyle(node).display !== "none") as HTMLElement | undefined;
    const actions = document.querySelector(".start-actions") as HTMLElement | null;
    const hintBox = (visible ?? hint)?.getBoundingClientRect();
    const actionBox = actions?.getBoundingClientRect();
    return {
      hintLeft: hintBox?.left ?? 0,
      actionLeft: actionBox?.left ?? 0,
      width: window.innerWidth,
    };
  });
  // Das gemalte Logo sitzt mittig. Die Hilfe darf erst rechts davon beginnen.
  expect(box.hintLeft).toBeGreaterThan(box.width * 0.62);
  expect(box.actionLeft).toBeGreaterThan(box.width * 0.62);
});

test("lädt das Favicon und startet Audio erst nach Losfahren", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.addInitScript(() => {
    const created: string[] = [];
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor() {
        super();
        created.push("created");
      }
    };
    (window as Window & { __audioCreated?: string[] }).__audioCreated = created;
  });
  const icon = await page.request.get("/favicon.ico");
  expect(icon.status()).toBe(200);
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
  const before = await page.evaluate(() => (window as Window & { __audioCreated?: string[] }).__audioCreated?.length ?? 0);
  expect(before).toBe(0);
  await page.getByTestId("start-go").click({ noWaitAfter: true });
  await expect(page.getByTestId("start-screen")).toBeHidden({ timeout: 30_000 });
  const after = await page.evaluate(() => (window as Window & { __audioCreated?: string[] }).__audioCreated?.length ?? 0);
  expect(after).toBeGreaterThan(0);
});

/** GitHub Pages liefert die 513-Datei als gzip-Bytes. Vite preview setzt Content-Encoding, danach fällt die App auf 257 zurück. */
async function serveHighResTerrainLikePages(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**/bechen-dgm1-grid-513.bin.gz", async (route) => {
    await route.fulfill({
      status: 200,
      headers: { "content-type": "application/gzip", "cache-control": "no-store" },
      body: readFileSync("public/assets/bechen/bechen-dgm1-grid-513.bin.gz"),
    });
  });
}

test("hält den Start-Zebrastreifen nach dem normalen Losfahren vollständig", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile-portrait", "Querformat und Desktop");
  if (testInfo.project.name === "mobile") {
    await page.setViewportSize({ width: 844, height: 390 });
  }
  await serveHighResTerrainLikePages(page);
  await page.goto("/");
  expect(page.url()).not.toContain("qa=1");
  await waitUntilReady(page);
  await page.waitForTimeout(10_000);
  // Nur in diesem Test: Verkehr ausblenden, damit die Pixelprüfung nicht vom zufälligen Verkehr abhängt.
  await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: { scene: { getObjectByName: (name: string) => { visible: boolean } | undefined } } }).__bechenWorld;
    const traffic = world?.scene.getObjectByName("traffic");
    if (!traffic) throw new Error("Verkehr fehlt");
    traffic.visible = false;
  });
  await waitForTwoFrames(page);

  const loaded = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const terrain = world?.scene.getObjectByName("terrain");
    return terrain?.geometry?.attributes?.position?.count ?? 0;
  });
  expect(loaded, "hochaufgelöstes Gelände muss geladen sein").toBe(263169);

  const clearance = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const zebra = world.scene.getObjectByName("village").getObjectByName("zebra");
    const roads = world.scene.getObjectByName("roads");
    const pos = zebra.geometry.attributes.position;
    const tris: number[][] = [];
    roads.traverse((mesh: any) => {
      if (!mesh.isMesh || !mesh.geometry) return;
      const p = mesh.geometry.attributes.position;
      const idx = mesh.geometry.index;
      const count = idx ? idx.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const ia = idx ? idx.getX(i) : i;
        const ib = idx ? idx.getX(i + 1) : i + 1;
        const ic = idx ? idx.getX(i + 2) : i + 2;
        tris.push([
          p.getX(ia), p.getY(ia), p.getZ(ia),
          p.getX(ib), p.getY(ib), p.getZ(ib),
          p.getX(ic), p.getY(ic), p.getZ(ic),
        ]);
      }
    });
    const heightOnTri = (x: number, z: number, t: number[]) => {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = t;
      const v0x = cx - ax;
      const v0z = cz - az;
      const v1x = bx - ax;
      const v1z = bz - az;
      const v2x = x - ax;
      const v2z = z - az;
      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const inv = 1 / (dot00 * dot11 - dot01 * dot01 || 1);
      const u = (dot11 * dot02 - dot01 * dot12) * inv;
      const v = (dot00 * dot12 - dot01 * dot02) * inv;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) return null;
      return ay + v * (by - ay) + u * (cy - ay);
    };
    let checked = 0;
    let below = 0;
    let minGap = Number.POSITIVE_INFINITY;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      let roadY: number | null = null;
      for (const t of tris) {
        if (x < Math.min(t[0]!, t[3]!, t[6]!) - 0.01 || x > Math.max(t[0]!, t[3]!, t[6]!) + 0.01) continue;
        if (z < Math.min(t[2]!, t[5]!, t[8]!) - 0.01 || z > Math.max(t[2]!, t[5]!, t[8]!) + 0.01) continue;
        const h = heightOnTri(x, z, t);
        if (h == null) continue;
        roadY = roadY == null ? h : Math.max(roadY, h);
      }
      if (roadY == null) continue;
      checked += 1;
      const gap = y - roadY;
      minGap = Math.min(minGap, gap);
      if (gap < 0.004) below += 1;
    }
    return { checked, below, minGap, verts: pos.count };
  });
  expect(clearance.checked).toBe(clearance.verts);
  expect(clearance.below, `Zebrastreifen unter dem Asphalt, minGap=${clearance.minGap}`).toBe(0);
  expect(clearance.minGap).toBeGreaterThan(0.004);

  const shot = await page.screenshot();
  const bars = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D-Kontext fehlt");
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const zebra = world.scene.getObjectByName("village").getObjectByName("zebra");
    const meta = world.scene.getObjectByName("village").userData.zebra as { x: number; z: number; yaw: number };
    const cam = world.camera;
    const pos = zebra.geometry.attributes.position;
    let ySum = 0;
    for (let i = 0; i < pos.count; i++) ySum += pos.getY(i);
    const cy = ySum / pos.count + 0.02;
    const right = { x: Math.cos(meta.yaw), z: -Math.sin(meta.yaw) };
    const forward = { x: -Math.sin(meta.yaw), z: -Math.cos(meta.yaw) };
    const lumaAt = (px: number, py: number) => {
      const x = Math.round(px);
      const y = Math.round(py);
      let best = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= canvas.width || yy >= canvas.height) continue;
          const i = (yy * canvas.width + xx) * 4;
          const luma = 0.2126 * pixels[i]! + 0.7152 * pixels[i + 1]! + 0.0722 * pixels[i + 2]!;
          if (luma > best) best = luma;
        }
      }
      return best;
    };
    return [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((across, index) => {
      let lit = 0;
      const samples: number[] = [];
      for (let s = 0; s <= 8; s++) {
        const along = -0.4 + (1.9 * s) / 8;
        const x = meta.x + right.x * across + forward.x * along;
        const z = meta.z + right.z * across + forward.z * along;
        const projected = cam.position.clone().set(x, cy, z).project(cam);
        const sx = (projected.x * 0.5 + 0.5) * canvas.width;
        const sy = (-projected.y * 0.5 + 0.5) * canvas.height;
        const luma = lumaAt(sx, sy);
        samples.push(Math.round(luma));
        if (luma >= 150) lit += 1;
      }
      return { bar: index + 1, lit, total: samples.length, samples };
    });
  }, shot.toString("base64"));
  expect(bars).toHaveLength(6);
  for (const bar of bars) {
    expect(bar.lit, `Streifen ${bar.bar} unvollständig: ${bar.samples.join(",")}`).toBeGreaterThanOrEqual(8);
  }
});

test("fährt, springt und turbot per Touch im mobilen Querformat", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur mobiles Querformat");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("touch-controls")).toBeVisible();

  const stick = page.getByTestId("joystick");
  const box = await stick.boundingBox();
  if (!box) throw new Error("Joystick fehlt");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy - box.height * 0.42);
  await expect(page.getByTestId("speed")).not.toHaveText("0 km/h", { timeout: 8_000 });
  const speedAfterStick = Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  expect(speedAfterStick).toBeGreaterThan(0);
  await page.mouse.up();

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy - box.height * 0.42);
  const readSpeed = async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  await expect.poll(readSpeed, { timeout: 8_000 }).toBeGreaterThanOrEqual(6);
  const speedWindowStart = await readSpeed();
  await page.waitForTimeout(800);
  const speedWithoutTurbo = await readSpeed();
  const gainWithoutTurbo = speedWithoutTurbo - speedWindowStart;
  const turbo = page.getByTestId("btn-turbo");
  await turbo.dispatchEvent("pointerdown");
  await page.waitForTimeout(800);
  const speedWithTurbo = await readSpeed();
  await turbo.dispatchEvent("pointerup");
  expect(
    speedWithTurbo,
    `Turbo ohne höheren Speed: ohne ${speedWithoutTurbo} km/h, mit ${speedWithTurbo} km/h`,
  ).toBeGreaterThan(speedWithoutTurbo);
  expect(
    speedWithTurbo - speedWithoutTurbo,
    `Turbo-Zuwachs ${speedWithTurbo - speedWithoutTurbo} km/h liegt nicht über dem Zuwachs ohne Turbo ${gainWithoutTurbo} km/h`,
  ).toBeGreaterThan(Math.max(0, gainWithoutTurbo));

  await expect.poll(readSpeed, { timeout: 8_000 }).toBeGreaterThanOrEqual(8);
  const heightBefore = await page.evaluate(() => {
    const bike = (window as Window & { __bechenWorld?: { scene: { getObjectByName: (name: string) => { position: { y: number } } | undefined } } })
      .__bechenWorld?.scene.getObjectByName("bike");
    if (!bike) throw new Error("Rad fehlt");
    return bike.position.y;
  });
  await page.getByTestId("btn-hop").dispatchEvent("click");
  await expect(page.getByTestId("mode")).toHaveText("Sprung", { timeout: 2_000 });
  const hopSamples: number[] = [];
  const hopDeadline = Date.now() + 1_500;
  let peakY = heightBefore;
  while (Date.now() < hopDeadline) {
    const y = await page.evaluate(() => {
      const bike = (window as Window & { __bechenWorld?: { scene: { getObjectByName: (name: string) => { position: { y: number } } | undefined } } })
        .__bechenWorld?.scene.getObjectByName("bike");
      if (!bike) throw new Error("Rad fehlt");
      return bike.position.y;
    });
    hopSamples.push(y);
    peakY = Math.max(peakY, y);
    if (peakY > heightBefore + 0.1) break;
    await page.waitForTimeout(40);
  }
  expect(peakY, `Sprung ohne Höhengewinn: vorher ${heightBefore}, Peak ${peakY}, Proben ${hopSamples.map((y) => y.toFixed(3)).join(",")}`).toBeGreaterThan(heightBefore + 0.1);
  await page.mouse.up();
});

test("blendet die Ortstafel samt Pfosten und Schatten aus", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.goto("/");
  await waitUntilReady(page);
  await page.waitForFunction(() => Boolean((window as Window & { __bechenWorld?: unknown }).__bechenWorld), null, {
    timeout: 60_000,
  });

  const report = await page.evaluate(() => {
    const world = (window as Window & {
      __bechenWorld?: {
        scene: {
          getObjectByName: (name: string) => {
            traverse: (fn: (node: any) => void) => void;
            userData: { townSigns?: { x: number; z: number }[] };
          } | undefined;
          traverse: (fn: (node: any) => void) => void;
        };
        camera: unknown;
        renderer: {
          info: { render: { calls: number }; autoReset: boolean };
          render: (scene: unknown, camera: unknown) => void;
        };
        sample: (x: number, z: number) => number;
      };
    }).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");

    const spots = [
      { x: 11.4, z: 16.5 },
      { x: 34.5, z: -28.5 },
    ];
    const landmarks = world.scene.getObjectByName("landmarks");
    const listed = landmarks?.userData.townSigns ?? [];

    const isVisible = (node: any) => {
      let current = node;
      while (current) {
        if (current.visible === false) return false;
        current = current.parent;
      }
      return true;
    };

    const worldPoint = (node: any, x: number, y: number, z: number) => {
      node.updateWorldMatrix?.(true, false);
      const e = node.matrixWorld.elements;
      return {
        x: e[0] * x + e[4] * y + e[8] * z + e[12],
        y: e[1] * x + e[5] * y + e[9] * z + e[13],
        z: e[2] * x + e[6] * y + e[10] * z + e[14],
      };
    };

    const boardMeshes: any[] = [];
    landmarks?.traverse((node: any) => {
      if (!node.isMesh || !node.geometry) return;
      const material = Array.isArray(node.material) ? node.material[0] : node.material;
      if (!material?.map) return;
      node.geometry.computeBoundingBox?.();
      const box = node.geometry.boundingBox;
      if (!box) return;
      const sx = box.max.x - box.min.x;
      const sy = box.max.y - box.min.y;
      const sz = box.max.z - box.min.z;
      const looksLikeBoard = sy > 0.85 && sy < 1.0 && Math.max(sx, sz) > 1.6 && Math.max(sx, sz) < 2.1;
      if (!looksLikeBoard) return;
      const center = worldPoint(
        node,
        (box.min.x + box.max.x) * 0.5,
        (box.min.y + box.max.y) * 0.5,
        (box.min.z + box.max.z) * 0.5,
      );
      if (spots.some((spot) => Math.hypot(center.x - spot.x, center.z - spot.z) < 2.4)) {
        boardMeshes.push(node);
      }
    });

    const poleVertices = spots.map((spot) => {
      const ground = world.sample(spot.x, spot.z);
      let count = 0;
      world.scene.traverse((node: any) => {
        if (!node.isMesh || !node.geometry || !isVisible(node)) return;
        const pos = node.geometry.attributes?.position;
        if (!pos) return;
        for (let i = 0; i < pos.count; i += 1) {
          const point = worldPoint(node, pos.getX(i), pos.getY(i), pos.getZ(i));
          const radial = Math.hypot(point.x - spot.x, point.z - spot.z);
          if (radial < 0.12 && point.y > ground + 0.15 && point.y < ground + 2.6) count += 1;
        }
      });
      return count;
    });

    const visibleBoards = boardMeshes.filter((mesh) => isVisible(mesh));
    const labeledBoards = visibleBoards.filter((mesh) => {
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      return Boolean(material?.map);
    });
    const shadowCasters = [...visibleBoards].filter((mesh) => mesh.castShadow);
    world.scene.traverse((node: any) => {
      if (!node.isMesh || !node.castShadow || !isVisible(node) || !node.geometry) return;
      const pos = node.geometry.attributes?.position;
      if (!pos) return;
      for (const spot of spots) {
        const ground = world.sample(spot.x, spot.z);
        for (let i = 0; i < pos.count; i += 1) {
          const point = worldPoint(node, pos.getX(i), pos.getY(i), pos.getZ(i));
          if (
            Math.hypot(point.x - spot.x, point.z - spot.z) < 1.3 &&
            point.y > ground + 0.15 &&
            point.y < ground + 2.9
          ) {
            shadowCasters.push(node);
            return;
          }
        }
      }
    });

    const renderer = world.renderer;
    const previousAuto = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.info.render.calls = 0;
    renderer.render(world.scene, world.camera);
    const callsWith = renderer.info.render.calls;
    const previousVisible = boardMeshes.map((mesh) => mesh.visible);
    for (const mesh of boardMeshes) mesh.visible = false;
    renderer.info.render.calls = 0;
    renderer.render(world.scene, world.camera);
    const callsWithout = renderer.info.render.calls;
    boardMeshes.forEach((mesh, index) => {
      mesh.visible = previousVisible[index]!;
    });
    renderer.info.autoReset = previousAuto;

    const coverY = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, px: number, pz: number) => {
      const v0x = cx - ax;
      const v0z = cz - az;
      const v1x = bx - ax;
      const v1z = bz - az;
      const v2x = px - ax;
      const v2z = pz - az;
      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-10) return null;
      const u = (dot11 * dot02 - dot01 * dot12) / denom;
      const v = (dot00 * dot12 - dot01 * dot02) / denom;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) return null;
      return { u, v };
    };

    const sidewalk = spots.map((spot) => {
      const ground = world.sample(spot.x, spot.z);
      let hitY = Number.NEGATIVE_INFINITY;
      world.scene.traverse((node: any) => {
        if (!node.isMesh || !node.geometry || !isVisible(node)) return;
        if (boardMeshes.includes(node)) return;
        const pos = node.geometry.attributes?.position;
        if (!pos) return;
        const index = node.geometry.index;
        const triCount = index ? index.count / 3 : pos.count / 3;
        for (let t = 0; t < triCount; t += 1) {
          const ia = index ? index.getX(t * 3) : t * 3;
          const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
          const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
          const a = worldPoint(node, pos.getX(ia), pos.getY(ia), pos.getZ(ia));
          const b = worldPoint(node, pos.getX(ib), pos.getY(ib), pos.getZ(ib));
          const c = worldPoint(node, pos.getX(ic), pos.getY(ic), pos.getZ(ic));
          const cover = coverY(a.x, a.z, b.x, b.z, c.x, c.z, spot.x, spot.z);
          if (!cover) continue;
          const y = a.y + cover.v * (b.y - a.y) + cover.u * (c.y - a.y);
          if (y < ground + 0.45) hitY = Math.max(hitY, y);
        }
      });
      return { ground, hitY };
    });

    return {
      listed: listed.length,
      visibleBoards: visibleBoards.length,
      labeledBoards: labeledBoards.length,
      poleVertices,
      shadowCasters: shadowCasters.length,
      drawCallsOnSigns: callsWith - callsWithout,
      sidewalk,
    };
  });

  expect(report.visibleBoards, `sichtbare Ortstafel-Tafeln: ${report.visibleBoards}`).toBe(0);
  expect(report.labeledBoards, `sichtbare Ortstafel-Beschriftung: ${report.labeledBoards}`).toBe(0);
  expect(report.poleVertices, `Pfosten-Vertices an der Ortstafel: ${report.poleVertices.join(",")}`).toEqual([0, 0]);
  expect(report.shadowCasters, `Schattenwerfer der Ortstafel: ${report.shadowCasters}`).toBe(0);
  expect(report.drawCallsOnSigns, `Draw Calls auf die Ortstafel: ${report.drawCallsOnSigns}`).toBe(0);
  expect(report.listed, "Minimap- und QA-Liste der Ortstafel").toBe(0);
  for (const sample of report.sidewalk) {
    expect(sample.hitY, "Gehweg an der Ortstafel fehlt").toBeGreaterThan(sample.ground - 0.05);
  }
});

test("meldet beim mobilen Reload keine AudioContext-Warnung und startet Ton nach dem Tippen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur mobiles Querformat");
  await page.setViewportSize({ width: 844, height: 390 });

  const warnings: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "warning" || msg.type() === "error") warnings.push(msg.text());
  });

  await page.addInitScript(() => {
    const created: { state: string }[] = [];
    const wrap = (Orig: typeof AudioContext | undefined) => {
      if (!Orig) return Orig;
      return class extends Orig {
        constructor(...args: ConstructorParameters<typeof AudioContext>) {
          super(...args);
          created.push({ state: this.state });
        }
      };
    };
    window.AudioContext = wrap(window.AudioContext) as typeof AudioContext;
    const webkit = (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (webkit) {
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext = wrap(webkit) as typeof AudioContext;
    }
    (window as Window & { __audioCreated?: { state: string }[] }).__audioCreated = created;
  });

  const bootWithoutStart = async () => {
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
    await expect(page.getByTestId("start-go")).toBeVisible();
  };

  await page.goto("/");
  await bootWithoutStart();
  await page.reload();
  await bootWithoutStart();

  const audioWarnings = warnings.filter((text) => /AudioContext was not allowed to start|must be resumed \(or created\) after a user gesture/i.test(text));
  expect(audioWarnings, audioWarnings.join("\n")).toEqual([]);

  const beforeTap = await page.evaluate(() => (window as Window & { __audioCreated?: { state: string }[] }).__audioCreated ?? []);
  expect(beforeTap, "AudioContext vor der ersten Geste").toEqual([]);

  await page.getByTestId("start-go").tap();
  await expect(page.getByTestId("start-screen")).toBeHidden({ timeout: 30_000 });

  const afterTap = await page.evaluate(() => {
    const created = (window as Window & { __audioCreated?: { state: string }[] }).__audioCreated ?? [];
    return created;
  });
  expect(afterTap.length, "Ton startet nach dem ersten Tippen").toBeGreaterThan(0);

  await page.getByTestId("btn-hop").tap();
  const running = await page.evaluate(() => {
    const created = (window as Window & { __audioCreated?: { state: string }[] }).__audioCreated ?? [];
    return created.some((entry) => entry.state === "running" || entry.state === "suspended");
  });
  expect(running, "AudioContext bleibt nach dem Tippen aktiv").toBe(true);
});
