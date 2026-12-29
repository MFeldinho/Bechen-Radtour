import * as THREE from "three";
import { sampleDgm1, type Dgm1Grid } from "../game/dgm1";
import type { AreaFeature } from "../game/worldData";
import type { WorldTextures } from "./textures";

export interface TerrainMesh {
  mesh: THREE.Mesh;
  sample: (x: number, z: number) => number;
  rawSample: (x: number, z: number) => number;
}

function rasterizeSplat(areas: AreaFeature[], size: number, min: number, max: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Splat-Canvas fehlt.");
  }
  ctx.fillStyle = "rgb(255,0,0)";
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 1;
  const span = max - min;
  const toPx = (x: number, z: number): [number, number] => [((x - min) / span) * size, ((z - min) / span) * size];

  const paint = (kind: string, color: string) => {
    ctx.fillStyle = color;
    for (const area of areas) {
      if (area.kind !== kind || area.pts.length < 3) continue;
      ctx.beginPath();
      const first = toPx(area.pts[0]![0], area.pts[0]![1]);
      ctx.moveTo(first[0], first[1]);
      for (let i = 1; i < area.pts.length; i++) {
        const p = toPx(area.pts[i]![0], area.pts[i]![1]);
        ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.fill();
    }
  };

  paint("residential", "rgb(180,40,40)");
  paint("farmland", "rgb(0,0,255)");
  paint("orchard", "rgb(220,40,0)");
  paint("meadow", "rgb(255,0,0)");
  paint("grass", "rgb(255,0,0)");
  paint("grassland", "rgb(255,0,0)");
  paint("scrub", "rgb(40,180,0)");
  paint("wood", "rgb(0,255,0)");
  paint("forest", "rgb(0,255,0)");
  paint("water", "rgb(20,40,80)");

  const [cx, cy] = toPx(19.68, -13.03);
  ctx.fillStyle = "rgb(255,255,0)";
  ctx.beginPath();
  ctx.arc(cx, cy, (5.4 / span) * size, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

function applySplat(material: THREE.MeshStandardMaterial, splat: THREE.Texture, textures: WorldTextures): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSplat = { value: splat };
    shader.uniforms.uGrassMap = { value: textures.grass.map };
    shader.uniforms.uGrassN = { value: textures.grass.normalMap };
    shader.uniforms.uForestMap = { value: textures.forest.map };
    shader.uniforms.uForestN = { value: textures.forest.normalMap };
    shader.uniforms.uCobbleMap = { value: textures.cobble.map };
    shader.uniforms.uCobbleN = { value: textures.cobble.normalMap };
    shader.uniforms.uMin = { value: -2050 };
    shader.uniforms.uSpan = { value: 4100 };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorldPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWorldPos;
uniform sampler2D uSplat;
uniform sampler2D uGrassMap;
uniform sampler2D uGrassN;
uniform sampler2D uForestMap;
uniform sampler2D uForestN;
uniform sampler2D uCobbleMap;
uniform sampler2D uCobbleN;
uniform float uMin;
uniform float uSpan;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
vec2 splatUv = vec2((vWorldPos.x - uMin) / uSpan, (vWorldPos.z - uMin) / uSpan);
vec4 splat = texture(uSplat, splatUv);
float forestW = smoothstep(0.35, 0.7, splat.g) * (1.0 - smoothstep(0.35, 0.7, splat.r));
float farmW = smoothstep(0.45, 0.8, splat.b);
float cobbleW = step(0.75, splat.r) * step(0.75, splat.g) * (1.0 - step(0.35, splat.b));
float waterW = (1.0 - step(0.2, splat.r)) * (1.0 - step(0.2, splat.g)) * step(0.15, splat.b);
vec3 grassNear = texture(uGrassMap, vWorldPos.xz / 7.2).rgb;
vec3 grassFar = texture(uGrassMap, vWorldPos.xz / 15.5 + vec2(0.17, 0.31)).rgb;
vec3 grassTex = mix(grassNear, grassFar, 0.52);
float grassLuma = dot(grassTex, vec3(0.2126, 0.7152, 0.0722));
vec3 grassDetail = mix(vec3(grassLuma), grassTex, 0.16);
vec3 grassCol = mix(vec3(0.15, 0.52, 0.14), grassDetail * vec3(0.38, 1.12, 0.34), 0.22);
grassCol = mix(grassCol, vec3(0.17, 0.55, 0.15), 0.42);
float macro = 0.94 + 0.06 * sin(vWorldPos.x * 0.031) * cos(vWorldPos.z * 0.027);
float meadowVar = 0.96 + 0.04 * sin(vWorldPos.x * 0.11 + vWorldPos.z * 0.07);
grassCol *= macro * meadowVar;
vec3 forestCol = texture(uForestMap, vWorldPos.xz / 3.15).rgb * vec3(0.36, 0.62, 0.28);
vec3 cobbleCol = texture(uCobbleMap, vWorldPos.xz / 1.5).rgb;
vec3 farmCol = mix(grassCol, vec3(0.34, 0.52, 0.16), 0.22);
vec3 vergeCol = mix(grassCol, vec3(0.28, 0.58, 0.18), 0.18);
float verge = smoothstep(0.16, 0.40, splat.r) * (1.0 - forestW) * (1.0 - farmW);
vec3 land = mix(grassCol, forestCol, forestW);
land = mix(land, farmCol, farmW);
land = mix(land, vergeCol, verge * 0.7);
land = mix(land, cobbleCol, cobbleW);
land = mix(land, vec3(0.12, 0.22, 0.28), waterW * 0.75);
diffuseColor.rgb = land;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
vec3 nGrass = texture(uGrassN, vWorldPos.xz / 2.0).xyz * 2.0 - 1.0;
vec3 nForest = texture(uForestN, vWorldPos.xz / 3.15).xyz * 2.0 - 1.0;
vec3 nCobble = texture(uCobbleN, vWorldPos.xz / 1.5).xyz * 2.0 - 1.0;
vec3 nLand = mix(nGrass, nForest, forestW);
nLand = mix(nLand, nCobble, cobbleW);
normal = normalize(normal + vec3(nLand.x, 0.0, nLand.y) * 0.28);`,
      );
  };
  material.customProgramCacheKey = () => "bechen-terrain-splat";
}

export function createTerrain(
  grid: Dgm1Grid,
  textures: WorldTextures,
  areas: AreaFeature[],
  heightAt: (x: number, z: number) => number = (x, z) => sampleDgm1(grid, x, z),
): TerrainMesh {
  const { gridN, minX, maxX, minZ, maxZ } = grid.meta;
  const segments = gridN - 1;
  const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  if (!pos) {
    throw new Error("Terrain-Positionen fehlen.");
  }
  const uv = geometry.attributes.uv;
  const spacingM = grid.meta.spacingM;
  const meshHeights = new Float32Array(gridN * gridN);
  for (let row = 0; row < gridN; row++) {
    for (let col = 0; col < gridN; col++) {
      meshHeights[row * gridN + col] = heightAt(minX + col * spacingM, minZ + row * spacingM);
    }
  }
  const meshSample = (x: number, z: number) => {
    const col = Math.min(gridN - 1, Math.max(0, (x - minX) / spacingM));
    const row = Math.min(gridN - 1, Math.max(0, (z - minZ) / spacingM));
    const c0 = Math.floor(col);
    const r0 = Math.floor(row);
    const c1 = Math.min(gridN - 1, c0 + 1);
    const r1 = Math.min(gridN - 1, r0 + 1);
    const tx = col - c0;
    const tz = row - r0;
    const h00 = meshHeights[r0 * gridN + c0] ?? 0;
    const h10 = meshHeights[r0 * gridN + c1] ?? h00;
    const h01 = meshHeights[r1 * gridN + c0] ?? h00;
    const h11 = meshHeights[r1 * gridN + c1] ?? h00;
    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (minX + maxX) * 0.5;
    const z = pos.getZ(i) + (minZ + maxZ) * 0.5;
    const y = meshSample(x, z);
    pos.setXYZ(i, x, y, z);
    if (uv) {
      uv.setXY(i, x / 8, z / 8);
    }
  }
  geometry.computeVertexNormals();
  const splat = rasterizeSplat(areas, 1024, minX, maxX);
  const material = new THREE.MeshStandardMaterial({
    map: textures.grass.map,
    normalMap: textures.grass.normalMap,
    roughnessMap: textures.grass.roughnessMap,
    color: 0xcfc4ae,
    roughness: 0.94,
    metalness: 0.02,
  });
  applySplat(material, splat, textures);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return {
    mesh,
    sample: meshSample,
    rawSample: (x, z) => sampleDgm1(grid, x, z),
  };
}
