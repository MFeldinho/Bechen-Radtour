import { expect, test as base } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Ein gemeinsamer SwiftShader-Prozess bleibt nach der schweren Baumszene beschäftigt.
// Jeder Test bekommt deshalb einen eigenen Browser, damit der nächste Start nicht hängt.
export const test = base.extend({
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

export function attachErrorGuards(page: import("@playwright/test").Page): string[] {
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

export async function pauseDrawAndTraffic(page: import("@playwright/test").Page): Promise<void> {
  await page.evaluate(() => {
    const world = (
      window as Window & {
        __bechenWorld?: {
          renderer: { render: () => void };
          traffic: { bumpPlayer: (ride: unknown) => unknown };
        };
      }
    ).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");
    world.renderer.render = () => {};
    world.traffic.bumpPlayer = (ride) => ride;
  });
}

export async function waitUntilReady(page: import("@playwright/test").Page, dismissStart = true): Promise<void> {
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

export function artifactRoot(): string {
  mkdirSync("test-results/qa-artifacts", { recursive: true });
  return "test-results/qa-artifacts";
}

export function ensureArtifacts(): void {
  artifactRoot();
}

export function saveShot(path: string, data: Buffer): void {
  writeFileSync(path, data);
}

export async function waitForTwoFrames(page: import("@playwright/test").Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      }),
  );
}

export async function waitForQa(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/?qa=1");
  await waitUntilReady(page);
  await page.waitForFunction(() => Boolean((window as Window & { __bechenQA?: unknown }).__bechenQA), null, {
    timeout: 60_000,
  });
}

export async function qaShot(page: import("@playwright/test").Page, mode: string, path: string): Promise<void> {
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

/** GitHub Pages liefert die 513-Datei als gzip-Bytes. Vite preview setzt Content-Encoding, danach fällt die App auf 257 zurück. */
export async function serveHighResTerrainLikePages(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**/bechen-dgm1-grid-513.bin.gz", async (route) => {
    await route.fulfill({
      status: 200,
      headers: { "content-type": "application/gzip", "cache-control": "no-store" },
      body: readFileSync("public/assets/bechen/bechen-dgm1-grid-513.bin.gz"),
    });
  });
}

