// Bereitet die drei Quaternius-Autos für das Spiel auf.
// Aufruf aus dem Repo-Wurzelverzeichnis: node scripts/bake-cars.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(".");
const sourceDir = resolve(root, "scripts/car-sources");
const outDir = resolve(root, "public/assets/cars");

const MODELS = [
  { file: "NormalCar2", out: "normal-car-2.glb", length: 4.3, height: 1.45 },
  { file: "NormalCar1", out: "normal-car-1.glb", length: 4.3, height: 1.45 },
  { file: "SUV", out: "suv.glb", length: 4.4, height: 1.65 },
];

const TARGET_WIDTH = 1.82;
const TARGET_WHEEL_DIAMETER = 0.66;

function srgbChannel(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function srgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [srgbChannel(((n >> 16) & 255) / 255), srgbChannel(((n >> 8) & 255) / 255), srgbChannel((n & 255) / 255)];
}

const REST_COLOR = {
  Windows: srgb("#2c3a48"),
  Black: srgb("#0a0a0b"),
  Grey: srgb("#6b6e72"),
  Headlights: srgb("#dbd1ad"),
  TailLights: srgb("#47100f"),
  "Material.007": srgb("#8c8f94"),
};

const WHEEL_COLOR = {
  Black: srgb("#121214"),
  Grey: srgb("#c7c8ca"),
};

function parseObj(text) {
  const positions = [];
  const groups = [];
  let current = { name: "body", material: "Paint", faces: [] };
  const push = () => {
    if (current.faces.length) groups.push(current);
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("v ")) {
      const [, x, y, z] = line.split(/\s+/);
      positions.push([Number(x), Number(y), Number(z)]);
    } else if (line.startsWith("o ") || line.startsWith("g ")) {
      push();
      current = { name: line.slice(2).trim(), material: current.material, faces: [] };
    } else if (line.startsWith("usemtl ")) {
      if (current.faces.length) {
        push();
        current = { name: current.name, material: line.slice(7).trim(), faces: [] };
      } else current.material = line.slice(7).trim();
    } else if (line.startsWith("f ")) {
      const idx = line
        .split(/\s+/)
        .slice(1)
        .map((token) => {
          const n = Number(token.split("/")[0]);
          return n < 0 ? positions.length + n : n - 1;
        });
      for (let i = 1; i + 1 < idx.length; i++) current.faces.push([idx[0], idx[i], idx[i + 1]]);
    }
  }
  push();
  return { positions, groups };
}

function isWheel(name) {
  return /wheel/i.test(name);
}

function boundsOf(points) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  }
  return { min, max };
}

function addTri(mesh, a, b, c, color) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let nx = ab[1] * ac[2] - ab[2] * ac[1];
  let ny = ab[2] * ac[0] - ab[0] * ac[2];
  let nz = ab[0] * ac[1] - ab[1] * ac[0];
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  for (const p of [a, b, c]) {
    mesh.positions.push(p[0], p[1], p[2]);
    mesh.normals.push(nx, ny, nz);
    mesh.colors.push(color[0], color[1], color[2]);
  }
}

function emptyMesh(name) {
  return { name, positions: [], normals: [], colors: [] };
}

function bodyWidthWithoutMirrors(points) {
  const abs = points.map((p) => Math.abs(p[0])).sort((a, b) => a - b);
  const cut = abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.985))] ?? abs[abs.length - 1];
  return cut * 2;
}

function transformPoint(p, scaleX, scaleY, scaleZ, shift) {
  return [p[0] * scaleX + shift[0], p[1] * scaleY + shift[1], p[2] * scaleZ + shift[2]];
}

function groupPoints(groups, rotated) {
  const pts = [];
  for (const group of groups) {
    for (const face of group.faces) for (const index of face) pts.push(rotated[index]);
  }
  return pts;
}

function bakeModel(spec) {
  const parsed = parseObj(readFileSync(resolve(sourceDir, `${spec.file}.obj`), "utf8"));
  const rotated = parsed.positions.map((p) => [-p[0], p[1], -p[2]]);
  const bodyPoints = [];
  const wheelGroups = [];
  for (const group of parsed.groups) {
    if (isWheel(group.name)) wheelGroups.push(group);
    else for (const face of group.faces) for (const index of face) bodyPoints.push(rotated[index]);
  }
  const body = boundsOf(bodyPoints);
  const width = bodyWidthWithoutMirrors(bodyPoints);
  const scale = TARGET_WIDTH / width;
  const scaleZ = spec.length / ((body.max[2] - body.min[2]) * scale);
  const wheelPts = groupPoints(wheelGroups, rotated);
  const wheelBox = boundsOf(wheelPts);
  const sourceRadius = ((wheelBox.max[1] - wheelBox.min[1]) * 0.5) * scale;
  const wheelScale = (TARGET_WHEEL_DIAMETER * 0.5) / sourceRadius;
  const wheelRadius = sourceRadius * wheelScale;

  const centers = [];
  const sides = [
    wheelPts.filter((p) => p[0] < 0 && p[2] < 0),
    wheelPts.filter((p) => p[0] < 0 && p[2] >= 0),
    wheelPts.filter((p) => p[0] >= 0 && p[2] < 0),
    wheelPts.filter((p) => p[0] >= 0 && p[2] >= 0),
  ];
  for (const pts of sides) {
    if (!pts.length) continue;
    const box = boundsOf(pts);
    centers.push({
      x: ((box.min[0] + box.max[0]) * 0.5) * scale,
      y: ((box.min[1] + box.max[1]) * 0.5) * scale,
      z: ((box.min[2] + box.max[2]) * 0.5) * scale * scaleZ,
      front: (box.min[2] + box.max[2]) * 0.5 < 0,
    });
  }
  const frontAxle = Math.abs(centers.filter((c) => c.front).reduce((s, c) => s + c.z, 0) / Math.max(1, centers.filter((c) => c.front).length));
  const rearAxle = Math.abs(centers.filter((c) => !c.front).reduce((s, c) => s + c.z, 0) / Math.max(1, centers.filter((c) => !c.front).length));
  const halfTrack = centers.reduce((s, c) => s + Math.abs(c.x), 0) / Math.max(1, centers.length);
  const axleY = centers.reduce((s, c) => s + c.y, 0) / Math.max(1, centers.length);
  const roof = body.max[1] * scale;
  const scaleY = (spec.height - wheelRadius) / Math.max(0.2, roof - axleY);

  const shift = [
    -((body.min[0] + body.max[0]) * 0.5) * scale,
    wheelRadius - axleY * scaleY,
    -((body.min[2] + body.max[2]) * 0.5) * scale * scaleZ,
  ];

  const paint = emptyMesh("paint");
  const rest = emptyMesh("rest");
  const brake = emptyMesh("brake");
  const platePts = { front: [], rear: [] };
  for (const group of parsed.groups) {
    if (isWheel(group.name)) continue;
    const paintLike = !REST_COLOR[group.material] && group.material !== "TailLights";
    const target = group.material === "TailLights" ? brake : paintLike ? paint : rest;
    const color = target === paint ? [1, 1, 1] : target === brake ? [1, 1, 1] : REST_COLOR[group.material] ?? [0.5, 0.5, 0.5];
    for (const face of group.faces) {
      const pts = face.map((index) => transformPoint(rotated[index], scale, scale * scaleY, scale * scaleZ, shift));
      addTri(target, pts[0], pts[1], pts[2], color);
      if (group.material === "Grey") {
        for (const p of pts) {
          if (Math.abs(p[0]) < 0.42 && p[1] > 0.15 && p[1] < 0.85) {
            if (p[2] < -spec.length * 0.35) platePts.front.push(p);
            if (p[2] > spec.length * 0.35) platePts.rear.push(p);
          }
        }
      }
    }
  }

  const plateOf = (pts, front) => {
    if (!pts.length) return { y: 0.36, z: front ? -spec.length * 0.5 : spec.length * 0.5 };
    const box = boundsOf(pts);
    return {
      y: round((box.min[1] + box.max[1]) * 0.5),
      z: round(front ? box.min[2] : box.max[2]),
    };
  };

  const leftFrontGroups = wheelGroups.filter((group) => /FrontLeft/i.test(group.name));
  const wheelSourceGroups = leftFrontGroups.length ? leftFrontGroups : wheelGroups;
  const leftPts = groupPoints(wheelSourceGroups, rotated);
  const leftBox = boundsOf(leftPts);
  const wheelCenter = [
    (leftBox.min[0] + leftBox.max[0]) * 0.5,
    (leftBox.min[1] + leftBox.max[1]) * 0.5,
    (leftBox.min[2] + leftBox.max[2]) * 0.5,
  ];

  const bakedBody = boundsOf(
    [...paint.positions, ...rest.positions, ...brake.positions].length
      ? Array.from({ length: (paint.positions.length + rest.positions.length + brake.positions.length) / 3 }, (_, i) => {
          const all = paint.positions.concat(rest.positions, brake.positions);
          return [all[i * 3], all[i * 3 + 1], all[i * 3 + 2]];
        })
      : bodyPoints,
  );

  return {
    paint,
    rest,
    brake,
    wheelSource: { groups: wheelSourceGroups, rotated, wheelCenter, scale: scale * wheelScale },
    spec: {
      length: round(spec.length),
      width: round(width * scale),
      height: round(bakedBody.max[1]),
      wheelRadius: round(wheelRadius),
      wheelWidth: round((leftBox.max[0] - leftBox.min[0]) * scale * wheelScale),
      axle: round((frontAxle + rearAxle) * 0.5),
      axleFront: round(frontAxle),
      axleRear: round(rearAxle),
      halfTrack: round(halfTrack),
      plateFront: plateOf(platePts.front, true),
      plateRear: plateOf(platePts.rear, false),
      bodyMinY: round(bakedBody.min[1]),
      bodyMaxY: round(bakedBody.max[1]),
      rawWidth: round(width),
    },
  };
}

function bakeWheel(source) {
  const mesh = emptyMesh("wheel");
  const { groups, rotated, wheelCenter, scale } = source;
  for (const group of groups) {
    const color = WHEEL_COLOR[group.material] ?? WHEEL_COLOR.Black;
    for (const face of group.faces) {
      const pts = face.map((index) => {
        const p = rotated[index];
        return [(p[0] - wheelCenter[0]) * scale, (p[1] - wheelCenter[1]) * scale, (p[2] - wheelCenter[2]) * scale];
      });
      addTri(mesh, pts[0], pts[1], pts[2], color);
    }
  }
  return mesh;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

function align4(n) {
  return (n + 3) & ~3;
}

function writeGlb(path, meshes) {
  const binParts = [];
  let binLength = 0;
  const bufferViews = [];
  const accessors = [];
  const gltfMeshes = [];
  const nodes = [];

  const pushFloats = (values, type) => {
    const bytes = Buffer.alloc(values.length * 4);
    values.forEach((value, i) => bytes.writeFloatLE(value, i * 4));
    const padded = align4(binLength);
    if (padded !== binLength) {
      binParts.push(Buffer.alloc(padded - binLength));
      binLength = padded;
    }
    const viewIndex = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: binLength, byteLength: bytes.length, target: 34962 });
    binParts.push(bytes);
    binLength += bytes.length;
    const count = values.length / (type === "VEC3" ? 3 : 1);
    const accessor = { bufferView: viewIndex, componentType: 5126, count, type };
    if (type === "VEC3") {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], values[i * 3 + k]);
          max[k] = Math.max(max[k], values[i * 3 + k]);
        }
      }
      accessor.min = min;
      accessor.max = max;
    }
    accessors.push(accessor);
    return accessors.length - 1;
  };

  meshes.forEach((mesh, index) => {
    const position = pushFloats(mesh.positions, "VEC3");
    const normal = pushFloats(mesh.normals, "VEC3");
    const color = pushFloats(mesh.colors, "VEC3");
    gltfMeshes.push({
      name: mesh.name,
      primitives: [{ attributes: { POSITION: position, NORMAL: normal, COLOR_0: color }, material: 0 }],
    });
    nodes.push({ name: mesh.name, mesh: index });
  });

  const bin = Buffer.concat(binParts);
  const json = {
    asset: { version: "2.0", generator: "bake-cars" },
    buffers: [{ byteLength: bin.length }],
    bufferViews,
    accessors,
    materials: [{ name: "vertex", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.15, roughnessFactor: 0.45 } }],
    meshes: gltfMeshes,
    nodes,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    scene: 0,
  };
  let jsonText = JSON.stringify(json);
  while (jsonText.length % 4) jsonText += " ";
  const jsonBuf = Buffer.from(jsonText);
  const binPad = align4(bin.length) - bin.length;
  const binBuf = binPad ? Buffer.concat([bin, Buffer.alloc(binPad)]) : bin;
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  const binHeader = 20 + jsonBuf.length;
  out.writeUInt32LE(binBuf.length, binHeader);
  out.writeUInt32LE(0x004e4942, binHeader + 4);
  binBuf.copy(out, binHeader + 8);
  writeFileSync(path, out);
}

mkdirSync(outDir, { recursive: true });
const specs = [];
let wheelMesh = null;
for (const model of MODELS) {
  const baked = bakeModel(model);
  writeGlb(resolve(outDir, model.out), [baked.paint, baked.rest, baked.brake]);
  specs.push({ file: model.out, ...baked.spec });
  if (!wheelMesh) wheelMesh = bakeWheel(baked.wheelSource);
  const tris = (baked.paint.positions.length + baked.rest.positions.length + baked.brake.positions.length) / 9;
  console.log(model.out, "tris", tris, baked.spec);
}
writeGlb(resolve(outDir, "wheel.glb"), [wheelMesh]);
writeFileSync(resolve(outDir, "specs.json"), JSON.stringify(specs, null, 2));
const wheelBox = boundsOf(
  Array.from({ length: wheelMesh.positions.length / 3 }, (_, i) => [wheelMesh.positions[i * 3], wheelMesh.positions[i * 3 + 1], wheelMesh.positions[i * 3 + 2]]),
);
console.log("wheel tris", wheelMesh.positions.length / 9, "diameter", wheelBox.max[1] - wheelBox.min[1], "x", wheelBox.min[0], wheelBox.max[0]);
