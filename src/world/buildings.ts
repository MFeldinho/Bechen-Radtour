import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bechenAsset } from "../game/assets";
import { pbrMaterial, type WorldTextures } from "./textures";

const WALL_GROUPS = new Set(["walls_plaster_warm", "walls_plaster_cool", "walls_civic"]);

type FacadeKind = "warm" | "cool" | "civic";

function applyWindowLayer(material: THREE.MeshStandardMaterial, kind: FacadeKind): void {
  if (kind === "civic") {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
float uM = vMapUv.x;
float vM = -vMapUv.y;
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
  const tint = kind === "cool" ? "vec3(0.78, 0.77, 0.73)" : "vec3(0.93, 0.89, 0.80)";
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
float uM = vMapUv.x;
float vM = -vMapUv.y;
float bay = ${bay.toFixed(2)};
float storey = ${storey.toFixed(2)};
float fu = fract(uM / bay);
float fv = fract(vM / storey);
float storeyIndex = floor(vM / storey);
float bayIndex = floor(uM / bay);
float skip = step(0.82, fract(sin(bayIndex * 12.9898 + storeyIndex * 78.233) * 43758.5453));
float plinth = 1.0 - step(0.38, vM);
float inBand = step(0.34, fv) * step(fv, 0.68) * (1.0 - skip);
float frame = inBand * step(0.36, fu) * step(fu, 0.64);
float glass = inBand * step(0.39, fu) * step(fu, 0.61) * step(0.38, fv) * step(fv, 0.64);
float mullion = glass * (1.0 - step(0.01, abs(fu - 0.5)));
float sill = step(0.35, fu) * step(fu, 0.65) * step(0.31, fv) * step(fv, 0.345) * (1.0 - skip);
float door = (1.0 - step(0.5, storeyIndex)) * step(0.44, fu) * step(fu, 0.56) * step(0.02, fv) * step(fv, 0.62) * step(0.62, fract(bayIndex * 0.41));
vec3 wall = mix(diffuseColor.rgb, ${tint}, 0.72);
wall *= 1.08;
vec3 frameCol = vec3(0.34, 0.32, 0.29);
vec3 glassCol = vec3(0.10, 0.13, 0.16);
vec3 sillCol = mix(wall, vec3(0.62, 0.58, 0.52), 0.35);
vec3 stoneCol = vec3(0.66, 0.61, 0.54);
vec3 doorCol = vec3(0.36, 0.24, 0.16);
diffuseColor.rgb = mix(wall, stoneCol, plinth * 0.28);
diffuseColor.rgb = mix(diffuseColor.rgb, frameCol, frame * 0.55);
diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, glass * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, frameCol, mullion * 0.45);
diffuseColor.rgb = mix(diffuseColor.rgb, sillCol, sill * 0.4);
diffuseColor.rgb = mix(diffuseColor.rgb, doorCol, door);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
float fuR = fract(vMapUv.x / ${bay.toFixed(2)});
float fvR = fract((-vMapUv.y) / ${storey.toFixed(2)});
float glassR = step(0.39, fuR) * step(fuR, 0.61) * step(0.38, fvR) * step(fvR, 0.64);
roughnessFactor = mix(roughnessFactor, 0.16, glassR);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <metalnessmap_fragment>",
      `#include <metalnessmap_fragment>
float fuM = fract(vMapUv.x / ${bay.toFixed(2)});
float fvM = fract((-vMapUv.y) / ${storey.toFixed(2)});
float glassM = step(0.39, fuM) * step(fuM, 0.61) * step(0.38, fvM) * step(fvM, 0.64);
metalnessFactor = mix(metalnessFactor, 0.22, glassM);`,
    );
  };
  material.customProgramCacheKey = () => `bechen-facade-${kind}`;
}

function paintMesh(root: THREE.Object3D, textures: WorldTextures): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const name = node.name || (Array.isArray(node.material) ? "" : node.material.name);
    node.castShadow = true;
    node.receiveShadow = true;
    if (WALL_GROUPS.has(name) || name.startsWith("walls_")) {
      const civic = name === "walls_civic";
      const cool = name === "walls_plaster_cool";
      const kind: FacadeKind = civic ? "civic" : cool ? "cool" : "warm";
      const material = pbrMaterial(
        textures.plaster,
        {
          color: civic ? 0xe4d6c0 : cool ? 0xd8d4cc : 0xf6f0e4,
          roughness: civic ? 0.8 : 0.84,
          envMapIntensity: 0.38,
        },
        true,
      );
      applyWindowLayer(material, kind);
      node.material = material;
      return;
    }
    if (name === "roofs_red") {
      node.material = pbrMaterial(textures.roofRed, { color: 0xb85a3c, roughness: 0.7 }, true);
      return;
    }
    if (name === "roofs_slate") {
      node.material = pbrMaterial(textures.roofSlate, { color: 0x6a6c70, roughness: 0.58 }, true);
      return;
    }
    if (name === "roofs_flat") {
      node.material = pbrMaterial(textures.roofSlate, { color: 0x5c5e62, roughness: 0.76 }, true);
      return;
    }
    if (name === "foundation") {
      node.material = pbrMaterial(textures.plaster, { color: 0x8a8176, roughness: 0.92 }, true);
    }
  });
}

export async function loadLod2Buildings(textures: WorldTextures): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  const [lod2, foundations] = await Promise.all([
    loader.loadAsync(bechenAsset("bechen-lod2.glb")),
    loader.loadAsync(bechenAsset("bechen-lod2-foundations.glb")),
  ]);
  const root = new THREE.Group();
  root.name = "lod2";
  paintMesh(lod2.scene, textures);
  paintMesh(foundations.scene, textures);
  root.add(lod2.scene, foundations.scene);
  return root;
}
