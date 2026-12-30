import { localToLonLat } from "./coords";
import { createRideState, type RideState } from "./physics";

const ROUTE: { x: number; z: number }[] = [
  { x: 5, z: 24 },
  { x: 18, z: -8 },
  { x: 42, z: -36 },
  { x: 8, z: -72 },
  { x: -36, z: -48 },
  { x: -62, z: -8 },
  { x: -28, z: 22 },
  { x: 5, z: 24 },
];

export function perfOverlayWanted(search: string): boolean {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("perf") === "1";
}

export function perfRideBlocksSave(search: string): boolean {
  return perfOverlayWanted(search);
}

export function frameStats(frameSeconds: number[]): { avgFps: number; slowFps: number } {
  if (frameSeconds.length === 0) return { avgFps: 0, slowFps: 0 };
  const fps = frameSeconds.map((dt) => 1 / Math.max(dt, 1e-4));
  const avgFps = fps.reduce((sum, value) => sum + value, 0) / fps.length;
  const sorted = [...fps].sort((a, b) => a - b);
  const slowCount = Math.max(1, Math.ceil(sorted.length * 0.05));
  const slowFps = sorted.slice(0, slowCount).reduce((sum, value) => sum + value, 0) / slowCount;
  return { avgFps, slowFps };
}

function routeLength(): number {
  let length = 0;
  for (let i = 1; i < ROUTE.length; i++) {
    length += Math.hypot(ROUTE[i]!.x - ROUTE[i - 1]!.x, ROUTE[i]!.z - ROUTE[i - 1]!.z);
  }
  return length;
}

export function rideAlongRoute(elapsedS: number, ground: (x: number, z: number) => number): RideState {
  const duration = 30;
  const distance = (Math.min(elapsedS, duration) / duration) * routeLength();
  let remaining = distance;
  let x = ROUTE[0]!.x;
  let z = ROUTE[0]!.z;
  let heading = 0;
  for (let i = 1; i < ROUTE.length; i++) {
    const a = ROUTE[i - 1]!;
    const b = ROUTE[i]!;
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    if (remaining <= span || i === ROUTE.length - 1) {
      const t = span < 1e-6 ? 0 : Math.min(1, remaining / span);
      x = a.x + (b.x - a.x) * t;
      z = a.z + (b.z - a.z) * t;
      heading = (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI;
      break;
    }
    remaining -= span;
  }
  const state = createRideState(ground(x, z));
  state.x = x;
  state.z = z;
  const geo = localToLonLat(x, z);
  state.lon = geo.lon;
  state.lat = geo.lat;
  state.headingDeg = heading;
  state.speedMps = routeLength() / duration;
  state.height = ground(x, z) + 1.05;
  return state;
}

export function showPerfPanel(lines: string[]): void {
  const existing = document.querySelector("[data-testid=perf-panel]");
  existing?.remove();
  const panel = document.createElement("pre");
  panel.dataset.testid = "perf-panel";
  panel.textContent = lines.join("\n");
  panel.style.cssText =
    "position:fixed;left:8px;right:8px;bottom:8px;z-index:40;margin:0;padding:10px;background:#111d;color:#f4f1ea;font:13px/1.35 monospace;white-space:pre-wrap;user-select:text;";
  document.body.appendChild(panel);
}
