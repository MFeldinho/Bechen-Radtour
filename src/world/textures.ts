import * as THREE from "three";
import { bechenAsset } from "../game/assets";

export interface PbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  tileM: number;
}

export interface WorldTextures {
  asphalt: PbrSet;
  cobble: PbrSet;
  grass: PbrSet;
  forest: PbrSet;
  hdri: THREE.DataTexture;
}

const loader = new THREE.TextureLoader();

function configureMap(texture: THREE.Texture, colorSpace: THREE.ColorSpace, flipY: boolean): THREE.Texture {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = 8;
  texture.flipY = flipY;
  texture.needsUpdate = true;
  return texture;
}

async function loadTexture(path: string, colorSpace: THREE.ColorSpace, flipY = true): Promise<THREE.Texture> {
  const texture = await loader.loadAsync(bechenAsset(path));
  return configureMap(texture, colorSpace, flipY);
}

async function loadPbr(prefix: string, tileM: number, diffuse = `${prefix}_diffuse.webp`): Promise<PbrSet> {
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTexture(`textures/${diffuse}`, THREE.SRGBColorSpace, true),
    loadTexture(`textures/${prefix}_normal.webp`, THREE.NoColorSpace, true),
    loadTexture(`textures/${prefix}_roughness.webp`, THREE.NoColorSpace, true),
  ]);
  return { map, normalMap, roughnessMap, tileM };
}

export async function loadWorldTextures(): Promise<WorldTextures> {
  const { RGBELoader } = await import("three/examples/jsm/loaders/RGBELoader.js");
  const hdriLoader = new RGBELoader();
  const [asphalt, cobble, grass, forest, hdri] = await Promise.all([
    loadPbr("asphalt", 4.04),
    loadPbr("cobblestone", 1.5),
    loadPbr("grass", 2.0, "grass_summer_diffuse.webp"),
    loadPbr("forest", 3.15),
    hdriLoader.loadAsync(bechenAsset("textures/kloofendal_48d_partly_cloudy_puresky_1k.hdr")),
  ]);
  hdri.mapping = THREE.EquirectangularReflectionMapping;
  hdri.wrapS = THREE.RepeatWrapping;
  hdri.wrapT = THREE.ClampToEdgeWrapping;
  hdri.needsUpdate = true;
  return {
    asphalt,
    cobble,
    grass,
    forest,
    hdri,
  };
}

export function pbrMaterial(
  set: PbrSet,
  extras: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  const map = set.map.clone();
  const normalMap = set.normalMap.clone();
  const roughnessMap = set.roughnessMap.clone();
  for (const texture of [map, normalMap, roughnessMap]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
  }
  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap,
    roughness: 1,
    metalness: 0.04,
    envMapIntensity: 0.85,
    ...extras,
  });
}
