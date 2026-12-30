// Bereitet die drei Quaternius-Autos für das Spiel auf.
// Aufruf aus dem Repo-Wurzelverzeichnis: node scripts/bake-cars.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(".");
const sourceDir = resolve(root, "scripts/car-sources");
const outDir = resolve(root, "public/assets/cars");

const MODELS = [
  { file: "NormalCar2", out: "normal-car-2.glb", length: 4.3 },
  { file: "NormalCar1", out: "normal-car-1.glb", length: 4.3 },
  { file: "SUV", out: "suv.glb", length: 4.4 },
];

const REST_COLOR = {
  Windows: [0.16, 0.24, 0.32],
  Black: [0.04, 0.04, 0.045],
  Grey: [0.42, 0.43, 0.45],
  Headlights: [0.86, 0.82, 0.68],
  TailLights: [0.28, 0.05, 0.05],
  "Material.007": [0.55, 0.56, 0.58],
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

function transformPoint(p, scale, stretch, shift) {
  return [p[0] * scale + shift[0], p[1] * scale + shift[1], p[2] * scale * stretch + shift[2]];
}

function bakeModel(spec) {
  const parsed = parseObj(readFileSync(resolve(sourceDir, `${spec.file}.obj`), "utf8"));
  // Quelle zeigt mit der Front nach +z. Für das Spiel nach -z drehen.
  const rotated = parsed.positions.map((p) => [-p[0], p[1], -p[2]]);
  const bodyPoints = [];
  const allPoints = [];
  for (const group of parsed.groups) {
    for (const face of group.faces) {
      for (const index of face) {
        allPoints.push(rotated[index]);
        if (!isWheel(group.name)) bodyPoints.push(rotated[index]);
      }
    }
  }
  const body = boundsOf(bodyPoints);
  const whole = boundsOf(allPoints);
  const width = whole.max[0] - whole.min[0];
  const scale = 1.8 / width;
  const scaledLength = (whole.max[2] - whole.min[2]) * scale;
  const stretch = spec.length / scaledLength;
  const shift = [
    -(whole.min[0] + whole.max[0]) * 0.5 * scale,
    -whole.min[1] * scale,
    -(whole.min[2] + whole.max[2]) * 0.5 * scale * stretch,
  ];

  const paint = emptyMesh("paint");
  const rest = emptyMesh("rest");
  const brake = emptyMesh("brake");
  const wheelGroups = [];
  for (const group of parsed.groups) {
    if (isWheel(group.name)) {
      wheelGroups.push(group);
      continue;
    }
    const paintLike = !REST_COLOR[group.material] && group.material !== "TailLights";
    const target = group.material === "TailLights" ? brake : paintLike ? paint : rest;
    const color = target === paint ? [1, 1, 1] : target === brake ? [0.45, 0.04, 0.04] : REST_COLOR[group.material] ?? [0.5, 0.5, 0.5];
    for (const face of group.faces) {
      const pts = face.map((index) => transformPoint(rotated[index], scale, stretch, shift));
      addTri(target, pts[0], pts[1], pts[2], color);
    }
  }

  const wheelPoints = [];
  const front = wheelGroups.find((group) => /FrontLeft/i.test(group.name)) ?? wheelGroups[0];
  for (const face of front.faces) for (const index of face) wheelPoints.push(rotated[index]);
  const wheelBox = boundsOf(wheelPoints);
  const wheelCenter = [
    (wheelBox.min[0] + wheelBox.max[0]) * 0.5,
    (wheelBox.min[1] + wheelBox.max[1]) * 0.5,
    (wheelBox.min[2] + wheelBox.max[2]) * 0.5,
  ];
  const wheelRadius = ((wheelBox.max[1] - wheelBox.min[1]) * 0.5) * scale;
  const wheelWidth = (wheelBox.max[0] - wheelBox.min[0]) * scale;

  const centers = wheelGroups.map((group) => {
    const pts = [];
    for (const face of group.faces) for (const index of face) pts.push(rotated[index]);
    const box = boundsOf(pts);
    const c = transformPoint(
      [(box.min[0] + box.max[0]) * 0.5, (box.min[1] + box.max[1]) * 0.5, (box.min[2] + box.max[2]) * 0.5],
      scale,
      stretch,
      shift,
    );
    return c;
  });
  const axle = Math.max(...centers.map((c) => Math.abs(c[2])));
  const halfTrack = Math.max(...centers.map((c) => Math.abs(c[0])));
  const height = (whole.max[1] - whole.min[1]) * scale;
  const length = spec.length;
  const bakedWidth = width * scale;

  return {
    paint,
    rest,
    brake,
    wheelSource: { group: front, rotated, wheelCenter, scale },
    spec: {
      length: round(length),
      width: round(bakedWidth),
      height: round(height),
      wheelRadius: round(wheelRadius),
      wheelWidth: round(wheelWidth),
      axle: round(axle),
      halfTrack: round(halfTrack),
    },
  };
}

function bakeWheel(source) {
  const mesh = emptyMesh("wheel");
  const { group, rotated, wheelCenter, scale } = source;
  for (const face of group.faces) {
    const pts = face.map((index) => {
      const p = rotated[index];
      return [(p[0] - wheelCenter[0]) * scale, (p[1] - wheelCenter[1]) * scale, (p[2] - wheelCenter[2]) * scale];
    });
    const radius = Math.hypot(pts[0][1], pts[0][2]);
    const color = radius > 0.22 ? [0.08, 0.08, 0.09] : [0.78, 0.79, 0.8];
    addTri(mesh, pts[0], pts[1], pts[2], color);
  }
  // Felge über den Abstand zur Achse einfärben, Reifen bleiben dunkel.
  const box = boundsOf(
    Array.from({ length: mesh.positions.length / 3 }, (_, i) => [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]]),
  );
  const outer = Math.max(Math.abs(box.min[1]), Math.abs(box.max[1]), Math.abs(box.min[2]), Math.abs(box.max[2]));
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    const radius = Math.hypot(mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]);
    const rim = radius < outer * 0.62;
    mesh.colors[i * 3] = rim ? 0.78 : 0.07;
    mesh.colors[i * 3 + 1] = rim ? 0.79 : 0.07;
    mesh.colors[i * 3 + 2] = rim ? 0.8 : 0.08;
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
console.log("wheel tris", wheelMesh.positions.length / 9);
