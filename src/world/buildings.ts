import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bechenAsset } from "../game/assets";

const WALL_GROUPS = new Set(["walls_plaster_warm", "walls_plaster_cool", "walls_civic"]);

type FacadeKind = "warm" | "cool" | "civic";

function applyWindowLayer(material: THREE.MeshStandardMaterial, kind: FacadeKind): void {
  if (kind === "civic") {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
float uM = vMapUv.x;
float vM = vMapUv.y;
float bay = 3.4;
float fu = fract(uM / bay);
float lower = step(1.6, vM) * (1.0 - step(6.8, vM));
float slit = lower * step(0.46, fu) * step(fu, 0.54) * step(0.22, fract(vM / 2.6)) * step(fract(vM / 2.6), 0.74);
vec3 stone = mix(diffuseColor.rgb, vec3(0.78, 0.72, 0.62), 0.58);
diffuseColor.rgb = mix(stone, vec3(0.12, 0.14, 0.16), slit * 0.7);`,
      );
    };
    material.customProgramCacheKey = () => "bechen-civic-stone";
    return;
  }

  const bay = 2.72;
  const storey = 2.82;
  const tint = kind === "cool" ? "vec3(0.82, 0.80, 0.74)" : "vec3(0.94, 0.86, 0.72)";
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
float uM = vMapUv.x;
float vM = vMapUv.y;
float bay = ${bay.toFixed(2)};
float storey = ${storey.toFixed(2)};
float fu = fract(uM / bay);
float fv = fract(vM / storey);
float storeyIndex = floor(vM / storey);
float bayIndex = floor(uM / bay);
float house = fract(sin(floor(uM * 0.17) * 12.9898 + floor(vM * 0.11) * 78.233) * 43758.5453);
float skip = step(0.86, fract(sin(bayIndex * 12.9898 + storeyIndex * 78.233) * 43758.5453));
float plinth = 1.0 - step(0.42, vM);
float inBand = step(0.24, fv) * step(fv, 0.78) * (1.0 - skip);
float frame = inBand * step(0.26, fu) * step(fu, 0.74);
float glass = inBand * step(0.32, fu) * step(fu, 0.68) * step(0.30, fv) * step(fv, 0.72);
float mullion = glass * (1.0 - step(0.014, abs(fu - 0.5)));
float sill = step(0.26, fu) * step(fu, 0.74) * step(0.20, fv) * step(fv, 0.28) * (1.0 - skip);
float door = (1.0 - step(0.5, storeyIndex)) * step(0.40, fu) * step(fu, 0.60) * step(0.02, fv) * step(fv, 0.74) * step(0.48, fract(bayIndex * 0.41 + house));
float shutter = inBand * (step(fu, 0.32) * step(0.14, fu) + step(0.68, fu) * step(fu, 0.86));
float slateHouse = step(0.40, house);
float fach = (1.0 - slateHouse) * step(0.18, house) * (step(0.88, fu) + step(fu, 0.08) + step(fv, 0.08) + step(0.92, fv));
float eave = step(0.9, fv);
vec3 plaster = mix(vec3(0.97, 0.95, 0.91), vec3(0.90, 0.86, 0.78), step(0.45, house));
vec3 wall = mix(plaster, ${tint}, 0.08);
vec3 slateWall = mix(vec3(0.24, 0.26, 0.28), vec3(0.09, 0.10, 0.11), step(0.78, house));
wall = mix(wall, slateWall, slateHouse);
vec3 frameCol = mix(vec3(0.42, 0.38, 0.32), vec3(0.86, 0.84, 0.78), slateHouse);
vec3 glassCol = vec3(0.08, 0.12, 0.16);
vec3 sillCol = vec3(0.72, 0.68, 0.60);
vec3 stoneCol = vec3(0.42, 0.40, 0.38);
vec3 doorCol = vec3(0.28, 0.18, 0.12);
vec3 shutterCol = vec3(0.14, 0.40, 0.22);
vec3 timberCol = vec3(0.93, 0.91, 0.86);
vec3 slateCol = vec3(0.16, 0.18, 0.20);
diffuseColor.rgb = mix(wall, stoneCol, plinth * 0.72);
diffuseColor.rgb = mix(diffuseColor.rgb, slateCol, eave * 0.42);
diffuseColor.rgb = mix(diffuseColor.rgb, timberCol, fach * 0.88);
diffuseColor.rgb = mix(diffuseColor.rgb, frameCol, frame * 0.7);
diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, glass * 0.92);
diffuseColor.rgb = mix(diffuseColor.rgb, frameCol, mullion * 0.55);
diffuseColor.rgb = mix(diffuseColor.rgb, sillCol, sill * 0.7);
diffuseColor.rgb = mix(diffuseColor.rgb, shutterCol, shutter * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, doorCol, door);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
float fuR = fract(vMapUv.x / ${bay.toFixed(2)});
float fvR = fract(vMapUv.y / ${storey.toFixed(2)});
float glassR = step(0.39, fuR) * step(fuR, 0.61) * step(0.38, fvR) * step(fvR, 0.64);
roughnessFactor = mix(roughnessFactor, 0.16, glassR);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <metalnessmap_fragment>",
      `#include <metalnessmap_fragment>
float fuM = fract(vMapUv.x / ${bay.toFixed(2)});
float fvM = fract(vMapUv.y / ${storey.toFixed(2)});
float glassM = step(0.39, fuM) * step(fuM, 0.61) * step(0.38, fvM) * step(fvM, 0.64);
metalnessFactor = mix(metalnessFactor, 0.22, glassM);`,
    );
  };
  material.customProgramCacheKey = () => `bechen-facade-bergisch-${kind}`;
}

function grainMap(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Fassaden-Canvas fehlt.");
  }
  const image = ctx.createImageData(64, 64);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = 236 + ((i * 17) % 13);
    image.data[i] = n;
    image.data[i + 1] = n;
    image.data[i + 2] = n - 2;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.repeat.set(1, 1);
  texture.needsUpdate = true;
  return texture;
}

function cleanMaterial(color: number, roughness: number, map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.03,
    envMapIntensity: 0.32,
  });
  if (map) material.map = map;
  return material;
}

function ensureFacadeUvs(mesh: THREE.Mesh): void {
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position");
  const nrm = geo.getAttribute("normal");
  if (!pos) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = nrm ? Math.abs(nrm.getX(i)) : 0;
    const ny = nrm ? Math.abs(nrm.getY(i)) : 1;
    const nz = nrm ? Math.abs(nrm.getZ(i)) : 0;
    if (ny > nx && ny > nz) {
      uvs[i * 2] = pos.getX(i);
      uvs[i * 2 + 1] = pos.getZ(i);
    } else if (nx > nz) {
      uvs[i * 2] = pos.getZ(i);
      uvs[i * 2 + 1] = pos.getY(i);
    } else {
      uvs[i * 2] = pos.getX(i);
      uvs[i * 2 + 1] = pos.getY(i);
    }
  }
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
}

function paintMesh(root: THREE.Object3D, grain: THREE.Texture): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const name = node.name || (Array.isArray(node.material) ? "" : node.material.name);
    node.castShadow = false;
    node.receiveShadow = true;
    if (WALL_GROUPS.has(name) || name.startsWith("walls_")) {
      ensureFacadeUvs(node);
      const civic = name === "walls_civic";
      const cool = name === "walls_plaster_cool";
      const kind: FacadeKind = civic ? "civic" : cool ? "cool" : "warm";
      const material = cleanMaterial(civic ? 0xc8c2b6 : cool ? 0xd5d8d6 : 0xf0ebe3, civic ? 0.8 : 0.86, grain);
      applyWindowLayer(material, kind);
      node.material = material;
      return;
    }
    if (name === "roofs_red") {
      node.material = cleanMaterial(0x8d3b32, 0.68, null);
      return;
    }
    if (name === "roofs_slate") {
      node.material = cleanMaterial(0x2c3338, 0.52, null);
      return;
    }
    if (name === "roofs_flat") {
      node.material = cleanMaterial(0x3a4146, 0.74, null);
      return;
    }
    if (name === "foundation") {
      node.material = cleanMaterial(0x8d8478, 0.92, null);
    }
  });
}

function liftChurchBuildings(root: THREE.Object3D, liftAt: (x: number, z: number) => number): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const pos = node.geometry.attributes.position;
    if (!pos) return;
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      const lift = liftAt(pos.getX(i), pos.getZ(i));
      if (lift < 0.01) continue;
      pos.setY(i, pos.getY(i) + lift);
      changed = true;
    }
    if (!changed) return;
    pos.needsUpdate = true;
    node.geometry.computeVertexNormals();
  });
}

export async function loadLod2Buildings(liftAt?: (x: number, z: number) => number): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  const [lod2, foundations] = await Promise.all([
    loader.loadAsync(bechenAsset("bechen-lod2.glb")),
    loader.loadAsync(bechenAsset("bechen-lod2-foundations.glb")),
  ]);
  const root = new THREE.Group();
  root.name = "lod2";
  const grain = grainMap();
  paintMesh(lod2.scene, grain);
  paintMesh(foundations.scene, grain);
  if (liftAt) {
    liftChurchBuildings(lod2.scene, liftAt);
    liftChurchBuildings(foundations.scene, liftAt);
  }
  enableNearbyShadows(lod2.scene);
  enableNearbyShadows(foundations.scene);
  root.add(lod2.scene, foundations.scene);
  return root;
}

function enableNearbyShadows(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const pos = node.geometry.attributes.position;
    if (!pos || pos.count === 0) return;
    let cx = 0;
    let cz = 0;
    const step = Math.max(1, Math.floor(pos.count / 24));
    let n = 0;
    for (let i = 0; i < pos.count; i += step) {
      cx += pos.getX(i);
      cz += pos.getZ(i);
      n += 1;
    }
    const dist = Math.hypot(cx / Math.max(1, n), cz / Math.max(1, n));
    const name = node.name || (Array.isArray(node.material) ? "" : node.material.name);
    node.castShadow = dist < 180 && (WALL_GROUPS.has(name) || name.startsWith("walls_"));
  });
}
