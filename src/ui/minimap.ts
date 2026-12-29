import { CHECKPOINTS } from "../game/checkpoints";
import type { RideState } from "../game/physics";
import { lonLatToLocal } from "../game/coords";
import { POIS } from "../game/pois";
import type { BuildingFeature, RoadFeature } from "../game/worldData";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_OUTER_R } from "../world/landmarks";

const WORLD_MIN = -2050;
const WORLD_SPAN = 4100;
const MAP_PX = 2048;
const VIEW_RADIUS_M = 290;
const REDRAW_MS = 55;

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private roads: RoadFeature[];
  private collected: ReadonlySet<string> = new Set();
  private base: HTMLCanvasElement;
  private lastDraw = 0;
  private heading = 0;

  constructor(canvas: HTMLCanvasElement, roads: RoadFeature[], buildings: BuildingFeature[] = []) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Minimap-Kontext fehlt.");
    this.ctx = ctx;
    this.roads = roads;
    this.base = document.createElement("canvas");
    this.base.width = MAP_PX;
    this.base.height = MAP_PX;
    this.paintBase(buildings);
  }

  setCollected(collected: ReadonlySet<string>): void {
    this.collected = collected;
  }

  draw(state: RideState, now = performance.now()): void {
    if (now - this.lastDraw < REDRAW_MS && this.lastDraw !== 0) return;
    this.lastDraw = now;
    this.heading += (state.headingDeg - this.heading) * 0.35;
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = Math.min(w, h) * 0.5 - 3;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#14181c";
    ctx.fillRect(0, 0, w, h);

    const scale = radius / VIEW_RADIUS_M;
    const mapScale = MAP_PX / WORLD_SPAN;
    ctx.translate(cx, cy);
    ctx.rotate((this.heading * Math.PI) / 180);
    ctx.scale(scale / mapScale, scale / mapScale);
    ctx.translate(-(state.x - WORLD_MIN) * mapScale, -(state.z - WORLD_MIN) * mapScale);
    ctx.drawImage(this.base, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    this.drawMarkers(state, cx, cy, scale);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(224, 201, 138, 0.95)";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(20, 16, 12, 0.7)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const north = ((-this.heading) * Math.PI) / 180;
    const nx = cx + Math.sin(north) * (radius - 12);
    const ny = cy - Math.cos(north) * (radius - 12);
    ctx.fillStyle = "#f0d36a";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", nx, ny);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = "#f4efe4";
    ctx.strokeStyle = "#1a1410";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private paintBase(buildings: BuildingFeature[]): void {
    const ctx = this.base.getContext("2d");
    if (!ctx) return;
    const mapScale = MAP_PX / WORLD_SPAN;
    const toX = (x: number) => (x - WORLD_MIN) * mapScale;
    const toY = (z: number) => (z - WORLD_MIN) * mapScale;
    ctx.fillStyle = "#1a1e22";
    ctx.fillRect(0, 0, MAP_PX, MAP_PX);

    ctx.fillStyle = "rgba(58, 62, 58, 0.55)";
    for (const building of buildings) {
      if (building.pts.length < 3) continue;
      const first = building.pts[0]!;
      if (Math.hypot(first[0], first[1]) > 900) continue;
      ctx.beginPath();
      ctx.moveTo(toX(first[0]), toY(first[1]));
      for (let i = 1; i < building.pts.length; i++) {
        ctx.lineTo(toX(building.pts[i]![0]), toY(building.pts[i]![1]));
      }
      ctx.closePath();
      ctx.fill();
    }

    const drawRoads = (main: boolean) => {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = main ? "rgba(232, 224, 204, 0.95)" : "rgba(150, 146, 136, 0.55)";
      ctx.lineWidth = main ? 7.5 : 3.2;
      ctx.beginPath();
      for (const road of this.roads) {
        if (road.pts.length < 2) continue;
        const named = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Berg");
        const isMain =
          named || road.type === "primary" || road.type === "primary_link" || road.type === "secondary";
        if (isMain !== main) continue;
        ctx.moveTo(toX(road.pts[0]![0]), toY(road.pts[0]![1]));
        for (let i = 1; i < road.pts.length; i++) {
          ctx.lineTo(toX(road.pts[i]![0]), toY(road.pts[i]![1]));
        }
      }
      ctx.stroke();
    };
    drawRoads(false);
    drawRoads(true);

    ctx.strokeStyle = "rgba(232, 224, 204, 0.95)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(toX(ROUNDABOUT_ISLAND.x), toY(ROUNDABOUT_ISLAND.z), ROUNDABOUT_OUTER_R * mapScale, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawMarkers(state: RideState, cx: number, cy: number, scale: number): void {
    const { ctx } = this;
    const heading = (this.heading * Math.PI) / 180;
    const project = (x: number, z: number) => {
      const dx = x - state.x;
      const dz = z - state.z;
      const rx = dx * Math.cos(heading) - dz * Math.sin(heading);
      const rz = dx * Math.sin(heading) + dz * Math.cos(heading);
      return { x: cx + rx * scale, y: cy + rz * scale, dist: Math.hypot(dx, dz) };
    };

    const pin = (x: number, z: number, color: string, label: string, kind: "esel" | "kirche" | "dot") => {
      const p = project(x, z);
      const edge = Math.min(this.canvas.width, this.canvas.height) * 0.5 - 16;
      let px = p.x;
      let py = p.y;
      if (p.dist > VIEW_RADIUS_M * 0.92) {
        const ang = Math.atan2(p.y - cy, p.x - cx);
        px = cx + Math.cos(ang) * edge;
        py = cy + Math.sin(ang) * edge;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      if (kind === "dot") {
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      } else {
        ctx.moveTo(px, py - 7);
        ctx.lineTo(px + 6, py + 5);
        ctx.lineTo(px - 6, py + 5);
        ctx.closePath();
      }
      ctx.fill();
      if (!label) return;
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      const ly = py + (kind === "kirche" ? 16 : -11);
      ctx.fillStyle = "rgba(12, 12, 14, 0.72)";
      ctx.fillRect(px - 18, ly - 8, 36, 12);
      ctx.fillStyle = "#f7f1e4";
      ctx.fillText(label, px, ly);
    };

    const esel = lonLatToLocal(POIS[0]!.lon, POIS[0]!.lat);
    const church = lonLatToLocal(POIS[1]!.lon, POIS[1]!.lat);
    pin(esel.x, esel.z, "#f0c43a", "Esel", "esel");
    pin(church.x, church.z, "#dce8f4", "Kirche", "kirche");

    for (const checkpoint of CHECKPOINTS) {
      if (checkpoint.poiId === "esel" || checkpoint.poiId === "antonius") continue;
      if (this.collected.has(checkpoint.id)) continue;
      pin(checkpoint.x, checkpoint.z, checkpoint.aerial ? "#f0d36a" : "#ffe27a", "", "dot");
    }
  }
}
