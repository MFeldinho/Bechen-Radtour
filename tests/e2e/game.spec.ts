import { expect, test } from "@playwright/test";

test("startet die App und zeigt das HUD", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByTestId("hud")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bechen Radtour" })).toBeVisible();
  await expect(page.getByTestId("speed")).toContainText("km/h");
  await expect(page.getByTestId("checkpoints")).toContainText("/ 12");
  await expect(page.getByTestId("cesium")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("schaltet POIs um und setzt Checkpoints zurück", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("status")).not.toHaveText("Lade 3D-Mesh von Geobasis NRW …");
  const menu = page.getByTestId("menu-toggle");
  if (await menu.isVisible()) {
    await menu.click();
  }
  const toggle = page.getByTestId("poi-toggle");
  await expect(toggle).toHaveText("Orte ausblenden");
  await toggle.click();
  await expect(toggle).toHaveText("Orte einblenden");
  await page.getByTestId("checkpoint-reset").click();
  await expect(page.getByTestId("flash")).toContainText("zurückgesetzt");
  await expect(page.getByTestId("checkpoints")).toHaveText("0 / 12");
});

test("nimmt Tastatursteuerung an", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("status")).not.toHaveText("Lade 3D-Mesh von Geobasis NRW …");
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
  await expect(page.getByTestId("menu-toggle")).toBeVisible();
  await expect(page.getByTestId("menu-panel")).toBeHidden();
  await page.getByTestId("menu-toggle").click();
  await expect(page.getByTestId("menu-panel")).toBeVisible();
  const box = await page.getByTestId("menu-panel").boundingBox();
  expect(box).toBeTruthy();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
});
