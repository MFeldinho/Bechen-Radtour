import { expect, type Page } from "@playwright/test";
import { test, waitUntilReady } from "./helpers";

const VIEWPORTS = [
  { width: 844, height: 390 },
  { width: 667, height: 375 },
] as const;

async function boxes(page: Page) {
  return page.evaluate(() => {
    const ids = ["minimap", "joystick", "btn-turbo", "btn-hop", "btn-fly", "wanted", "menu-toggle"];
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const id of ids) {
      const node = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
      if (!node) continue;
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = node.getBoundingClientRect();
      out[id] = { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
    }
    const bike = (window as Window & { __bechenWorld?: { scene: { getObjectByName: (name: string) => { position: { x: number; y: number; z: number } } | undefined }; camera: { position: unknown } } }).__bechenWorld;
    return { out, width: window.innerWidth, height: window.innerHeight, bike: Boolean(bike) };
  });
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

test("hält Touch-HUD und Turbo-Hinweise im Querformat frei", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur mobiles Querformat");

  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await expect(page.getByTestId("start-screen")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
  const touchHint = page.locator(".start-hint-touch");
  await expect(touchHint).toBeVisible();
  await expect(touchHint).toContainText("Turbo");
  await expect(touchHint).toContainText("Joystick");

  await waitUntilReady(page);
  await page.getByTestId("menu-toggle").click();
  await expect(page.getByTestId("menu-panel")).toContainText("Turbo");
  await expect(page.getByTestId("menu-panel")).not.toContainText("Wiegetritt");
  await page.getByTestId("menu-toggle").click();

  for (const viewport of VIEWPORTS) {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setDeviceMetricsOverride", {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await session.detach();
    await page.waitForTimeout(200);
    const layout = await boxes(page);
    const pairs = await page.evaluate(() => {
      const checkpoints = document.querySelector("[data-testid=checkpoints]");
      const score = document.querySelector("[data-testid=score]");
      if (checkpoints) checkpoints.textContent = "12 / 12";
      if (score) score.textContent = "128 Pkt";
      const hud = document.querySelector("[data-testid=hud]");
      if (!hud) throw new Error("HUD fehlt");
      const skip = new Set(["hud", "touch-controls", "menu-panel", "turbo-bar", "status", "flash", "poi-select", "checkpoint-reset", "btn-reset", "mute-toggle"]);
      const items: { id: string; x: number; y: number; w: number; h: number }[] = [];
      const consider = (node: Element | null, id: string) => {
        if (!(node instanceof HTMLElement)) return;
        if (node.closest("[data-testid=menu-panel]")) return;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return;
        const rect = node.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        items.push({ id, x: rect.x, y: rect.y, w: rect.width, h: rect.height });
      };
      consider(hud.querySelector("h1"), "title");
      for (const node of hud.querySelectorAll("[data-testid]")) {
        const id = node.getAttribute("data-testid") ?? "";
        if (!id || skip.has(id)) continue;
        consider(node, id);
      }
      const hits: string[] = [];
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i]!;
          const b = items[j]!;
          const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
          if (overlap) hits.push(`${a.id} × ${b.id}`);
        }
      }
      return { ids: items.map((item) => item.id), hits };
    });
    expect(pairs.ids, `sichtbare HUD-Elemente bei ${viewport.width}x${viewport.height}`).toEqual(
      expect.arrayContaining(["wanted", "checkpoints", "score", "menu-toggle", "joystick"]),
    );
    expect(pairs.hits, `HUD-Überlappung bei ${viewport.width}x${viewport.height}: ${pairs.hits.join(", ")}`).toEqual([]);
    for (const id of ["btn-turbo", "btn-hop", "btn-fly", "joystick", "menu-toggle"]) {
      const box = layout.out[id];
      expect(box, `${id} fehlt bei ${viewport.width}x${viewport.height}`).toBeTruthy();
      expect(Math.min(box!.w, box!.h), `${id} unter 44 px`).toBeGreaterThanOrEqual(44);
    }
    const minimap = layout.out.minimap!;
    const stick = layout.out.joystick!;
    expect(minimap.w).toBeLessThanOrEqual(108);
    expect(stick.x).toBeLessThan(viewport.width * 0.28);
    expect(minimap.x).toBeLessThan(viewport.width * 0.28);
    expect(overlaps(minimap, stick), "Minikarte und Joystick überlappen").toBe(false);

    const wanted = layout.out.wanted!;
    const center = { x: viewport.width * 0.35, y: viewport.height * 0.28, w: viewport.width * 0.3, h: viewport.height * 0.36 };
    expect(overlaps(wanted, center), "Sterne verdecken die Bildmitte").toBe(false);

    const rider = await page.evaluate(() => {
      const world = (window as Window & {
        __bechenWorld?: {
          scene: { getObjectByName: (name: string) => { position: { x: number; y: number; z: number } } | undefined };
          camera: { projectionMatrix: unknown };
        };
      }).__bechenWorld;
      const bike = world?.scene.getObjectByName("bike");
      if (!bike || !world) throw new Error("Rad fehlt");
      const point = (bike.position as unknown as { clone?: () => unknown });
      void point;
      const camera = world.camera as unknown as {
        updateMatrixWorld: () => void;
        matrixWorldInverse: { elements: number[] };
      };
      void camera;
      const projected = (window as Window & { __bechenWorld?: { camera: import("three").PerspectiveCamera } }).__bechenWorld!.camera;
      const riderPoint = bike.position as unknown as { x: number; y: number; z: number };
      const vector = projected.position.clone();
      vector.set(riderPoint.x, riderPoint.y + 0.9, riderPoint.z);
      vector.project(projected);
      return {
        x: (vector.x * 0.5 + 0.5) * window.innerWidth,
        y: (-vector.y * 0.5 + 0.5) * window.innerHeight,
      };
    });

    for (const [id, box] of Object.entries(layout.out)) {
      const covers = rider.x >= box.x && rider.x <= box.x + box.w && rider.y >= box.y && rider.y <= box.y + box.h;
      expect(covers, `${id} verdeckt den Fahrer bei ${viewport.width}x${viewport.height}`).toBe(false);
    }
  }
});

test("nennt Turbo im Desktop-Starthinweis", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.goto("/");
  await expect(page.locator(".start-hint-desktop")).toContainText("Turbo");
});
