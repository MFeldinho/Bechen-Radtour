import { expect } from "@playwright/test";
import { ensureArtifacts, artifactRoot, attachErrorGuards, saveShot, test, waitUntilReady } from "./helpers";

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
