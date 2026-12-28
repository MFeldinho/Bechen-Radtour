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
  plaster: PbrSet;
  roofRed: PbrSet;
  roofSlate: PbrSet;
  bark: PbrSet;
  leaf: THREE.CanvasTexture;
  needle: THREE.CanvasTexture;
  hedge: THREE.CanvasTexture;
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

function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function oakLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  rot: number,
  hueShift: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  const g = 96 + hueShift * 36;
  ctx.fillStyle = `rgba(${36 + hueShift * 20}, ${g}, ${28 + hueShift * 12}, 0.96)`;
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.bezierCurveTo(7, -16, 11, -10, 8, -6);
  ctx.bezierCurveTo(14, -5, 15, 1, 8, 3);
  ctx.bezierCurveTo(13, 6, 11, 12, 5, 12);
  ctx.bezierCurveTo(4, 16, 1, 18, 0, 19);
  ctx.bezierCurveTo(-1, 18, -4, 16, -5, 12);
  ctx.bezierCurveTo(-11, 12, -13, 6, -8, 3);
  ctx.bezierCurveTo(-15, 1, -14, -5, -8, -6);
  ctx.bezierCurveTo(-11, -10, -7, -16, 0, -18);
  ctx.fill();
  ctx.strokeStyle = `rgba(${18 + hueShift * 10}, ${58 + hueShift * 20}, ${16}, 0.55)`;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(0, 16);
  ctx.stroke();
  ctx.restore();
}

function beechLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  rot: number,
  hueShift: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale * 1.15);
  ctx.fillStyle = `rgba(${42 + hueShift * 22}, ${112 + hueShift * 32}, ${34 + hueShift * 10}, 0.95)`;
  ctx.beginPath();
  ctx.ellipse(0, 0, 7.5, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(24, 70, 22, 0.45)`;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(0, 11);
  ctx.stroke();
  ctx.restore();
}

function makeLeafTexture(kind: "leaf" | "needle" | "hedge"): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas-Kontext fehlt.");
  }
  ctx.clearRect(0, 0, size, size);

  if (kind !== "needle") {
    for (let i = 0; i < 28; i++) {
      const cx = 250 + hash(i, 11) * 524;
      const cy = 230 + hash(i, 12) * 540;
      const rx = 78 + hash(i, 13) * 96;
      const ry = 68 + hash(i, 14) * 86;
      const g = 108 + hash(i, 15) * 38;
      const gradient = ctx.createRadialGradient(cx, cy, rx * 0.18, cx, cy, rx);
      gradient.addColorStop(0, `rgba(${50 + hash(i, 16) * 18}, ${g}, ${36 + hash(i, 17) * 12}, 0.22)`);
      gradient.addColorStop(1, "rgba(62, 104, 48, 0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, hash(i, 19) * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (kind === "needle") {
    const clusters = 14;
    for (let c = 0; c < clusters; c++) {
      const cx = 180 + hash(c, 1) * 664;
      const cy = 140 + hash(c, 2) * 720;
      const stemAng = -Math.PI / 2 + (hash(c, 3) - 0.5) * 0.9;
      ctx.strokeStyle = "rgba(62, 42, 24, 0.9)";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 70);
      ctx.lineTo(cx + Math.cos(stemAng) * 150, cy + Math.sin(stemAng) * 150);
      ctx.stroke();
      for (let i = 0; i < 120; i++) {
        const t = hash(c * 40 + i, 4);
        const px = cx + Math.cos(stemAng) * t * 150;
        const py = cy + 70 + Math.sin(stemAng) * t * 150 - 70;
        const side = i % 2 === 0 ? 1 : -1;
        const ang = stemAng + side * (0.7 + hash(i, c) * 0.45);
        const len = 16 + hash(i, c + 2) * 22;
        const g = 70 + hash(i, 8) * 48;
        ctx.strokeStyle = `rgba(${18 + hash(i, 5) * 16}, ${g}, ${28 + hash(i, 6) * 14}, 0.94)`;
        ctx.lineWidth = 1.5 + hash(i, 9) * 1.1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
        ctx.stroke();
      }
    }
  } else {
    const clusters = kind === "hedge" ? 16 : 18;
    for (let c = 0; c < clusters; c++) {
      const cx = 160 + hash(c, 1.2) * 704;
      const cy = 150 + hash(c, 2.4) * 700;
      ctx.strokeStyle = "rgba(72, 48, 26, 0.55)";
      ctx.lineWidth = kind === "hedge" ? 2.6 : 3.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 120);
      ctx.quadraticCurveTo(cx + (hash(c, 3) - 0.5) * 60, cy + 10, cx + (hash(c, 4) - 0.5) * 90, cy - 100);
      ctx.stroke();
      const leaves = kind === "hedge" ? 130 : 190;
      for (let i = 0; i < leaves; i++) {
        const ang = hash(c * 80 + i, 5) * Math.PI * 2;
        const rad = 6 + hash(c * 80 + i, 6) * (kind === "hedge" ? 92 : 118);
        const x = cx + Math.cos(ang) * rad * 0.95;
        const y = cy + Math.sin(ang) * rad * 0.82;
        const scale = 1.55 + hash(i, c) * 0.95;
        const rot = ang + hash(i, 7) * 0.8;
        const hue = hash(i, c + 3);
        if (kind === "hedge" || i % 3 !== 0) {
          beechLeaf(ctx, x, y, scale, rot, hue);
        } else {
          oakLeaf(ctx, x, y, scale, rot, hue);
        }
      }
    }
  }

  const image = ctx.getImageData(0, 0, size, size);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] ?? 0;
    if (alpha < 18) {
      pixels[i] = 62;
      pixels[i + 1] = 104;
      pixels[i + 2] = 48;
      pixels[i + 3] = 0;
    } else if (alpha < 140) {
      pixels[i] = Math.round(((pixels[i] ?? 62) * alpha + 62 * (255 - alpha)) / 255);
      pixels[i + 1] = Math.round(((pixels[i + 1] ?? 104) * alpha + 104 * (255 - alpha)) / 255);
      pixels[i + 2] = Math.round(((pixels[i + 2] ?? 48) * alpha + 48 * (255 - alpha)) / 255);
    }
  }
  ctx.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.premultiplyAlpha = false;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export async function loadWorldTextures(): Promise<WorldTextures> {
  const { RGBELoader } = await import("three/examples/jsm/loaders/RGBELoader.js");
  const hdriLoader = new RGBELoader();
  const [asphalt, cobble, grass, forest, plaster, roofRed, roofSlate, bark, hdri] = await Promise.all([
    loadPbr("asphalt", 4.04),
    loadPbr("cobblestone", 1.5),
    loadPbr("grass", 2.0, "grass_summer_diffuse.webp"),
    loadPbr("forest", 3.15),
    loadPbr("plaster", 1.0),
    loadPbr("roof_red", 2.0),
    loadPbr("roof_slate", 3.0),
    loadPbr("bark", 1.0),
    hdriLoader.loadAsync(bechenAsset("textures/kloofendal_48d_partly_cloudy_puresky_1k.hdr")),
  ]);
  hdri.mapping = THREE.EquirectangularReflectionMapping;
  return {
    asphalt,
    cobble,
    grass,
    forest,
    plaster,
    roofRed,
    roofSlate,
    bark,
    leaf: makeLeafTexture("leaf"),
    needle: makeLeafTexture("needle"),
    hedge: makeLeafTexture("hedge"),
    hdri,
  };
}

export function pbrMaterial(
  set: PbrSet,
  extras: THREE.MeshStandardMaterialParameters = {},
  repeatFromUvMeters = false,
): THREE.MeshStandardMaterial {
  const map = set.map.clone();
  const normalMap = set.normalMap.clone();
  const roughnessMap = set.roughnessMap.clone();
  for (const texture of [map, normalMap, roughnessMap]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
  }
  if (repeatFromUvMeters) {
    const repeat = 1 / set.tileM;
    map.repeat.set(repeat, repeat);
    normalMap.repeat.set(repeat, repeat);
    roughnessMap.repeat.set(repeat, repeat);
    map.flipY = false;
    normalMap.flipY = false;
    roughnessMap.flipY = false;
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
