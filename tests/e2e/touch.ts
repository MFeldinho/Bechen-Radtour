import type { CDPSession, Page } from "@playwright/test";

export interface TouchPoint {
  x: number;
  y: number;
  id: number;
}

export class CdpTouch {
  private session: CDPSession | null = null;
  private active = new Map<number, TouchPoint>();

  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    this.session = await this.page.context().newCDPSession(this.page);
  }

  async close(): Promise<void> {
    if (this.active.size > 0) await this.endAll();
    await this.session?.detach();
    this.session = null;
  }

  async start(point: TouchPoint): Promise<void> {
    this.active.set(point.id, point);
    await this.send("touchStart", [...this.active.values()]);
  }

  async move(point: TouchPoint): Promise<void> {
    if (!this.active.has(point.id)) throw new Error(`Touch ${point.id} ist nicht aktiv`);
    this.active.set(point.id, point);
    await this.send("touchMove", [...this.active.values()]);
  }

  async end(id: number): Promise<void> {
    const point = this.active.get(id);
    if (!point) return;
    this.active.delete(id);
    // Chrome erwartet bei touchEnd die noch aufliegenden Punkte, nicht den gelösten.
    await this.send("touchEnd", [...this.active.values()]);
  }

  async endAll(): Promise<void> {
    this.active.clear();
    await this.send("touchEnd", []);
  }

  private async send(type: "touchStart" | "touchMove" | "touchEnd", touchPoints: TouchPoint[]): Promise<void> {
    if (!this.session) throw new Error("CDP-Touch ist nicht geöffnet");
    await this.session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: touchPoints.map((point) => ({
        x: point.x,
        y: point.y,
        id: point.id,
        radiusX: 8,
        radiusY: 8,
        force: 1,
      })),
    });
  }
}

export async function centerOf(page: Page, testId: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`${testId} fehlt`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height };
}
