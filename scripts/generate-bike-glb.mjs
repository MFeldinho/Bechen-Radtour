import fs from "node:fs";
import path from "node:path";

function boxMesh(sx, sy, sz) {
  const x = sx / 2;
  const y = sy / 2;
  const z = sz / 2;
  const positions = [
    -x, -y, -z, x, -y, -z, x, y, -z, -x, y, -z,
    -x, -y, z, x, -y, z, x, y, z, -x, y, z,
  ];
  const indices = [
    0, 1, 2, 0, 2, 3,
    4, 6, 5, 4, 7, 6,
    0, 4, 5, 0, 5, 1,
    3, 2, 6, 3, 6, 7,
    0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2,
  ];
  return { positions, indices };
}

function cylinderX(radius, length, segments = 18) {
  const positions = [];
  const indices = [];
  const half = length / 2;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const cy = Math.cos(a) * radius;
    const cz = Math.sin(a) * radius;
    positions.push(-half, cy, cz, half, cy, cz);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  return { positions, indices };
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
    const pos = new Float32Array(part.mesh.positions);
    const idx = new Uint16Array(part.mesh.indices);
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
    for (let i = 0; i < part.mesh.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], part.mesh.positions[i + k]);
        max[k] = Math.max(max[k], part.mesh.positions[i + k]);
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
      componentType: 5123,
      count: idx.length,
      type: "SCALAR",
    });

    materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: part.color,
        metallicFactor: 0.04,
        roughnessFactor: 0.65,
      },
      doubleSided: true,
    });
    meshes.push({
      primitives: [{ attributes: { POSITION: posAcc }, indices: idxAcc, material: materials.length - 1 }],
    });
    nodes.push({
      name: part.name,
      mesh: meshes.length - 1,
      translation: part.translation,
    });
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

const body = [
  { name: "frame", mesh: boxMesh(0.12, 0.1, 1.2), color: [0.84, 0.15, 0.24, 1], translation: [0, 0.62, 0.05] },
  { name: "seat", mesh: boxMesh(0.2, 0.08, 0.3), color: [0.1, 0.1, 0.1, 1], translation: [0, 0.95, -0.28] },
  { name: "bars", mesh: boxMesh(0.55, 0.08, 0.08), color: [0.15, 0.15, 0.15, 1], translation: [0, 0.98, 0.5] },
  { name: "body", mesh: boxMesh(0.34, 0.55, 0.24), color: [0.12, 0.43, 0.92, 1], translation: [0, 1.22, -0.04] },
  { name: "head", mesh: boxMesh(0.22, 0.22, 0.22), color: [0.95, 0.78, 0.64, 1], translation: [0, 1.58, 0.02] },
  { name: "helmet", mesh: boxMesh(0.26, 0.1, 0.26), color: [0.96, 0.83, 0.37, 1], translation: [0, 1.72, 0.02] },
];

const wings = [
  { name: "wingL", mesh: boxMesh(1.4, 0.05, 0.34), color: [0.48, 0.87, 0.95, 1], translation: [-0.95, 1.15, -0.05] },
  { name: "wingR", mesh: boxMesh(1.4, 0.05, 0.34), color: [0.48, 0.87, 0.95, 1], translation: [0.95, 1.15, -0.05] },
];

writeGlb(body, path.resolve("public/models/fahrrad.glb"));
writeGlb([...body, ...wings], path.resolve("public/models/fahrrad-flug.glb"));
writeGlb(
  [{ name: "wheel", mesh: cylinderX(0.36, 0.09), color: [0.08, 0.08, 0.08, 1], translation: [0, 0, 0] }],
  path.resolve("public/models/rad.glb"),
);
