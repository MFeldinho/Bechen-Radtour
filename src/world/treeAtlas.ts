import * as THREE from "three";

export const TREE_ATLAS = {
  size: 1024,
  bark: { x: 0, y: 0, w: 256, h: 1024 },
  leaf: { x: 320, y: 64, w: 256, h: 256 },
  needle: { x: 672, y: 64, w: 256, h: 256 },
};

function dilate(ctx: CanvasRenderingContext2D, x0: number, y0: number, width: number, height: number): void {
  const image = ctx.getImageData(x0, y0, width, height);
  const { data } = image;
  const copy = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if ((copy[i + 3] ?? 0) > 12) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const sx = x + ox;
          const sy = y + oy;
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
          const j = (sy * width + sx) * 4;
          if ((copy[j + 3] ?? 0) < 40) continue;
          r += copy[j] ?? 0;
          g += copy[j + 1] ?? 0;
          b += copy[j + 2] ?? 0;
          n += 1;
        }
      }
      if (n === 0) continue;
      data[i] = Math.round(r / n);
      data[i + 1] = Math.round(g / n);
      data[i + 2] = Math.round(b / n);
    }
  }
  ctx.putImageData(image, x0, y0);
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot: number, tone: string): void {
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

export function atlasUv(field: { x: number; y: number; w: number; h: number }): { u0: number; v0: number; u1: number; v1: number } {
  const size = TREE_ATLAS.size;
  return {
    u0: field.x / size,
    v0: 1 - (field.y + field.h) / size,
    u1: (field.x + field.w) / size,
    v1: 1 - field.y / size,
  };
}

export function createTreeAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = TREE_ATLAS.size;
  canvas.height = TREE_ATLAS.size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Baumatlas fehlt");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#7a5a3c";
  ctx.fillRect(0, 0, 256, 1024);
  for (let x = 10; x < 246; x += 7) {
    const shade = 92 + ((x * 13) % 28);
    ctx.strokeStyle = `rgb(${shade + 28}, ${shade - 8}, ${shade - 28})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= 1024; y += 32) {
      ctx.lineTo(x + Math.sin(y * 0.035 + x) * 1.6, y);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(62, 40, 24, 0.28)";
  ctx.lineWidth = 1;
  for (let x = 18; x < 240; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 2, 1024);
    ctx.stroke();
  }

  const leafTones = ["#4e7a3c", "#456f36", "#578444", "#628c4c", "#4a7438"];
  const leaf = TREE_ATLAS.leaf;
  const lcx = leaf.x + 128;
  const lcy = leaf.y + 128;
  for (let ring = 5; ring >= 0; ring--) {
    const count = 10 + ring * 2;
    const reach = 12 + ring * 14;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + ring * 0.35;
      blob(
        ctx,
        lcx + Math.cos(ang) * reach,
        lcy + Math.sin(ang) * reach * 0.94,
        40,
        30,
        ang,
        leafTones[(i + ring) % leafTones.length]!,
      );
    }
  }
  blob(ctx, lcx, lcy, 58, 50, 0.2, "#3d6630");
  blob(ctx, lcx - 8, lcy + 6, 42, 34, -0.3, "#4a7438");
  dilate(ctx, leaf.x, leaf.y, leaf.w, leaf.h);

  const needleTones = ["#2a4638", "#315242", "#243e32", "#3a5c48"];
  const needle = TREE_ATLAS.needle;
  const ncx = needle.x + 128;
  const ncy = needle.y + 150;
  for (let row = 0; row < 4; row++) {
    const y = ncy - 36 + row * 28;
    for (let i = 0; i < 18; i++) {
      const ang = -Math.PI * 0.95 + (i / 17) * Math.PI * 1.9;
      ctx.strokeStyle = needleTones[(i + row) % needleTones.length]!;
      ctx.lineWidth = 9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(ncx, y + 16);
      ctx.quadraticCurveTo(ncx + Math.sin(ang) * 40, y - 4, ncx + Math.sin(ang) * 86, y - 18 + Math.abs(Math.cos(ang)) * 10);
      ctx.stroke();
    }
  }
  blob(ctx, ncx, ncy + 10, 48, 62, 0, "#2a4638");
  dilate(ctx, needle.x, needle.y, needle.w, needle.h);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
