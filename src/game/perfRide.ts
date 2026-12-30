import { localToLonLat } from "./coords";
import { createRideState, type RideState } from "./physics";

export const PERF_ROUTE: { x: number; z: number }[] = [
  { x: 11.865, z: 8.238 },
  { x: 4.32, z: 30.042 },
  { x: 2.147, z: 36.986 },
  { x: 0.023, z: 41.931 },
  { x: -1.246, z: 52.894 },
  { x: -1.537, z: 64.881 },
  { x: 0.102, z: 79.912 },
  { x: 4.187, z: 117.991 },
  { x: 7.417, z: 150.052 },
  { x: 9.105, z: 163.085 },
  { x: 14.094, z: 205.184 },
  { x: 15.418, z: 233.2 },
  { x: 17.033, z: 249.231 },
  { x: 19.552, z: 269.281 },
  { x: 20.287, z: 280.293 },
  { x: 21.094, z: 288.308 },
  { x: 22.831, z: 299.344 },
  { x: 26.521, z: 312.427 },
];

const ROUTE_LIMIT_M = 300;

function params(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
}

export function perfOverlayWanted(search: string): boolean {
  return params(search).get("perf") === "1";
}

export function perfTrafficWanted(search: string): boolean {
  return perfOverlayWanted(search) && params(search).get("verkehr") === "1";
}

export function perfRideBlocksSave(search: string): boolean {
  return perfOverlayWanted(search);
}

export function perfHoldSecond(search: string): number | null {
  if (!perfOverlayWanted(search)) return null;
  const raw = params(search).get("t");
  if (raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function frameStats(frames: { t: number; dt: number }[]): { avgFps: number; slowFps: number } {
  const kept = frames.filter((frame) => frame.t >= 1 && frame.dt > 0);
  if (kept.length === 0) return { avgFps: 0, slowFps: 0 };
  const total = kept.reduce((sum, frame) => sum + frame.dt, 0);
  const avgFps = kept.length / total;
  const fps = kept.map((frame) => 1 / frame.dt).sort((a, b) => a - b);
  const slowCount = Math.max(1, Math.ceil(fps.length * 0.05));
  const slowFps = fps.slice(0, slowCount).reduce((sum, value) => sum + value, 0) / slowCount;
  return { avgFps, slowFps };
}

export function routeLengthM(): number {
  let length = 0;
  for (let i = 1; i < PERF_ROUTE.length; i++) {
    const span = Math.hypot(PERF_ROUTE[i]!.x - PERF_ROUTE[i - 1]!.x, PERF_ROUTE[i]!.z - PERF_ROUTE[i - 1]!.z);
    if (length + span >= ROUTE_LIMIT_M) return ROUTE_LIMIT_M;
    length += span;
  }
  return length;
}

function pointAt(distance: number): { x: number; z: number } {
  let remaining = Math.max(0, Math.min(distance, routeLengthM()));
  for (let i = 1; i < PERF_ROUTE.length; i++) {
    const a = PERF_ROUTE[i - 1]!;
    const b = PERF_ROUTE[i]!;
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    if (remaining <= span || i === PERF_ROUTE.length - 1) {
      const t = span < 1e-6 ? 0 : Math.min(1, remaining / span);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    remaining -= span;
  }
  const last = PERF_ROUTE[PERF_ROUTE.length - 1]!;
  return { x: last.x, z: last.z };
}

function headingAt(distance: number): number {
  const back = pointAt(distance - 6);
  const ahead = pointAt(distance + 6);
  return (Math.atan2(ahead.x - back.x, -(ahead.z - back.z)) * 180) / Math.PI;
}

export function rideAlongRoute(elapsedS: number, ground: (x: number, z: number) => number): RideState {
  const duration = 30;
  const distance = (Math.min(Math.max(elapsedS, 0), duration) / duration) * routeLengthM();
  const point = pointAt(distance);
  const state = createRideState(ground(point.x, point.z));
  state.x = point.x;
  state.z = point.z;
  const geo = localToLonLat(point.x, point.z);
  state.lon = geo.lon;
  state.lat = geo.lat;
  state.headingDeg = headingAt(distance);
  state.speedMps = routeLengthM() / duration;
  state.height = ground(point.x, point.z) + 1.05;
  return state;
}

export function showPerfPanel(lines: string[]): void {
  const existing = document.querySelector("[data-testid=perf-panel]");
  existing?.remove();
  const panel = document.createElement("div");
  panel.dataset.testid = "perf-panel";
  panel.style.cssText =
    "position:fixed;left:8px;right:8px;bottom:8px;z-index:40;margin:0;padding:10px;background:#111d;color:#f4f1ea;font:13px/1.35 monospace;";
  const text = document.createElement("pre");
  text.textContent = lines.join("\n");
  text.style.cssText = "margin:0 0 8px;white-space:pre-wrap;user-select:text;";
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.testid = "perf-copy";
  button.textContent = "Kopieren";
  button.style.cssText = "min-width:44px;min-height:44px;padding:8px 14px;font:16px/1.2 sans-serif;";
  button.addEventListener("click", () => {
    const payload = lines.join("\n");
    void navigator.clipboard.writeText(payload).then(() => {
      button.textContent = "Kopiert";
      window.setTimeout(() => {
        button.textContent = "Kopieren";
      }, 1200);
    });
  });
  panel.append(text, button);
  document.body.appendChild(panel);
}
