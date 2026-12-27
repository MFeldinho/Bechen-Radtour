import * as THREE from "three";

function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function noise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash(x0, y0);
  const n10 = hash(x0 + 1, y0);
  const n01 = hash(x0, y0 + 1);
  const n11 = hash(x0 + 1, y0 + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(n00, n10, sx), THREE.MathUtils.lerp(n01, n11, sx), sy);
}

function fbm(x: number, y: number): number {
  return noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.17;
}

function canvasTexture(
  size: number,
  paint: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 8,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas-Kontext fehlt.");
  }
  paint(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function fillNoise(
  ctx: CanvasRenderingContext2D,
  size: number,
  colorAt: (n: number, x: number, y: number) => [number, number, number],
): void {
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x / 18, y / 18);
      const [r, g, b] = colorAt(n, x, y);
      const i = (y * size + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

export interface WorldTextures {
  grass: THREE.CanvasTexture;
  meadow: THREE.CanvasTexture;
  forest: THREE.CanvasTexture;
  farmland: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  gravel: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  facade: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  roofSlate: THREE.CanvasTexture;
  plaza: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
}

export function createWorldTextures(): WorldTextures {
  return {
    grass: canvasTexture(512, (ctx, size) => {
      fillNoise(ctx, size, (n, x, y) => {
        const blade = hash(x * 0.7, y * 1.3) > 0.82 ? 18 : 0;
        return [46 + n * 28, 92 + n * 46 + blade, 38 + n * 18];
      });
    }, 28),
    meadow: canvasTexture(512, (ctx, size) => {
      fillNoise(ctx, size, (n) => [78 + n * 30, 118 + n * 40, 48 + n * 16]);
    }, 22),
    forest: canvasTexture(512, (ctx, size) => {
      fillNoise(ctx, size, (n, x, y) => {
        const leaf = hash(x, y) > 0.9 ? 22 : 0;
        return [42 + n * 20 + leaf, 62 + n * 24, 28 + n * 12];
      });
    }, 18),
    farmland: canvasTexture(512, (ctx, size) => {
      fillNoise(ctx, size, (n, _x, y) => {
        const furrow = Math.sin(y * 0.35) * 10;
        return [118 + n * 24 + furrow, 96 + n * 16, 52 + n * 10];
      });
    }, 16),
    asphalt: canvasTexture(512, (ctx, size) => {
      fillNoise(ctx, size, (n, x, y) => {
        const grain = hash(x, y) * 18;
        const v = 52 + n * 16 + grain;
        return [v, v, v + 2];
      });
    }, 6),
    cobble: canvasTexture(512, (ctx, size) => {
      ctx.fillStyle = "#8d8a84";
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 18) {
        for (let x = 0; x < size; x += 22) {
          const ox = (y / 18) % 2 === 0 ? 0 : 11;
          const shade = 120 + hash(x, y) * 40;
          ctx.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
          ctx.fillRect(x + ox + 1, y + 1, 20, 16);
        }
      }
    }, 10),
    gravel: canvasTexture(512, (ctx, size) => {
      fillNoise(ctx, size, (n, x, y) => {
        const pebble = hash(x * 1.7, y * 1.9) * 30;
        return [118 + n * 20 + pebble, 104 + n * 14, 78 + n * 10];
      });
    }, 12),
    plaster: canvasTexture(256, (ctx, size) => {
      fillNoise(ctx, size, (n) => [214 + n * 18, 206 + n * 14, 190 + n * 10]);
    }, 2),
    facade: canvasTexture(256, (ctx, size) => {
      ctx.fillStyle = "#efe4d2";
      ctx.fillRect(0, 0, size, size);
      const drawWindow = (x: number, y: number) => {
        ctx.fillStyle = "#d5c6b0";
        ctx.fillRect(x - 8, y - 8, 86, 118);
        ctx.fillStyle = "#6d8eaa";
        ctx.fillRect(x, y, 70, 102);
        ctx.fillStyle = "#e7f1f7";
        ctx.fillRect(x + 5, y + 5, 28, 42);
        ctx.fillStyle = "#4d4338";
        ctx.fillRect(x + 33, y, 4, 102);
        ctx.fillRect(x, y + 49, 70, 4);
        ctx.fillStyle = "#cfc3b0";
        ctx.fillRect(x - 10, y + 102, 90, 10);
      };
      drawWindow(36, 70);
      drawWindow(150, 70);
    }, 1),
    roofTile: canvasTexture(256, (ctx, size) => {
      ctx.fillStyle = "#8d3a2a";
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 10) {
        for (let x = 0; x < size; x += 16) {
          const ox = (y / 10) % 2 === 0 ? 0 : 8;
          ctx.fillStyle = hash(x, y) > 0.5 ? "#a34430" : "#7a2f22";
          ctx.fillRect(x + ox, y, 15, 9);
        }
      }
    }, 4),
    roofSlate: canvasTexture(256, (ctx, size) => {
      fillNoise(ctx, size, (n) => [78 + n * 18, 82 + n * 16, 88 + n * 16]);
    }, 5),
    plaza: canvasTexture(256, (ctx, size) => {
      ctx.fillStyle = "#b7b1a6";
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 32) {
        for (let x = 0; x < size; x += 32) {
          ctx.strokeStyle = "#9a948a";
          ctx.strokeRect(x + 1, y + 1, 30, 30);
        }
      }
    }, 4),
    water: canvasTexture(256, (ctx, size) => {
      fillNoise(ctx, size, (n) => [42 + n * 16, 92 + n * 20, 118 + n * 24]);
    }, 8),
  };
}

export function pbr(
  map: THREE.Texture,
  extras: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.86,
    metalness: 0.04,
    ...extras,
  });
}
