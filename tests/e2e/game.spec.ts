import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";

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

async function waitUntilReady(page: import("@playwright/test").Page): Promise<void> {
  await expect(page.getByTestId("hud")).toBeVisible();
  await expect(page.getByTestId("game-canvas")).toBeVisible({ timeout: 180_000 });
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
  await expect(page.getByTestId("status")).toContainText("Gute Fahrt", { timeout: 180_000 });
}

test("startet die App und zeigt das HUD", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByRole("heading", { name: "Bechen Radtour" })).toBeVisible();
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
    await menu.click({ force: true });
  }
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
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("touch-controls")).toBeVisible();
  await expect(page.getByTestId("joystick")).toBeVisible();
  await expect(page.getByTestId("btn-fly")).toBeVisible();
  await expect(page.getByTestId("btn-turbo")).toBeVisible();
  await expect(page.getByTestId("menu-toggle")).toBeVisible();
  await expect(page.getByTestId("menu-panel")).toBeHidden();
  await page.getByTestId("menu-toggle").click({ force: true });
  await expect(page.getByTestId("menu-panel")).toBeVisible();
  await expect(page.getByTestId("checkpoint-reset")).toBeVisible();
});

async function capture(page: import("@playwright/test").Page, path: string): Promise<void> {
  await page.screenshot({ path, timeout: 300_000, animations: "disabled" });
}

test("nimmt Desktop-Screenshot am Esel auf", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.goto("/");
  await waitUntilReady(page);
  await page.waitForTimeout(1200);
  await capture(page, "/opt/cursor/artifacts/v3-desktop-esel-strasse.png");
});

test("nimmt Desktop-Screenshot an der Kirche auf", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.goto("/");
  await waitUntilReady(page);
  await page.getByTestId("poi-select").selectOption("antonius");
  await page.waitForTimeout(1800);
  await capture(page, "/opt/cursor/artifacts/v3-desktop-kirche-dorf.png");
});

test("nimmt Desktop-Screenshot im Flugmodus auf", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.goto("/");
  await waitUntilReady(page);
  await page.keyboard.press("f");
  await page.keyboard.down("e");
  await page.waitForTimeout(7000);
  await page.keyboard.up("e");
  await expect(page.getByTestId("mode")).toHaveText("Flug", { timeout: 20_000 });
  await expect(page.getByTestId("altitude")).not.toHaveText("Höhe 251 m");
  await capture(page, "/opt/cursor/artifacts/v3-desktop-flug-bechen.png");
});

test("nimmt Handy-Screenshot auf der Kölner Straße auf", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur Mobile");
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("menu-panel")).toBeHidden();
  await page.waitForTimeout(1200);
  await capture(page, "/opt/cursor/artifacts/v3-handy-boden.png");
});
