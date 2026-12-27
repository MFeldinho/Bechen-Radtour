import * as THREE from "three";
import type { RoadFeature } from "../game/worldData";
import { MeshAccum } from "./geom";
import { pbr, type WorldTextures } from "./textures";

type RoadClass = "asphalt" | "cobble" | "gravel";

function classify(road: RoadFeature): RoadClass {
  const surface = road.surface ?? "";
  if (["gravel", "fine_gravel", "dirt", "ground", "unpaved", "earth", "grass", "compacted", "pebblestone"].includes(surface)) {
    return "gravel";
  }
  if (["paving_stones", "cobblestone"].includes(surface)) {
    return "cobble";
  }
  if (["track", "path", "footway", "steps", "bridleway"].includes(road.type)) {
    return "gravel";
  }
  if (["service", "pedestrian", "platform"].includes(road.type) && surface !== "asphalt") {
    return "cobble";
  }
  return "asphalt";
}

function roadWidth(road: RoadFeature): number {
  switch (road.type) {
    case "primary":
    case "primary_link":
      return 7.2;
    case "secondary":
      return 6.4;
    case "tertiary":
      return 5.6;
    case "residential":
    case "unclassified":
    case "living_street":
      return 5.1;
    case "service":
      return 3.4;
    case "cycleway":
      return 2.4;
    case "track":
      return 2.6;
    default:
      return 1.7;
  }
}

function densify(pts: [number, number][], step = 6): [number, number][] {
  if (pts.length < 2) return pts;
  const out: [number, number][] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(dist / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function addRibbon(
  accum: MeshAccum,
  pts: [number, number][],
  width: number,
  sample: (x: number, z: number) => number,
  lift: number,
): void {
  const line = densify(pts);
  if (line.length < 2) return;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * (width * 0.5);
    const nz = (dx / len) * (width * 0.5);
    const y0 = sample(a[0], a[1]) + lift;
    const y1 = sample(b[0], b[1]) + lift;
    accum.addQuad(
      a[0] + nx,
      y0,
      a[1] + nz,
      a[0] - nx,
      y0,
      a[1] - nz,
      b[0] - nx,
      y1,
      b[1] - nz,
      b[0] + nx,
      y1,
      b[1] + nz,
      1,
      len / 6,
    );
  }
}

function addEdgeLines(
  accum: MeshAccum,
  pts: [number, number][],
  width: number,
  sample: (x: number, z: number) => number,
): void {
  const line = densify(pts, 5);
  const inset = width * 0.42;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const ox = (-dz / len) * inset * sign;
      const oz = (dx / len) * inset * sign;
      const px = (-dz / len) * 0.09 * sign;
      const pz = (dx / len) * 0.09 * sign;
      const y0 = sample(a[0], a[1]) + 0.16;
      const y1 = sample(b[0], b[1]) + 0.16;
      accum.addQuad(
        a[0] + ox + px,
        y0,
        a[1] + oz + pz,
        a[0] + ox - px,
        y0,
        a[1] + oz - pz,
        b[0] + ox - px,
        y1,
        b[1] + oz - pz,
        b[0] + ox + px,
        y1,
        b[1] + oz + pz,
        1,
        1,
      );
    }
  }
}

function toGeometry(accum: MeshAccum): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(accum.positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(accum.normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(accum.uvs, 2));
  geometry.setIndex(accum.indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createRoads(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
  textures: WorldTextures,
): THREE.Group {
  const asphalt = new MeshAccum();
  const cobble = new MeshAccum();
  const gravel = new MeshAccum();
  const lines = new MeshAccum();
  const lined = new Set(["primary", "primary_link", "secondary", "tertiary", "residential"]);

  for (const road of roads) {
    if (road.pts.length < 2) continue;
    const kind = classify(road);
    const width = roadWidth(road);
    const target = kind === "asphalt" ? asphalt : kind === "cobble" ? cobble : gravel;
    addRibbon(target, road.pts, width, sample, 0.12);
    if (lined.has(road.type) && kind === "asphalt") {
      addEdgeLines(lines, road.pts, width, sample);
    }
  }

  const root = new THREE.Group();
  const add = (accum: MeshAccum, material: THREE.Material) => {
    if (accum.isEmpty()) return;
    const mesh = new THREE.Mesh(toGeometry(accum), material);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  add(
    asphalt,
    pbr(textures.asphalt, { color: 0x9aa0a6, roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  add(
    cobble,
    pbr(textures.cobble, { roughness: 0.84, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  add(
    gravel,
    pbr(textures.gravel, { roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  add(
    lines,
    new THREE.MeshStandardMaterial({
      color: 0xf4f1e8,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  return root;
}

export function roadWidthFor(road: RoadFeature): number {
  return roadWidth(road);
}
