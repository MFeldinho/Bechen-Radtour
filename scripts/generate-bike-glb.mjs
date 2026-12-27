import fs from "node:fs";
import path from "node:path";

function emptyMesh() {
  return { positions: [], indices: [] };
}

function addMesh(target, mesh, translation = [0, 0, 0]) {
  const base = target.positions.length / 3;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    target.positions.push(
      mesh.positions[i] + translation[0],
      mesh.positions[i + 1] + translation[1],
      mesh.positions[i + 2] + translation[2],
    );
  }
  for (const index of mesh.indices) {
    target.indices.push(index + base);
  }
}

function boxMesh(sx, sy, sz) {
  const x = sx / 2;
  const y = sy / 2;
  const z = sz / 2;
  return {
    positions: [
      -x, -y, -z, x, -y, -z, x, y, -z, -x, y, -z,
      -x, -y, z, x, -y, z, x, y, z, -x, y, z,
    ],
    indices: [
      0, 1, 2, 0, 2, 3,
      4, 6, 5, 4, 7, 6,
      0, 4, 5, 0, 5, 1,
      3, 2, 6, 3, 6, 7,
      0, 3, 7, 0, 7, 4,
      1, 5, 6, 1, 6, 2,
    ],
  };
}

function sphereMesh(radius, stacks = 8, slices = 12) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= stacks; i++) {
    const v = i / stacks;
    const phi = v * Math.PI;
    for (let j = 0; j <= slices; j++) {
      const u = j / slices;
      const theta = u * Math.PI * 2;
      positions.push(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta),
      );
    }
  }
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const a = i * (slices + 1) + j;
      const b = a + slices + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { positions, indices };
}

function cylinderBetween(a, b, radius, segments = 10) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;
  let px = 0;
  let py = 1;
  let pz = 0;
  if (Math.abs(uy) > 0.9) {
    px = 1;
    py = 0;
  }
  let sx = uy * pz - uz * py;
  let sy = uz * px - ux * pz;
  let sz = ux * py - uy * px;
  const sl = Math.hypot(sx, sy, sz) || 1;
  sx /= sl;
  sy /= sl;
  sz /= sl;
  const tx = uy * sz - uz * sy;
  const ty = uz * sx - ux * sz;
  const tz = ux * sy - uy * sx;

  const positions = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const ang = (i / segments) * Math.PI * 2;
    const cx = Math.cos(ang) * radius;
    const cy = Math.sin(ang) * radius;
    const ox = sx * cx + tx * cy;
    const oy = sy * cx + ty * cy;
    const oz = sz * cx + tz * cy;
    positions.push(a[0] + ox, a[1] + oy, a[2] + oz);
    positions.push(b[0] + ox, b[1] + oy, b[2] + oz);
  }
  for (let i = 0; i < segments; i++) {
    const i0 = i * 2;
    indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
  }
  return { positions, indices };
}

function torusYZ(radius, tube, radial = 20, tubular = 10) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= radial; i++) {
    const u = (i / radial) * Math.PI * 2;
    for (let j = 0; j <= tubular; j++) {
      const v = (j / tubular) * Math.PI * 2;
      const cx = Math.cos(v) * tube;
      const cy = (radius + Math.sin(v) * tube) * Math.cos(u);
      const cz = (radius + Math.sin(v) * tube) * Math.sin(u);
      positions.push(cx, cy, cz);
    }
  }
  for (let i = 0; i < radial; i++) {
    for (let j = 0; j < tubular; j++) {
      const a = i * (tubular + 1) + j;
      const b = a + tubular + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { positions, indices };
}

function wheelMesh() {
  const mesh = emptyMesh();
  addMesh(mesh, torusYZ(0.33, 0.035));
  addMesh(mesh, torusYZ(0.27, 0.012));
  addMesh(mesh, cylinderBetween([-0.04, 0, 0], [0.04, 0, 0], 0.035, 10));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addMesh(
      mesh,
      cylinderBetween(
        [0, 0, 0],
        [0, Math.cos(a) * 0.27, Math.sin(a) * 0.27],
        0.006,
        5,
      ),
    );
  }
  return mesh;
}

function wingMesh(side) {
  const mesh = emptyMesh();
  const span = 1.15;
  const root = 0.18;
  const tip = 0.08;
  const x0 = side * 0.22;
  const x1 = side * (0.22 + span);
  const y = 1.12;
  const zLead = 0.18;
  const positions = [
    x0, y, zLead,
    x0, y, zLead - 0.42,
    x1, y + 0.04, zLead - 0.08,
    x1, y + 0.04, zLead - 0.08 - tip,
    x0, y + 0.03, zLead,
    x0, y + 0.03, zLead - 0.42,
    x1, y + 0.07, zLead - 0.08,
    x1, y + 0.07, zLead - 0.08 - tip,
  ];
  const indices = [
    0, 1, 2, 1, 3, 2,
    4, 6, 5, 5, 6, 7,
    0, 4, 1, 1, 4, 5,
    2, 3, 6, 3, 7, 6,
    0, 2, 4, 2, 6, 4,
    1, 5, 3, 3, 5, 7,
  ];
  mesh.positions.push(...positions);
  mesh.indices.push(...indices);
  return mesh;
}

function writeGlb(parts, dest) {
  const buffers = [];
  let offset = 0;
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  const materials = [];
  const align4 = (n) => (n + 3) & ~3;

  for (const part of parts) {
    const arcgisPositions = [];
    for (let i = 0; i < part.mesh.positions.length; i += 3) {
      // Y-up / +Z vorne → ArcGIS: X rechts, Y vorne, Z oben
      arcgisPositions.push(part.mesh.positions[i], part.mesh.positions[i + 2], part.mesh.positions[i + 1]);
    }
    const flipped = [];
    for (let i = 0; i < part.mesh.indices.length; i += 3) {
      flipped.push(part.mesh.indices[i], part.mesh.indices[i + 2], part.mesh.indices[i + 1]);
    }
    const pos = new Float32Array(arcgisPositions);
    const idx = flipped.length > 65535 ? new Uint32Array(flipped) : new Uint16Array(flipped);
    const posBytes = Buffer.from(pos.buffer);
    const idxBytes = Buffer.from(idx.buffer);

    const posOffset = offset;
    buffers.push(posBytes);
    offset += posBytes.length;
    let pad = align4(offset) - offset;
    if (pad) {
      buffers.push(Buffer.alloc(pad));
      offset += pad;
    }
    const idxOffset = offset;
    buffers.push(idxBytes);
    offset += idxBytes.length;
    pad = align4(offset) - offset;
    if (pad) {
      buffers.push(Buffer.alloc(pad));
      offset += pad;
    }

    const posView = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: posOffset, byteLength: posBytes.length, target: 34962 });
    const idxView = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: idxOffset, byteLength: idxBytes.length, target: 34963 });

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arcgisPositions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], arcgisPositions[i + k]);
        max[k] = Math.max(max[k], arcgisPositions[i + k]);
      }
    }

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: pos.length / 3,
      type: "VEC3",
      min,
      max,
    });
    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: idx instanceof Uint32Array ? 5125 : 5123,
      count: idx.length,
      type: "SCALAR",
    });

    materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: part.color,
        metallicFactor: part.metal ?? 0.08,
        roughnessFactor: 0.55,
      },
      doubleSided: true,
    });
    meshes.push({
      primitives: [{ attributes: { POSITION: posAcc }, indices: idxAcc, material: materials.length - 1 }],
    });
    nodes.push({ name: part.name, mesh: meshes.length - 1, translation: part.translation ?? [0, 0, 0] });
  }

  nodes.push({ name: "root", children: parts.map((_, i) => i) });
  const bin = Buffer.concat(buffers);
  const json = {
    asset: { version: "2.0", generator: "bechen-radtour" },
    scene: 0,
    scenes: [{ nodes: [nodes.length - 1] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(json));
  const jsonPad = align4(jsonBuf.length) - jsonBuf.length;
  if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  const binHeader = 20 + jsonBuf.length;
  out.writeUInt32LE(bin.length, binHeader);
  out.writeUInt32LE(0x004e4942, binHeader + 4);
  bin.copy(out, binHeader + 8);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, out);
  console.log("wrote", dest, out.length);
}

function bikeBody() {
  const frame = emptyMesh();
  const metal = emptyMesh();
  const dark = emptyMesh();
  const tubes = [
    [[0, 0.34, -0.52], [0, 0.92, -0.28], 0.022],
    [[0, 0.34, -0.52], [0, 0.38, 0.42], 0.02],
    [[0, 0.92, -0.28], [0, 0.98, 0.38], 0.02],
    [[0, 0.38, 0.42], [0, 0.98, 0.38], 0.02],
    [[0, 0.98, 0.38], [0, 0.34, 0.58], 0.018],
    [[-0.05, 0.34, 0.58], [0.05, 0.34, 0.58], 0.016],
    [[0, 0.92, -0.28], [0, 1.08, -0.32], 0.016],
  ];
  for (const [a, b, r] of tubes) addMesh(frame, cylinderBetween(a, b, r, 8));

  addMesh(metal, cylinderBetween([-0.28, 1.02, 0.40], [0.28, 1.02, 0.40], 0.014, 8));
  addMesh(metal, cylinderBetween([-0.28, 1.02, 0.40], [-0.30, 0.96, 0.34], 0.013, 8));
  addMesh(metal, cylinderBetween([0.28, 1.02, 0.40], [0.30, 0.96, 0.34], 0.013, 8));
  addMesh(dark, boxMesh(0.22, 0.05, 0.28), [0, 1.10, -0.34]);
  addMesh(dark, boxMesh(0.28, 0.03, 0.22), [0, 0.78, -0.58]);
  addMesh(dark, cylinderBetween([-0.12, 0.78, -0.50], [-0.12, 0.78, -0.68], 0.01, 6));
  addMesh(dark, cylinderBetween([0.12, 0.78, -0.50], [0.12, 0.78, -0.68], 0.01, 6));
  addMesh(metal, cylinderBetween([-0.08, 0.34, -0.52], [-0.16, 0.22, -0.52], 0.012, 6));
  addMesh(metal, cylinderBetween([0.08, 0.34, -0.52], [0.16, 0.46, -0.52], 0.012, 6));
  addMesh(dark, boxMesh(0.08, 0.02, 0.12), [-0.16, 0.20, -0.52]);
  addMesh(dark, boxMesh(0.08, 0.02, 0.12), [0.16, 0.48, -0.52]);

  const rider = emptyMesh();
  const skin = emptyMesh();
  const cloth = emptyMesh();
  addMesh(cloth, boxMesh(0.28, 0.38, 0.18), [0, 1.28, -0.18]);
  addMesh(skin, sphereMesh(0.11, 8, 12), [0, 1.56, -0.12]);
  addMesh(rider, sphereMesh(0.13, 8, 12), [0, 1.64, -0.12]);
  addMesh(rider, boxMesh(0.26, 0.04, 0.16), [0, 1.58, -0.02]);
  addMesh(cloth, cylinderBetween([-0.12, 1.40, -0.14], [-0.28, 1.08, 0.34], 0.035, 8));
  addMesh(cloth, cylinderBetween([0.12, 1.40, -0.14], [0.28, 1.08, 0.34], 0.035, 8));
  addMesh(skin, sphereMesh(0.035, 6, 8), [-0.30, 0.98, 0.36]);
  addMesh(skin, sphereMesh(0.035, 6, 8), [0.30, 0.98, 0.36]);
  addMesh(cloth, cylinderBetween([-0.08, 1.10, -0.22], [-0.16, 0.28, -0.50], 0.045, 8));
  addMesh(cloth, cylinderBetween([0.08, 1.10, -0.22], [0.16, 0.52, -0.48], 0.045, 8));
  addMesh(dark, boxMesh(0.08, 0.05, 0.16), [-0.16, 0.22, -0.50]);
  addMesh(dark, boxMesh(0.08, 0.05, 0.16), [0.16, 0.46, -0.48]);

  return [
    { name: "rahmen", mesh: frame, color: [0.78, 0.12, 0.18, 1], metal: 0.35 },
    { name: "lenker", mesh: metal, color: [0.75, 0.76, 0.78, 1], metal: 0.7 },
    { name: "anbauteile", mesh: dark, color: [0.08, 0.08, 0.09, 1] },
    { name: "ruecklicht", mesh: boxMesh(0.08, 0.05, 0.03), color: [0.85, 0.08, 0.08, 1], translation: [0, 0.80, -0.70] },
    { name: "trikot", mesh: cloth, color: [0.12, 0.38, 0.78, 1] },
    { name: "haut", mesh: skin, color: [0.93, 0.76, 0.62, 1] },
    { name: "helm", mesh: rider, color: [0.95, 0.82, 0.22, 1] },
  ];
}

writeGlb(bikeBody(), path.resolve("public/models/fahrrad.glb"));
writeGlb(
  [
    ...bikeBody(),
    { name: "fluegelL", mesh: wingMesh(-1), color: [0.55, 0.86, 0.95, 1] },
    { name: "fluegelR", mesh: wingMesh(1), color: [0.55, 0.86, 0.95, 1] },
  ],
  path.resolve("public/models/fahrrad-flug.glb"),
);
writeGlb(
  [
    { name: "reifen", mesh: torusYZ(0.33, 0.035), color: [0.07, 0.07, 0.07, 1] },
    { name: "felge", mesh: torusYZ(0.27, 0.012), color: [0.72, 0.73, 0.75, 1], metal: 0.8 },
    { name: "speichen", mesh: wheelMesh(), color: [0.55, 0.56, 0.58, 1], metal: 0.6 },
  ],
  path.resolve("public/models/rad.glb"),
);
