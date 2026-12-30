import { expect } from "@playwright/test";
import { pauseDrawAndTraffic, test, waitUntilReady } from "./helpers";
import { CdpTouch, centerOf } from "./touch";

test("fährt, springt und turbot per Touch im mobilen Querformat", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur mobiles Querformat");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await waitUntilReady(page);
  await pauseDrawAndTraffic(page);
  await expect(page.getByTestId("touch-controls")).toBeVisible();

  const touch = new CdpTouch(page);
  await touch.open();
  const stick = await centerOf(page, "joystick");
  const stickId = 1;
  await touch.start({ id: stickId, x: stick.x, y: stick.y });
  await touch.move({ id: stickId, x: stick.x, y: stick.y - stick.height * 0.35 });
  await expect(page.getByTestId("speed")).not.toHaveText("0 km/h", { timeout: 8_000 });
  const speedAfterStick = Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  expect(speedAfterStick).toBeGreaterThan(0);
  await touch.end(stickId);
  await page.waitForTimeout(400);
  const speedAfterRelease = Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  await page.waitForTimeout(700);
  const speedLater = Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  expect(speedLater, `Gas blieb nach dem Loslassen hängen: ${speedAfterRelease} dann ${speedLater} km/h`).toBeLessThanOrEqual(speedAfterRelease + 3);

  await touch.start({ id: stickId, x: stick.x, y: stick.y });
  await touch.move({ id: stickId, x: stick.x, y: stick.y - stick.height * 0.35 });
  const readSpeed = async () => Number.parseInt(await page.getByTestId("speed").innerText(), 10);
  await expect.poll(readSpeed, { timeout: 8_000 }).toBeGreaterThanOrEqual(6);
  const turboWidth = async () =>
    page.locator(".turbo-fill").evaluate((node) => Number.parseFloat((node as HTMLElement).style.width) || 0);
  const beforeTurbo = await turboWidth();
  expect(beforeTurbo).toBeGreaterThan(90);
  const turbo = await centerOf(page, "btn-turbo");
  await touch.start({ id: 2, x: turbo.x, y: turbo.y });
  await expect.poll(turboWidth, { timeout: 8_000 }).toBeLessThan(beforeTurbo - 4);
  await touch.end(2);

  await expect.poll(readSpeed, { timeout: 8_000 }).toBeGreaterThanOrEqual(8);
  const clearance = async () =>
    page.evaluate(() => {
      const world = (
        window as Window & {
          __bechenWorld?: {
            sample: (x: number, z: number) => number;
            scene: { getObjectByName: (name: string) => { position: { x: number; y: number; z: number } } | undefined };
          };
        }
      ).__bechenWorld;
      const bike = world?.scene.getObjectByName("bike");
      if (!world || !bike) throw new Error("Rad fehlt");
      return bike.position.y - world.sample(bike.position.x, bike.position.z);
    });
  const heightBefore = await clearance();
  const hop = await centerOf(page, "btn-hop");
  await touch.start({ id: 3, x: hop.x, y: hop.y });
  await touch.end(3);
  await expect(page.getByTestId("mode")).toHaveText("Sprung", { timeout: 2_000 });
  const hopSamples: number[] = [];
  const hopDeadline = Date.now() + 1_500;
  let peakY = heightBefore;
  while (Date.now() < hopDeadline) {
    const y = await clearance();
    hopSamples.push(y);
    peakY = Math.max(peakY, y);
    if (peakY > heightBefore + 0.1) break;
    await page.waitForTimeout(40);
  }
  expect(peakY, `Sprung ohne Höhengewinn: vorher ${heightBefore}, Peak ${peakY}, Proben ${hopSamples.map((y) => y.toFixed(3)).join(",")}`).toBeGreaterThan(heightBefore + 0.1);
  await touch.end(stickId);
  await touch.close();
});

test("schaltet Fliegen bei gehaltenem Joystick genau einmal um", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "nur mobiles Querformat");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  await waitUntilReady(page);
  await pauseDrawAndTraffic(page);
  await expect(page.getByTestId("mode")).toHaveText("Boden");

  const touch = new CdpTouch(page);
  await touch.open();
  const stick = await centerOf(page, "joystick");
  await touch.start({ id: 1, x: stick.x, y: stick.y });
  await touch.move({ id: 1, x: stick.x, y: stick.y - stick.height * 0.35 });

  const fly = await centerOf(page, "btn-fly");
  await touch.start({ id: 2, x: fly.x, y: fly.y });
  await touch.end(2);
  await expect(page.getByTestId("mode")).toHaveText("Flug", { timeout: 2_000 });
  await page.keyboard.down("e");
  await page.waitForTimeout(250);
  await expect(page.getByTestId("mode")).toHaveText("Flug");
  await page.keyboard.up("e");
  await touch.end(1);
  await touch.close();

  await page.getByTestId("btn-fly").click();
  await expect(page.getByTestId("mode")).toHaveText("Boden", { timeout: 2_000 });
  await page.keyboard.press("f");
  await page.keyboard.down("e");
  await expect(page.getByTestId("mode")).toHaveText("Flug", { timeout: 2_000 });
  await page.keyboard.up("e");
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
