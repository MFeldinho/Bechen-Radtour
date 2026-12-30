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
  await page.keyboard.down("a");
  await page.waitForTimeout(700);
  await page.keyboard.up("a");
  await page.keyboard.down(" ");
  await expect(page.getByTestId("mode")).toHaveText("Sprung", { timeout: 4_000 });
  await page.keyboard.up(" ");
  await expect
    .poll(async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10), { timeout: 20_000 })
    .toBeGreaterThan(5);
  const readSpeed = async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  const speedWindowStart = await readSpeed();
  await page.waitForTimeout(800);
  const speedWithoutTurbo = await readSpeed();
  const gainWithoutTurbo = speedWithoutTurbo - speedWindowStart;
  await page.keyboard.down("Shift");
  await page.waitForTimeout(800);
  const afterTurbo = await readSpeed();
  await page.keyboard.up("Shift");
  expect(afterTurbo, `Turbo ohne höheren Speed: ohne ${speedWithoutTurbo} km/h, mit ${afterTurbo} km/h`).toBeGreaterThan(
    speedWithoutTurbo,
  );
  expect(
    afterTurbo - speedWithoutTurbo,
    `Turbo-Zuwachs ${afterTurbo - speedWithoutTurbo} km/h liegt nicht über dem Zuwachs ohne Turbo ${gainWithoutTurbo} km/h`,
  ).toBeGreaterThan(Math.max(0, gainWithoutTurbo));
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
