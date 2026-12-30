import { expect } from "@playwright/test";
import { ensureArtifacts, artifactRoot, attachErrorGuards, qaShot, test, waitForQa, waitUntilReady } from "./helpers";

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
