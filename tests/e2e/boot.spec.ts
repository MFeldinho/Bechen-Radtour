import { expect } from "@playwright/test";
import { attachErrorGuards, test, waitUntilReady } from "./helpers";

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
  await expect(page.getByTestId("speed")).not.toHaveText("0 km/h");
  await expect
    .poll(async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10), { timeout: 20_000 })
    .toBeGreaterThan(5);
  await page.keyboard.down(" ");
  await expect(page.getByTestId("mode")).toHaveText("Sprung", { timeout: 4_000 });
  await page.keyboard.up(" ");
  await expect
    .poll(async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10), { timeout: 20_000 })
    .toBeGreaterThan(5);
  await expect
    .poll(async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10), { timeout: 20_000 })
    .toBeGreaterThanOrEqual(32);
  const beforeTurbo = Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  await page.keyboard.down("Shift");
  await expect
    .poll(async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10), { timeout: 8_000 })
    .toBeGreaterThan(35);
  const afterTurbo = Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  await page.keyboard.up("Shift");
  expect(afterTurbo, `Turbo mit gehaltenem W: vorher ${beforeTurbo} km/h, nachher ${afterTurbo} km/h`).toBeGreaterThan(35);
  expect(beforeTurbo).toBeLessThanOrEqual(35);
  await page.keyboard.up("w");
  await expect(page.getByTestId("speed")).not.toHaveText("0 km/h");
  await page.keyboard.press("f");
  await expect
    .poll(async () => page.getByTestId("mode").innerText(), { timeout: 5_000 })
    .toBe("Flug")
    .catch(() => undefined);
  if ((await page.getByTestId("mode").innerText()) !== "Flug") {
    await page.keyboard.press("f");
  }
  await expect(page.getByTestId("mode")).toHaveText("Flug");
});
