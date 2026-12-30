import type { RoadFeature } from "../game/worldData";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_LANE_R, ROUNDABOUT_OUTER_R } from "./landmarks";
import { PARK_BAY_INNER_M, PARK_BAY_WIDTH_M } from "./parkingBay";
import { inZebraMarkingClearZone } from "./zebra";

export const TRAFFIC_SEED = 0x5eed;
export const CORE_SIGHT_M = 280;
export const PLAYER_SIGHT_M = 190;
export const WAIT_LIMIT_S = 8;
export const STOP_GAP_M = 2.2;

const DRIVE = new Set(["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified", "living_street"]);
const MAIN = new Set(["primary", "primary_link", "secondary"]);
const CYCLE = new Set(["primary", "primary_link", "secondary", "tertiary"]);
const CAR_SIZE = [
  { length: 4.12, width: 1.74 },
  { length: 4.68, width: 1.82 },
  { length: 4.78, width: 1.9 },
  { length: 5.22, width: 1.96 },
];

export interface SimPlayer {
  x: number;
  z: number;
  flying: boolean;
}

export interface SimCar {
  id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  kind: number;
  parked: boolean;
  length: number;
  width: number;
  half: number;
  roadType: string;
  edge: number;
  dir: 1 | -1;
  s: number;
  cruise: number;
  wait: number;
  stand: number;
  ring: boolean;
  ringAngle: number;
  ringTravel: number;
  exitAngle: number;
  gone: boolean;
}

interface Edge {
  id: number;
  a: number;
  b: number;
  pts: { x: number; z: number }[];
  cum: number[];
  length: number;
  half: number;
  type: string;
  name: string;
  main: boolean;
  ring: boolean;
  cycle: boolean;
}

interface Node {
  id: number;
  x: number;
  z: number;
  edges: number[];
}

export interface TrafficSim {
  cars: SimCar[];
  cyclists: { x: number; z: number; yaw: number; speed: number }[];
  step: (dt: number, player: SimPlayer | null) => void;
  onCarriageway: (x: number, z: number, kind: number, yaw: number) => boolean;
  place: (car: SimCar, x: number, z: number, yaw: number, speed: number) => void;
  placeOnRing: (car: SimCar, angle: number, speed: number) => void;
  roundaboutEntries: () => { angle: number; x: number; z: number; yaw: number }[];
  isJunction: (x: number, z: number) => boolean;
  drivingCount: () => number;
  parkedCount: () => number;
}

function yawOf(dx: number, dz: number): number {
  const len = Math.hypot(dx, dz) || 1;
  return Math.atan2(-dx / len, -dz / len);
}

function forwardOf(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

function rightOf(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

function wrapPi(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function halfWidth(type: string): number {
  if (type === "primary" || type === "primary_link") return 3.6;
  if (type === "secondary") return 3.2;
  if (type === "tertiary") return 2.8;
  if (type === "residential" || type === "unclassified" || type === "living_street") return 2.55;
  return 2;
}

function cruiseOf(type: string, ring: boolean): number {
  if (ring) return 7.4;
  if (MAIN.has(type) || type === "tertiary") return type === "tertiary" ? 11.2 : 12.6;
  return 7.6;
}

function laneOffset(half: number, width: number): number {
  return Math.max(0.55, Math.min(half * 0.5, half - width * 0.5 - 0.12));
}

function roadLength(pts: [number, number][]): number {
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return length;
}

function roadTurnDeg(pts: [number, number][]): number {
  let turn = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const h2 = Math.atan2(c[0] - b[0], c[1] - b[1]);
    let delta = h2 - h1;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    turn += Math.abs(delta);
  }
  return (turn * 180) / Math.PI;
}

function isRoundaboutArc(road: RoadFeature): boolean {
  if (!["primary", "primary_link", "secondary", "tertiary", "unclassified"].includes(road.type)) return false;
  const length = roadLength(road.pts);
  if (length < 4 || length > 34) return false;
  return roadTurnDeg(road.pts) > 25;
}

function densify(pts: [number, number][], step = 4): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.2) continue;
    const n = Math.max(1, Math.ceil(len / step));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t });
    }
  }
  const last = pts[pts.length - 1];
  if (last) out.push({ x: last[0], z: last[1] });
  return out;
}

function cumOf(pts: { x: number; z: number }[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z));
  }
  return cum;
}

function pointAt(edge: Edge, s: number, dir: 1 | -1): { x: number; z: number; yaw: number } {
  const dist = dir === 1 ? s : edge.length - s;
  const clamped = Math.max(0, Math.min(edge.length, dist));
  let i = 1;
  while (i < edge.cum.length - 1 && edge.cum[i]! < clamped) i += 1;
  const a = edge.pts[i - 1]!;
  const b = edge.pts[i]!;
  const span = Math.max(1e-4, edge.cum[i]! - edge.cum[i - 1]!);
  const t = (clamped - edge.cum[i - 1]!) / span;
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  const yaw = dir === 1 ? yawOf(b.x - a.x, b.z - a.z) : yawOf(a.x - b.x, a.z - b.z);
  return { x, z, yaw };
}

export function carCorners(x: number, z: number, yaw: number, kind: number): { x: number; z: number }[] {
  const size = CAR_SIZE[kind % 4]!;
  const f = forwardOf(yaw);
  const r = rightOf(yaw);
  const hl = size.length * 0.5;
  const hw = size.width * 0.5;
  return [
    { x: x + f.x * hl + r.x * hw, z: z + f.z * hl + r.z * hw },
    { x: x + f.x * hl - r.x * hw, z: z + f.z * hl - r.z * hw },
    { x: x - f.x * hl + r.x * hw, z: z - f.z * hl + r.z * hw },
    { x: x - f.x * hl - r.x * hw, z: z - f.z * hl - r.z * hw },
  ];
}

function villageCore(road: RoadFeature): boolean {
  return road.pts.some((p) => Math.abs(p[0]) < 240 && Math.abs(p[1]) < 240);
}

function namedMain(road: RoadFeature): boolean {
  const name = road.name ?? "";
  return name.includes("Kölner") || name.includes("Kreis");
}

export function roadDrawsParkingBay(road: RoadFeature): boolean {
  return villageCore(road) && (namedMain(road) || road.type === "primary" || road.type === "secondary" || road.type === "tertiary")
    ? namedMain(road) || road.type === "primary" || road.type === "secondary"
    : false;
}

function distToRoundabout(x: number, z: number): number {
  return Math.hypot(x - ROUNDABOUT_ISLAND.x, z - ROUNDABOUT_ISLAND.z);
}

export function parkingBayContains(roads: RoadFeature[], x: number, z: number): boolean {
  if (distToRoundabout(x, z) < ROUNDABOUT_OUTER_R + 2.4) return false;
  for (const road of roads) {
    if (!roadDrawsParkingBay(road) || road.pts.length < 2) continue;
    const half = halfWidth(road.type);
    const inner = half + PARK_BAY_INNER_M;
    const outer = inner + PARK_BAY_WIDTH_M;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (len * len)));
      const px = a[0] + dx * t;
      const pz = a[1] + dz * t;
      if (distToRoundabout(px, pz) < ROUNDABOUT_OUTER_R + 2.4) continue;
      const lat = Math.hypot(x - px, z - pz);
      if (lat >= inner - 0.02 && lat <= outer + 0.02) return true;
    }
  }
  return false;
}

function churchStop(roads: RoadFeature[]): { x: number; z: number } {
  let best = { x: -86, z: -1.7, dist: Infinity, half: 3.2, yaw: 0 };
  for (const road of roads) {
    if (!DRIVE.has(road.type)) continue;
    const half = halfWidth(road.type);
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const steps = Math.max(1, Math.ceil(len / 5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a[0] + dx * t;
        const z = a[1] + dz * t;
        const dist = Math.hypot(x + 86, z + 1.7);
        if (dist < best.dist) best = { x, z, dist, half, yaw: yawOf(dx, dz) };
      }
    }
  }
  const north = { x: best.x, z: best.z + best.half + 1.2 };
  return north.z > best.z ? north : { x: best.x, z: best.z };
}

export const BUS_STOPS = [{ name: "Bechen Mitte", x: 16, z: 12 }];

function segmentHit(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number],
): { x: number; z: number } | null {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const ex = d[0] - c[0];
  const ez = d[1] - c[1];
  const den = dx * ez - dz * ex;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((c[0] - a[0]) * ez - (c[1] - a[1]) * ex) / den;
  const u = ((c[0] - a[0]) * dz - (c[1] - a[1]) * dx) / den;
  if (t <= 0.02 || t >= 0.98 || u <= 0.02 || u >= 0.98) return null;
  return { x: a[0] + dx * t, z: a[1] + dz * t };
}

function splitOutsideRing(pts: [number, number][]): [number, number][][] {
  const pieces: [number, number][][] = [];
  let current: [number, number][] = [];
  for (const p of pts) {
    if (distToRoundabout(p[0], p[1]) < ROUNDABOUT_OUTER_R + 0.6) {
      if (current.length >= 2) pieces.push(current);
      current = [];
      continue;
    }
    current.push(p);
  }
  if (current.length >= 2) pieces.push(current);
  return pieces;
}

export function playerBlocksLane(
  car: { x: number; z: number; yaw: number; half: number },
  player: SimPlayer,
  roads: RoadFeature[],
): boolean {
  if (player.flying) return false;
  let nearest = Infinity;
  let half = 3.6;
  for (const road of roads) {
    if (!DRIVE.has(road.type)) continue;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!;
      const b = road.pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((player.x - a[0]) * dx + (player.z - a[1]) * dz) / len2));
      const d = Math.hypot(player.x - (a[0] + dx * t), player.z - (a[1] + dz * t));
      if (d < nearest) {
        nearest = d;
        half = halfWidth(road.type);
      }
    }
  }
  const ring = distToRoundabout(player.x, player.z);
  const onRing = ring > 7.1 && ring < ROUNDABOUT_OUTER_R;
  if (!onRing && nearest > half - 0.15) return false;
  const f = forwardOf(car.yaw);
  const r = rightOf(car.yaw);
  const dx = player.x - car.x;
  const dz = player.z - car.z;
  const ahead = dx * f.x + dz * f.z;
  const lat = dx * r.x + dz * r.z;
  return ahead > -0.4 && ahead < 32 && Math.abs(lat) < 1.7;
}

export function createTrafficSim(
  roads: RoadFeature[],
  options: { seed?: number; park?: boolean; cyclists?: boolean; cars?: number } = {},
): TrafficSim {
  const rand = mulberry32(options.seed ?? TRAFFIC_SEED);
  const stops = [...BUS_STOPS, { name: "Kirche", ...churchStop(roads) }];
  BUS_STOPS.splice(0, BUS_STOPS.length, ...stops);

  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const nodeAt = (x: number, z: number): number => {
    for (const node of nodes) {
      if (Math.hypot(node.x - x, node.z - z) < 1.7) return node.id;
    }
    const id = nodes.length;
    nodes.push({ id, x, z, edges: [] });
    return id;
  };

  const addEdge = (pts: { x: number; z: number }[], type: string, name: string, ring: boolean) => {
    if (pts.length < 2) return;
    const cum = cumOf(pts);
    const length = cum[cum.length - 1]!;
    if (length < (ring ? 1.2 : 2.2)) return;
    const a = nodeAt(pts[0]!.x, pts[0]!.z);
    const b = nodeAt(pts[pts.length - 1]!.x, pts[pts.length - 1]!.z);
    if (a === b && !ring) return;
    const id = edges.length;
    const edge: Edge = {
      id,
      a,
      b,
      pts,
      cum,
      length,
      half: ring ? 3.6 : halfWidth(type),
      type,
      name,
      main: MAIN.has(type) || name.includes("Kölner") || name.includes("Kreis"),
      ring,
      cycle: ring || CYCLE.has(type),
    };
    edges.push(edge);
    nodes[a]!.edges.push(id);
    nodes[b]!.edges.push(id);
  };

  const pieces: { pts: [number, number][]; type: string; name: string }[] = [];
  for (const road of roads) {
    if (!DRIVE.has(road.type) || road.pts.length < 2 || isRoundaboutArc(road)) continue;
    if (!road.pts.some((p) => Math.hypot(p[0], p[1]) < 420)) continue;
    for (const piece of splitOutsideRing(road.pts)) pieces.push({ pts: piece, type: road.type, name: road.name ?? "" });
  }
  const cuts = pieces.map((piece) => piece.pts.map((p) => [p[0], p[1]] as [number, number]));
  const insertCut = (pts: [number, number][], x: number, z: number) => {
    if (pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.2)) return;
    let best = 1;
    let bestD = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
      const d = Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (bestD < 3.6) pts.splice(best, 0, [x, z]);
  };
  for (let i = 0; i < cuts.length; i++) {
    for (let j = i + 1; j < cuts.length; j++) {
      const a = cuts[i]!;
      const b = cuts[j]!;
      for (const end of [a[0]!, a[a.length - 1]!]) insertCut(b, end[0], end[1]);
      for (const end of [b[0]!, b[b.length - 1]!]) insertCut(a, end[0], end[1]);
      for (let ia = 1; ia < a.length; ia++) {
        for (let ib = 1; ib < b.length; ib++) {
          const hit = segmentHit(a[ia - 1]!, a[ia]!, b[ib - 1]!, b[ib]!);
          if (!hit) continue;
          insertCut(a, hit.x, hit.z);
          insertCut(b, hit.x, hit.z);
        }
      }
    }
  }
  for (let i = 0; i < pieces.length; i++) {
    const pts = cuts[i]!;
    let start = 0;
    for (let k = 1; k < pts.length; k++) {
      const junctionHere =
        k === pts.length - 1 ||
        cuts.some((other, oi) => oi !== i && other.some((p) => Math.hypot(p[0] - pts[k]![0], p[1] - pts[k]![1]) < 1.2));
      if (!junctionHere) continue;
      addEdge(densify(pts.slice(start, k + 1), 4), pieces[i]!.type, pieces[i]!.name, false);
      start = k;
    }
  }

  const ringIds: number[] = [];
  const wantsRing = roads.some((road) => road.pts.some((p) => distToRoundabout(p[0], p[1]) < ROUNDABOUT_OUTER_R + 2));
  for (let i = 0; wantsRing && i < 32; i++) {
    const ang = -(i / 32) * Math.PI * 2;
    const id = nodes.length;
    nodes.push({
      id,
      x: ROUNDABOUT_ISLAND.x + Math.cos(ang) * ROUNDABOUT_LANE_R,
      z: ROUNDABOUT_ISLAND.z + Math.sin(ang) * ROUNDABOUT_LANE_R,
      edges: [],
    });
    ringIds.push(id);
  }
  for (let i = 0; i < ringIds.length; i++) {
    if (!ringIds.length) break;
    const a = nodes[ringIds[i]!]!;
    const b = nodes[ringIds[(i + 1) % ringIds.length]!]!;
    addEdge(
      [
        { x: a.x, z: a.z },
        { x: b.x, z: b.z },
      ],
      "primary",
      "Kreisel",
      true,
    );
  }
  const approachNodes = ringIds.length ? nodes.filter((node) => !ringIds.includes(node.id)) : [];
  for (const node of approachNodes) {
    const dist = distToRoundabout(node.x, node.z);
    if (dist < ROUNDABOUT_OUTER_R - 0.2 || dist > ROUNDABOUT_OUTER_R + 18) continue;
    let best = ringIds[0]!;
    let bestD = Infinity;
    for (const id of ringIds) {
      const d = Math.hypot(nodes[id]!.x - node.x, nodes[id]!.z - node.z);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    const ringNode = nodes[best]!;
    addEdge(
      [
        { x: node.x, z: node.z },
        { x: ringNode.x, z: ringNode.z },
      ],
      "primary",
      "Kreiselzufahrt",
      false,
    );
  }

  const dropEdge = (id: number) => {
    const edge = edges[id];
    if (!edge || edge.ring) return;
    nodes[edge.a]!.edges = nodes[edge.a]!.edges.filter((item) => item !== id);
    nodes[edge.b]!.edges = nodes[edge.b]!.edges.filter((item) => item !== id);
    edge.length = 0;
  };

  const ringLinked = nodes.some(
    (node) => node.edges.some((id) => edges[id]?.ring) && node.edges.some((id) => edges[id] && !edges[id]!.ring && edges[id]!.length > 0),
  );
  if (ringLinked) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const node of nodes) {
        const live = node.edges.filter((id) => edges[id] && edges[id]!.length > 0);
        node.edges = live;
        if (live.length !== 1) continue;
        if (edges[live[0]!]?.ring) continue;
        if (distToRoundabout(node.x, node.z) > CORE_SIGHT_M) continue;
        dropEdge(live[0]!);
        changed = true;
      }
    }

    const ringNode = nodes.find((node) => node.edges.some((id) => edges[id]?.ring));
    const component = new Set<number>();
    if (ringNode) {
      const stack = [ringNode.id];
      component.add(ringNode.id);
      while (stack.length) {
        const id = stack.pop()!;
        for (const edgeId of nodes[id]!.edges) {
          const edge = edges[edgeId]!;
          if (edge.length <= 0) continue;
          const other = edge.a === id ? edge.b : edge.a;
          if (component.has(other)) continue;
          component.add(other);
          stack.push(other);
        }
      }
    }
    for (const edge of edges) {
      if (edge.length <= 0 || edge.ring) continue;
      if (!component.has(edge.a) || !component.has(edge.b)) dropEdge(edge.id);
    }
  }

  const liveEdges = () => edges.filter((edge) => edge.length > 0);
  const junction = (node: Node) => node.edges.filter((id) => edges[id] && edges[id]!.length > 0).length >= 3;

  const cars: SimCar[] = [];

  const occupy = (edge: Edge, dir: 1 | -1, s: number, kind: number, parked = false): SimCar => {
    const pose = pointAt(edge, s, dir);
    const size = CAR_SIZE[kind % 4]!;
    const off = parked ? 0 : laneOffset(edge.half, size.width);
    const right = rightOf(pose.yaw);
    const car: SimCar = {
      id: cars.length,
      x: pose.x + right.x * off,
      z: pose.z + right.z * off,
      yaw: pose.yaw,
      speed: parked ? 0 : cruiseOf(edge.type, edge.ring) * 0.7,
      kind,
      parked,
      length: size.length,
      width: size.width,
      half: edge.half,
      roadType: edge.type,
      edge: edge.id,
      dir,
      s,
      cruise: cruiseOf(edge.type, edge.ring),
      wait: 0,
      stand: 0,
      ring: edge.ring,
      ringAngle: Math.atan2(pose.z - ROUNDABOUT_ISLAND.z, pose.x - ROUNDABOUT_ISLAND.x),
      ringTravel: 0,
      exitAngle: 0,
      gone: false,
    };
    cars.push(car);
    return car;
  };

  const spawnEdges = liveEdges().filter((edge) => !edge.ring && edge.length > 12);
  const drivingTarget = options.cars ?? (spawnEdges.length < 8 ? 2 : 16);
  if (spawnEdges.length < 8) {
    const primary = spawnEdges.find((edge) => edge.type === "primary") ?? spawnEdges[0]!;
    const side = spawnEdges.find((edge) => edge.type === "residential") ?? spawnEdges[Math.min(1, spawnEdges.length - 1)]!;
    occupy(primary, 1, Math.min(primary.length - 3, 6), 0);
    if (side !== primary) occupy(side, 1, Math.min(side.length - 3, 6), 1);
  } else {
    for (let i = 0; i < drivingTarget && spawnEdges.length; i++) {
      const near = spawnEdges.filter((item) => distToRoundabout(item.pts[0]!.x, item.pts[0]!.z) < 170);
      const edge = (i < 10 && near.length ? near : spawnEdges)[i % (i < 10 && near.length ? near.length : spawnEdges.length)]!;
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const s = 4 + ((i * 17) % Math.max(5, edge.length - 8));
      const before = cars.length;
      occupy(edge, dir, Math.min(edge.length - 3, s), i % 4);
      const spawned = cars[cars.length - 1]!;
      if (cars.some((other) => other !== spawned && Math.hypot(other.x - spawned.x, other.z - spawned.z) < 12)) {
        cars.pop();
      }
      void before;
    }
  }

  const parked: SimCar[] = [];
  if (options.park !== false) {
    const tryPark = (road: RoadFeature, x: number, z: number, yaw: number, side: number, kind: number) => {
      if (parked.length >= 28) return;
      if (!roadDrawsParkingBay(road)) return;
      if (distToRoundabout(x, z) < ROUNDABOUT_OUTER_R + 8) return;
      if (inZebraMarkingClearZone(x, z)) return;
      if (stops.some((stop) => Math.hypot(stop.x - x, stop.z - z) < 9)) return;
      const half = halfWidth(road.type);
      const right = rightOf(yaw);
      const off = half + PARK_BAY_INNER_M + PARK_BAY_WIDTH_M * 0.5;
      const px = x + right.x * side * off;
      const pz = z + right.z * side * off;
      const parkYaw = side > 0 ? yaw : yaw + Math.PI;
      const corners = carCorners(px, pz, parkYaw, kind);
      if (!corners.every((corner) => parkingBayContains(roads, corner.x, corner.z))) return;
      if (corners.some((corner) => inZebraMarkingClearZone(corner.x, corner.z))) return;
      if (corners.some((corner) => stops.some((stop) => Math.hypot(stop.x - corner.x, stop.z - corner.z) < 6.5))) return;
      if (nodes.some((node) => junction(node) && Math.hypot(node.x - px, node.z - pz) < 18)) return;
      if (parked.some((other) => Math.hypot(other.x - px, other.z - pz) < 6.4)) return;
      const size = CAR_SIZE[kind % 4]!;
      const car: SimCar = {
        id: cars.length,
        x: px,
        z: pz,
        yaw: parkYaw,
        speed: 0,
        kind,
        parked: true,
        length: size.length,
        width: size.width,
        half,
        roadType: road.type,
        edge: -1,
        dir: 1,
        s: 0,
        cruise: 0,
        wait: 0,
        stand: 0,
        ring: false,
        ringAngle: 0,
        ringTravel: 0,
        exitAngle: 0,
        gone: false,
      };
      cars.push(car);
      parked.push(car);
    };
    for (const road of roads) {
      if (parked.length >= 28) break;
      if (!roadDrawsParkingBay(road)) continue;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 8) continue;
        const yaw = yawOf(dx, dz);
        const steps = Math.max(1, Math.floor(len / 7.2));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          tryPark(road, a[0] + dx * t, a[1] + dz * t, yaw, s % 2 === 0 ? 1 : -1, parked.length % 4);
        }
      }
    }
  }

  const cyclists = options.cyclists === false
    ? []
    : Array.from({ length: 8 }, (_, i) => {
        const mains = liveEdges().filter((edge) => edge.cycle && edge.length > 16);
        const edge = mains[i % Math.max(1, mains.length)] ?? liveEdges()[0]!;
        return { edge: edge.id, dir: (i % 2 === 0 ? 1 : -1) as 1 | -1, s: 6 + i * 9, speed: 4.2, x: 0, z: 0, yaw: 0 };
      });

  const syncCar = (car: SimCar) => {
    const edge = edges[car.edge];
    if (!edge || car.parked) return;
    const pose = pointAt(edge, car.s, car.dir);
    const off = edge.ring ? 0 : laneOffset(edge.half, car.width);
    const right = rightOf(pose.yaw);
    const tx = pose.x + right.x * off;
    const tz = pose.z + right.z * off;
    car.x = tx;
    car.z = tz;
    const dyaw = wrapPi(pose.yaw - car.yaw);
    const maxTurn = 1.7 * 0.25;
    car.yaw = car.yaw + Math.max(-maxTurn, Math.min(maxTurn, dyaw));
    if (Math.abs(wrapPi(pose.yaw - car.yaw)) < 0.35) car.yaw = pose.yaw;
    car.half = edge.half;
    car.roadType = edge.type;
    car.ring = edge.ring;
    car.cruise = cruiseOf(edge.type, edge.ring);
    car.ringAngle = Math.atan2(car.z - ROUNDABOUT_ISLAND.z, car.x - ROUNDABOUT_ISLAND.x);
  };

  const nextChoices = (car: SimCar): { edge: Edge; dir: 1 | -1 }[] => {
    const edge = edges[car.edge]!;
    const nodeId = car.dir === 1 ? edge.b : edge.a;
    const node = nodes[nodeId]!;
    const out: { edge: Edge; dir: 1 | -1 }[] = [];
    for (const id of node.edges) {
      const next = edges[id]!;
      if (next.length <= 0 || next.id === edge.id) continue;
      const dir: 1 | -1 = next.a === nodeId ? 1 : -1;
      out.push({ edge: next, dir });
    }
    return out;
  };

  const chooseNext = (car: SimCar) => {
    const choices = nextChoices(car);
    if (!choices.length) return false;
    const core = choices.filter((choice) => {
      const node = nodes[choice.dir === 1 ? choice.edge.b : choice.edge.a]!;
      return distToRoundabout(node.x, node.z) < 180 || choice.edge.ring || choice.edge.name === "Kreiselzufahrt";
    });
    const pool = core.length && rand() < 0.92 ? core : choices;
    const pick = pool[Math.floor(rand() * pool.length)]!;
    car.edge = pick.edge.id;
    car.dir = pick.dir;
    car.s = 0.4;
    if (pick.edge.ring) {
      car.ring = true;
      if (!car.ringTravel) car.ringTravel = 0;
      const exits = liveEdges().filter((edge) => !edge.ring);
      const exit = exits[Math.floor(rand() * Math.max(1, exits.length))];
      const end = exit ? (rand() < 0.5 ? nodes[exit.a]! : nodes[exit.b]!) : nodes[0]!;
      car.exitAngle = Math.atan2(end.z - ROUNDABOUT_ISLAND.z, end.x - ROUNDABOUT_ISLAND.x);
    } else {
      car.ring = false;
      car.ringTravel = 0;
    }
    return true;
  };

  const respawn = (car: SimCar, player: SimPlayer | null) => {
    const optionsEdge = spawnEdges.filter((edge) => {
      const mid = pointAt(edge, Math.min(edge.length - 2, 5), 1);
      if (player && Math.hypot(mid.x - player.x, mid.z - player.z) < PLAYER_SIGHT_M) return false;
      return cars.every((other) => other === car || Math.hypot(other.x - mid.x, other.z - mid.z) > 16);
    });
    const edge = optionsEdge[Math.floor(rand() * Math.max(1, optionsEdge.length))];
    if (!edge) return;
    const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
    const spot = pointAt(edge, Math.min(edge.length - 2, 5), dir);
    if (cars.some((other) => other !== car && Math.hypot(other.x - spot.x, other.z - spot.z) < 16)) return;
    car.edge = edge.id;
    car.dir = dir;
    car.s = 5;
    car.speed = cruiseOf(edge.type, false) * 0.6;
    car.ring = false;
    car.gone = false;
    car.stand = 0;
    syncCar(car);
  };

  const aheadGap = (car: SimCar): number => {
    let gap = 80;
    const f = forwardOf(car.yaw);
    const r = rightOf(car.yaw);
    for (const other of cars) {
      if (other === car || other.gone) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      const ahead = dx * f.x + dz * f.z;
      const lat = dx * r.x + dz * r.z;
      if (ahead <= 0.2 || ahead > 36) continue;
      if (Math.abs(lat) > 1.85) continue;
      gap = Math.min(gap, ahead - car.length * 0.5 - other.length * 0.5);
    }
    return gap;
  };

  const nodeBusy = (nodeId: number, self: SimCar): boolean => {
    const node = nodes[nodeId]!;
    return cars.some((other) => other !== self && !other.parked && !other.gone && Math.hypot(other.x - node.x, other.z - node.z) < 6.2);
  };

  const approachNode = (car: SimCar): Node | null => {
    const edge = edges[car.edge];
    if (!edge) return null;
    const remain = edge.length - car.s;
    if (remain > 18) return null;
    return nodes[car.dir === 1 ? edge.b : edge.a]!;
  };

  const ringBlocked = (car: SimCar): boolean => {
    const node = approachNode(car);
    if (!node) return false;
    const enteringRing = node.edges.some((id) => edges[id]?.ring) && !edges[car.edge]?.ring;
    if (!enteringRing) return false;
    return cars.some((other) => {
      if (other === car || other.parked || !other.ring) return false;
      return Math.hypot(other.x - node.x, other.z - node.z) < 18;
    });
  };

  const step = (dt: number, player: SimPlayer | null) => {
    const order = cars.filter((car) => !car.parked && !car.gone).sort((a, b) => {
      const am = MAIN.has(a.roadType) ? 0 : 1;
      const bm = MAIN.has(b.roadType) ? 0 : 1;
      return am - bm || a.id - b.id;
    });
    for (const car of order) {
      const edge = edges[car.edge];
      if (!edge) continue;
      let target = car.cruise;
      const gap = aheadGap(car);
      if (gap < 22) target = Math.min(target, Math.max(0, (gap - STOP_GAP_M) * 0.55));
      if (gap < STOP_GAP_M + 0.6) target = 0;
      for (const other of cars) {
        if (other === car || other.gone) continue;
        if (Math.hypot(other.x - car.x, other.z - car.z) < (car.length + other.length) * 0.48) target = 0;
      }

      const node = approachNode(car);
      if (node && (junction(node) || node.edges.some((id) => edges[id]?.ring))) {
        const busy = nodeBusy(node.id, car);
        const yieldRing = ringBlocked(car) || cars.some((other) => other !== car && other.ring && Math.hypot(other.x - car.x, other.z - car.z) < 16 && distToRoundabout(car.x, car.z) < ROUNDABOUT_OUTER_R + 12);
        const mainHere = MAIN.has(car.roadType) || car.ring;
        const rival = cars.some((other) => {
          if (other === car || other.parked || other.gone) return false;
          const otherNode = approachNode(other);
          if (!otherNode || otherNode.id !== node.id) return false;
          const otherMain = MAIN.has(other.roadType) || other.ring;
          if (otherMain && !mainHere) return true;
          if (otherMain === mainHere && other.wait > car.wait) return true;
          return false;
        });
        if (busy || yieldRing || rival) {
          car.wait += dt;
          const remain = edge.length - car.s;
          if (remain < 14) target = Math.min(target, Math.max(0, (remain - 8.5) * 0.65));
          if (remain < 9.2) target = 0;
          if (car.wait > WAIT_LIMIT_S && !yieldRing) {
            const playerBlocks = player && playerBlocksLane(car, player, roads);
            if (!playerBlocks) target = Math.max(target, 2.2);
          }
        } else {
          car.wait = 0;
        }
      }

      if (!car.ring && distToRoundabout(car.x, car.z) < ROUNDABOUT_OUTER_R + 8 && cars.some((other) => other !== car && other.ring && Math.hypot(other.x - car.x, other.z - car.z) < 24)) {
        target = 0;
      }

      if (player && playerBlocksLane(car, player, roads)) {
        const dist = Math.hypot(player.x - car.x, player.z - car.z);
        const gapP = dist - car.length * 0.5;
        if (gapP < 16) target = Math.min(target, Math.max(0, (gapP - STOP_GAP_M) * 0.85));
        if (gapP < STOP_GAP_M + 0.3) target = 0;
      }

      let leftRing = false;
      if (edge.ring) car.ring = true;
      if (car.ring || edge.ring) {
        car.ringTravel += Math.max(car.speed, 6) * dt;
        const toExit = Math.abs(wrapPi(car.exitAngle - car.ringAngle));
        const lap = car.ringTravel / (Math.PI * 2 * ROUNDABOUT_LANE_R);
        if (car.ringTravel > 24 || lap > 0.5 || ((toExit < 0.28 || lap > 0.4) && edge.length - car.s < 8)) {
          const exits = nextChoices(car).filter((choice) => !choice.edge.ring);
          const fallback = liveEdges().filter((item) => !item.ring);
          const picked = exits[0]?.edge ?? fallback[0];
          if (picked) {
            car.edge = picked.id;
            car.dir = exits[0]?.dir ?? 1;
            car.s = Math.min(4, picked.length * 0.3);
            for (let s = 2; s < picked.length - 1; s += 2) {
              const pose = pointAt(picked, s, car.dir);
              if (distToRoundabout(pose.x, pose.z) > ROUNDABOUT_OUTER_R + 2) {
                car.s = s;
                break;
              }
            }
            car.ring = false;
            car.ringTravel = 0;
            leftRing = true;
          }
        }
      }

      const accel = target > car.speed ? 2.4 : 8.2;
      if (car.speed < target) car.speed = Math.min(target, car.speed + accel * dt);
      else car.speed = Math.max(target, car.speed - accel * dt);
      if (car.speed < 0.05) car.speed = 0;

      const prevS = car.s;
      const prevEdge = car.edge;
      const prevDir = car.dir;
      car.s += car.speed * dt;
      if (!leftRing && car.s >= edge.length - 0.15) {
        const endNode = nodes[car.dir === 1 ? edge.b : edge.a]!;
        const continued = chooseNext(car);
        if (!continued) {
          const farFromPlayer = !player || Math.hypot(car.x - player.x, car.z - player.z) > PLAYER_SIGHT_M;
          const outside = distToRoundabout(endNode.x, endNode.z) > CORE_SIGHT_M;
          if (farFromPlayer && outside) respawn(car, player);
          else {
            car.s = edge.length - 0.2;
            car.speed = 0;
          }
        }
      }
      syncCar(car);
      if (distToRoundabout(car.x, car.z) < ROUNDABOUT_OUTER_R + 0.6 && distToRoundabout(car.x, car.z) > 7.2) {
        car.ringTravel += Math.max(car.speed, 4) * dt;
        if (car.ringTravel > 30) {
          const exit = liveEdges().find((item) => !item.ring && item.length > 12);
          if (exit) {
            car.edge = exit.id;
            car.dir = 1;
            car.s = Math.min(exit.length - 2, 8);
            for (let s = 4; s < exit.length - 1; s += 2) {
              const pose = pointAt(exit, s, 1);
              if (distToRoundabout(pose.x, pose.z) > ROUNDABOUT_OUTER_R + 3) {
                car.s = s;
                break;
              }
            }
            car.ring = false;
            car.ringTravel = 0;
            syncCar(car);
          }
        }
      } else if (!car.ring) {
        car.ringTravel = 0;
      }
      const hit = cars.some((other) => {
        if (other === car || other.gone) return false;
        const dist = Math.hypot(other.x - car.x, other.z - car.z);
        if (dist >= Math.max(5.3, (car.length + other.length) * 0.5)) return false;
        const ahead = (other.x - car.x) * -Math.sin(car.yaw) + (other.z - car.z) * -Math.cos(car.yaw);
        if (ahead <= 0.2 && dist > 3.2) return false;
        return true;
      });
      if (hit) {
        car.s = Math.max(0, prevS - 1.5);
        car.edge = prevEdge;
        car.dir = prevDir;
        car.speed = 0;
        car.wait += dt;
        syncCar(car);
      }
      car.stand = car.speed < 0.15 ? car.stand + dt : 0;
      if (car.stand > 10 && !player) respawn(car, player);
    }

    for (const bike of cyclists) {
      const edge = edges[bike.edge];
      if (!edge) continue;
      bike.s += bike.speed * dt;
      if (bike.s >= edge.length - 0.2) {
        const nodeId = bike.dir === 1 ? edge.b : edge.a;
        const next = nodes[nodeId]!.edges
          .map((id) => edges[id]!)
          .filter((item) => item.length > 0 && item.cycle && item.id !== edge.id);
        const pick = next[Math.floor(rand() * Math.max(1, next.length))];
        if (pick) {
          bike.edge = pick.id;
          bike.dir = pick.a === nodeId ? 1 : -1;
          bike.s = 0.4;
        } else {
          bike.s = edge.length - 0.3;
        }
      }
      const pose = pointAt(edges[bike.edge]!, bike.s, bike.dir);
      const right = rightOf(pose.yaw);
      const off = edges[bike.edge]!.ring ? 1.5 : Math.max(0.4, edges[bike.edge]!.half - 0.7);
      bike.x = pose.x + right.x * off;
      bike.z = pose.z + right.z * off;
      bike.yaw = pose.yaw;
    }
  };

  for (const car of cars) if (!car.parked) syncCar(car);
  step(0.05, null);

  return {
    cars,
    cyclists,
    step,
    onCarriageway(x, z) {
      if (distToRoundabout(x, z) > 7.1 && distToRoundabout(x, z) < ROUNDABOUT_OUTER_R + 0.8) return true;
      for (const edge of liveEdges()) {
        for (let i = 1; i < edge.pts.length; i++) {
          const a = edge.pts[i - 1]!;
          const b = edge.pts[i]!;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
          const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
          if (d <= edge.half + 0.35) return true;
        }
      }
      return false;
    },
    place(car, x, z, yaw, speed) {
      car.x = x;
      car.z = z;
      car.yaw = yaw;
      car.speed = speed;
      let best = { edge: car.edge, dir: car.dir, s: car.s, d: Infinity };
      for (const edge of liveEdges()) {
        if (edge.ring) continue;
        for (const dir of [1, -1] as const) {
          for (let s = 0; s <= edge.length; s += 2) {
            const pose = pointAt(edge, s, dir);
            const d = Math.hypot(pose.x - x, pose.z - z);
            if (d < best.d) best = { edge: edge.id, dir, s, d };
          }
        }
      }
      car.edge = best.edge;
      car.dir = best.dir;
      car.s = best.s;
      car.speed = speed;
      syncCar(car);
      car.speed = speed;
    },
    placeOnRing(car, angle, speed) {
      const x = ROUNDABOUT_ISLAND.x + Math.cos(angle) * ROUNDABOUT_LANE_R;
      const z = ROUNDABOUT_ISLAND.z + Math.sin(angle) * ROUNDABOUT_LANE_R;
      const next = angle - 0.08;
      const yaw = yawOf(
        ROUNDABOUT_ISLAND.x + Math.cos(next) * ROUNDABOUT_LANE_R - x,
        ROUNDABOUT_ISLAND.z + Math.sin(next) * ROUNDABOUT_LANE_R - z,
      );
      let best = { edge: car.edge, s: 0, d: Infinity };
      for (const edge of liveEdges()) {
        if (!edge.ring) continue;
        for (let s = 0; s <= edge.length; s += 0.5) {
          const pose = pointAt(edge, s, 1);
          const d = Math.hypot(pose.x - x, pose.z - z);
          if (d < best.d) best = { edge: edge.id, s, d };
        }
      }
      car.edge = best.edge;
      car.dir = 1;
      car.s = best.s;
      car.ring = true;
      car.ringTravel = 0;
      car.x = x;
      car.z = z;
      car.yaw = yaw;
      car.speed = speed;
      car.ringAngle = angle;
    },
    roundaboutEntries() {
      const out: { angle: number; x: number; z: number; yaw: number }[] = [];
      for (const node of nodes) {
        if (!node.edges.some((id) => edges[id]?.ring)) continue;
        if (!node.edges.some((id) => edges[id] && !edges[id]!.ring && edges[id]!.length > 0)) continue;
        const angle = Math.atan2(node.z - ROUNDABOUT_ISLAND.z, node.x - ROUNDABOUT_ISLAND.x);
        const x = ROUNDABOUT_ISLAND.x + Math.cos(angle) * (ROUNDABOUT_OUTER_R + 1.2);
        const z = ROUNDABOUT_ISLAND.z + Math.sin(angle) * (ROUNDABOUT_OUTER_R + 1.2);
        const yaw = yawOf(ROUNDABOUT_ISLAND.x - x, ROUNDABOUT_ISLAND.z - z);
        out.push({ angle, x, z, yaw });
      }
      if (!out.length) {
        const angle = 0;
        out.push({
          angle,
          x: ROUNDABOUT_ISLAND.x + ROUNDABOUT_OUTER_R + 1.2,
          z: ROUNDABOUT_ISLAND.z,
          yaw: yawOf(-1, 0),
        });
      }
      return out;
    },
    isJunction(x, z) {
      return nodes.some((node) => junction(node) && Math.hypot(node.x - x, node.z - z) < 8);
    },
    drivingCount() {
      return cars.filter((car) => !car.parked).length;
    },
    parkedCount() {
      return cars.filter((car) => car.parked).length;
    },
  };
}
