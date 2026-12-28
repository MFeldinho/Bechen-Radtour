import { CHECKPOINTS } from "../game/checkpoints";
import type { RideState } from "../game/physics";
import type { RoadFeature } from "../game/worldData";

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private roads: RoadFeature[];
  private collected: ReadonlySet<string> = new Set();

  constructor(canvas: HTMLCanvasElement, roads: RoadFeature[]) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Minimap-Kontext fehlt.");
    }
    this.ctx = ctx;
    this.roads = roads;
  }

  setCollected(collected: ReadonlySet<string>): void {
    this.collected = collected;
  }

  draw(state: RideState): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(12, 28, 20, 0.78)";
    ctx.fillRect(0, 0, w, h);
    const scale = (w * 0.46) / 2000;
    const toX = (x: number) => w * 0.5 + x * scale;
    const toY = (z: number) => h * 0.5 + z * scale;

    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(230, 230, 220, 0.55)";
    ctx.beginPath();
    for (const road of this.roads) {
      if (road.pts.length < 2) continue;
      ctx.moveTo(toX(road.pts[0]![0]), toY(road.pts[0]![1]));
      for (let i = 1; i < road.pts.length; i++) {
        ctx.lineTo(toX(road.pts[i]![0]), toY(road.pts[i]![1]));
      }
    }
    ctx.stroke();

    for (const checkpoint of CHECKPOINTS) {
      ctx.fillStyle = this.collected.has(checkpoint.id) ? "#6b7280" : checkpoint.aerial ? "#7bdff2" : "#80ed99";
      ctx.beginPath();
      ctx.arc(toX(checkpoint.x), toY(checkpoint.z), checkpoint.aerial ? 2.2 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(toX(state.x), toY(state.z));
    ctx.rotate((-state.headingDeg * Math.PI) / 180);
    ctx.fillStyle = "#f4d35e";
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
