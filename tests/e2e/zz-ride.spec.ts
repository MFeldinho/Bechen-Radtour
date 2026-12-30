import { expect } from "@playwright/test";
import { test, waitUntilReady } from "./helpers";

test("fährt, springt und turbot per Touch im mobilen Querformat", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur mobiles Querformat");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await waitUntilReady(page);
  await expect(page.getByTestId("touch-controls")).toBeVisible();

  const stick = page.getByTestId("joystick");
  const box = await stick.boundingBox();
  if (!box) throw new Error("Joystick fehlt");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy - box.height * 0.42);
  await expect(page.getByTestId("speed")).not.toHaveText("0 km/h", { timeout: 8_000 });
  const speedAfterStick = Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  expect(speedAfterStick).toBeGreaterThan(0);
  await page.mouse.up();

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy - box.height * 0.42);
  const readSpeed = async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  await expect.poll(readSpeed, { timeout: 8_000 }).toBeGreaterThanOrEqual(6);
  const speedWindowStart = await readSpeed();
  await page.waitForTimeout(800);
  const speedWithoutTurbo = await readSpeed();
  const gainWithoutTurbo = speedWithoutTurbo - speedWindowStart;
  const turbo = page.getByTestId("btn-turbo");
  await turbo.dispatchEvent("pointerdown");
  await page.waitForTimeout(800);
  const speedWithTurbo = await readSpeed();
  await turbo.dispatchEvent("pointerup");
  expect(
    speedWithTurbo,
    `Turbo ohne höheren Speed: ohne ${speedWithoutTurbo} km/h, mit ${speedWithTurbo} km/h`,
  ).toBeGreaterThan(speedWithoutTurbo);
  expect(
    speedWithTurbo - speedWithoutTurbo,
    `Turbo-Zuwachs ${speedWithTurbo - speedWithoutTurbo} km/h liegt nicht über dem Zuwachs ohne Turbo ${gainWithoutTurbo} km/h`,
  ).toBeGreaterThan(Math.max(0, gainWithoutTurbo));

  await expect.poll(readSpeed, { timeout: 8_000 }).toBeGreaterThanOrEqual(8);
  const heightBefore = await page.evaluate(() => {
    const bike = (window as Window & { __bechenWorld?: { scene: { getObjectByName: (name: string) => { position: { y: number } } | undefined } } })
      .__bechenWorld?.scene.getObjectByName("bike");
    if (!bike) throw new Error("Rad fehlt");
    return bike.position.y;
  });
  await page.getByTestId("btn-hop").dispatchEvent("click");
  await expect(page.getByTestId("mode")).toHaveText("Sprung", { timeout: 2_000 });
  const hopSamples: number[] = [];
  const hopDeadline = Date.now() + 1_500;
  let peakY = heightBefore;
  while (Date.now() < hopDeadline) {
    const y = await page.evaluate(() => {
      const bike = (window as Window & { __bechenWorld?: { scene: { getObjectByName: (name: string) => { position: { y: number } } | undefined } } })
        .__bechenWorld?.scene.getObjectByName("bike");
      if (!bike) throw new Error("Rad fehlt");
      return bike.position.y;
    });
    hopSamples.push(y);
    peakY = Math.max(peakY, y);
    if (peakY > heightBefore + 0.1) break;
    await page.waitForTimeout(40);
  }
  expect(peakY, `Sprung ohne Höhengewinn: vorher ${heightBefore}, Peak ${peakY}, Proben ${hopSamples.map((y) => y.toFixed(3)).join(",")}`).toBeGreaterThan(heightBefore + 0.1);
  await page.mouse.up();
});

test("meldet beim mobilen Reload keine AudioContext-Warnung und startet Ton nach dem Tippen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur mobiles Querformat");
  await page.setViewportSize({ width: 844, height: 390 });

  const warnings: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "warning" || msg.type() === "error") warnings.push(msg.text());
  });

  await page.addInitScript(() => {
    const contexts: AudioContext[] = [];
    const wrap = (Orig: typeof AudioContext | undefined) => {
      if (!Orig) return Orig;
      return class extends Orig {
        constructor(...args: ConstructorParameters<typeof AudioContext>) {
          super(...args);
          contexts.push(this);
        }
      };
    };
    window.AudioContext = wrap(window.AudioContext) as typeof AudioContext;
    const webkit = (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (webkit) {
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext = wrap(webkit) as typeof AudioContext;
    }
    (window as Window & { __audioCtxs?: AudioContext[] }).__audioCtxs = contexts;
  });

  const bootWithoutStart = async () => {
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
    await expect(page.getByTestId("start-go")).toBeVisible();
  };

  await page.goto("/");
  await bootWithoutStart();
  await page.reload();
  await bootWithoutStart();

  const audioWarnings = warnings.filter((text) => /AudioContext was not allowed to start|must be resumed \(or created\) after a user gesture/i.test(text));
  expect(audioWarnings, audioWarnings.join("\n")).toEqual([]);

  const beforeTap = await page.evaluate(() => (window as Window & { __audioCtxs?: AudioContext[] }).__audioCtxs?.length ?? 0);
  expect(beforeTap, "AudioContext vor der ersten Geste").toBe(0);

  await page.getByTestId("start-go").tap();
  await expect(page.getByTestId("start-screen")).toBeHidden({ timeout: 30_000 });

  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const contexts = (window as Window & { __audioCtxs?: AudioContext[] }).__audioCtxs ?? [];
          return contexts.map((ctx) => ctx.state);
        }),
      { timeout: 10_000, message: "AudioContext muss nach dem ersten Tippen running sein" },
    )
    .toEqual(["running"]);
});
