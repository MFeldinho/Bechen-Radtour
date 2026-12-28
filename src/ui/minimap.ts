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
    ctx.save();
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.5 - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(16, 18, 20, 0.82)";
    ctx.fillRect(0, 0, w, h);
    const scale = (w * 0.46) / 2000;
    const toX = (x: number) => w * 0.5 + x * scale;
    const toY = (z: number) => h * 0.5 + z * scale;

    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(214, 206, 190, 0.62)";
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
      ctx.fillStyle = this.collected.has(checkpoint.id) ? "#6d675e" : checkpoint.aerial ? "#c4b48a" : "#d8c48a";
      ctx.beginPath();
      ctx.arc(toX(checkpoint.x), toY(checkpoint.z), checkpoint.aerial ? 2.2 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(toX(state.x), toY(state.z));
    ctx.rotate((-state.headingDeg * Math.PI) / 180);
    ctx.fillStyle = "#e6d3a1";
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.5 - 2, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(214, 196, 154, 0.85)";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}
