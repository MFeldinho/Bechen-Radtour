import { expect, test } from "@playwright/test";

function attachErrorGuards(page: import("@playwright/test").Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (/Failed to load resource|net::ERR|CORS|gis\.nrw\.de|wms\.nrw\.de|js\.arcgis\.com|IntegratedMeshLayer|LayerViewManager/i.test(text)) {
      return;
    }
    errors.push(text);
  });
  return errors;
}

test("startet die App und zeigt das HUD", async ({ page }) => {
  const errors = attachErrorGuards(page);
  await page.goto("/");
  await expect(page.getByTestId("hud")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bechen Radtour" })).toBeVisible();
  await expect(page.getByTestId("speed")).toContainText("km/h");
  await expect(page.getByTestId("checkpoints")).toContainText("/ 12");
  await expect(page.getByTestId("scene")).toBeVisible();
  await expect(page.locator("#viewDiv canvas")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 30_000 });
  await expect(page.locator("body")).toHaveAttribute("data-checkpoints-ready", "1");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("setzt Checkpoints zurück", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 30_000 });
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
  await expect(page.locator("#viewDiv canvas")).toBeVisible({ timeout: 30_000 });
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
