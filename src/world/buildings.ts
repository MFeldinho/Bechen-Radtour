import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bechenAsset } from "../game/assets";
import { pbrMaterial, type WorldTextures } from "./textures";

const WALL_GROUPS = new Set(["walls_plaster_warm", "walls_plaster_cool", "walls_civic"]);

type FacadeKind = "plaster" | "slate" | "civic";

function applyWindowLayer(material: THREE.MeshStandardMaterial, kind: FacadeKind): void {
  const bay = kind === "civic" ? 3.15 : kind === "slate" ? 2.35 : 2.45;
  const storey = kind === "civic" ? 3.35 : 2.72;
  const frame = kind === "slate" ? "vec3(0.86, 0.84, 0.78)" : "vec3(0.95, 0.94, 0.90)";
  const wallMix =
    kind === "slate"
      ? "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.30, 0.32), 0.18);"
      : kind === "civic"
        ? "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.56, 0.46), 0.22);"
        : "";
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
float plinth = 1.0 - step(0.48, vM);
float inBand = step(0.22, fv) * step(fv, 0.74) * (1.0 - skip);
float frame = inBand * step(0.27, fu) * step(fu, 0.73);
float glass = inBand * step(0.33, fu) * step(fu, 0.67) * step(0.28, fv) * step(fv, 0.68);
float mullion = glass * (1.0 - step(0.018, abs(fu - 0.5)));
float transom = glass * (1.0 - step(0.016, abs(fv - 0.49)));
float sill = step(0.25, fu) * step(fu, 0.75) * step(0.18, fv) * step(fv, 0.23) * (1.0 - skip);
float door = (1.0 - step(0.5, storeyIndex)) * step(0.40, fu) * step(fu, 0.60) * step(0.02, fv) * step(fv, 0.70) * step(0.35, fract(bayIndex * 0.37));
vec3 plaster = diffuseColor.rgb;
${wallMix}
vec3 frameCol = ${frame};
vec3 glassCol = vec3(0.07, 0.12, 0.16);
vec3 sillCol = vec3(0.58, 0.55, 0.50);
vec3 stoneCol = vec3(0.42, 0.40, 0.36);
vec3 doorCol = vec3(0.24, 0.16, 0.11);
diffuseColor.rgb = mix(plaster, stoneCol, plinth * 0.78);
diffuseColor.rgb = mix(diffuseColor.rgb, frameCol, frame * 0.96);
diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, glass);
diffuseColor.rgb = mix(diffuseColor.rgb, frameCol, max(mullion, transom));
diffuseColor.rgb = mix(diffuseColor.rgb, sillCol, sill);
diffuseColor.rgb = mix(diffuseColor.rgb, doorCol, door);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
float fuR = fract(vMapUv.x / ${bay.toFixed(2)});
float fvR = fract((-vMapUv.y) / ${storey.toFixed(2)});
float glassR = step(0.33, fuR) * step(fuR, 0.67) * step(0.28, fvR) * step(fvR, 0.68);
roughnessFactor = mix(roughnessFactor, 0.06, glassR);`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <metalnessmap_fragment>",
      `#include <metalnessmap_fragment>
float fuM = fract(vMapUv.x / ${bay.toFixed(2)});
float fvM = fract((-vMapUv.y) / ${storey.toFixed(2)});
float glassM = step(0.33, fuM) * step(fuM, 0.67) * step(0.28, fvM) * step(fvM, 0.68);
metalnessFactor = mix(metalnessFactor, 0.72, glassM);`,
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
      const slateWall = name === "walls_plaster_cool";
      const kind: FacadeKind = civic ? "civic" : slateWall ? "slate" : "plaster";
      const material = pbrMaterial(
        slateWall ? textures.roofSlate : textures.plaster,
        {
          color: civic ? 0xcbb892 : slateWall ? 0x6f7276 : 0xf3eadc,
          roughness: slateWall ? 0.7 : 0.84,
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
      node.material = pbrMaterial(textures.roofSlate, { color: 0x5c5e62, roughness: 0.58 }, true);
      return;
    }
    if (name === "roofs_flat") {
      node.material = pbrMaterial(textures.roofSlate, { color: 0x4e5154, roughness: 0.76 }, true);
      return;
    }
    if (name === "foundation") {
      node.material = pbrMaterial(textures.plaster, { color: 0x7d756a, roughness: 0.92 }, true);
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
