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
  await expect(page.getByTestId("game-canvas")).toBeVisible({ timeout: 45_000 });
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 45_000 });
  await expect(page.getByTestId("status")).toContainText("Gute Fahrt", { timeout: 45_000 });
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
  await expect(page.getByTestId("flash")).toContainText("zurückgesetzt", { timeout: 10_000 });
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

test("nimmt visuelle Screenshots auf", async ({ page }, testInfo) => {
  mkdirSync("/opt/cursor/artifacts", { recursive: true });
  await page.goto("/");
  await waitUntilReady(page);
  await page.waitForTimeout(800);
  if (testInfo.project.name === "desktop") {
    await page.screenshot({ path: "/opt/cursor/artifacts/desktop-boden-esel-v2.png", timeout: 120_000 });
    await page.keyboard.press("f");
    await page.keyboard.down("w");
    await page.keyboard.down("e");
    await page.waitForTimeout(3500);
    await page.keyboard.up("e");
    await page.keyboard.up("w");
    await expect(page.getByTestId("mode")).toHaveText("Flug");
    await page.screenshot({ path: "/opt/cursor/artifacts/desktop-flug-bechen-v2.png", timeout: 120_000 });
  } else {
    await page.screenshot({ path: "/opt/cursor/artifacts/handy-boden-menue-v2.png", timeout: 120_000 });
  }
});
