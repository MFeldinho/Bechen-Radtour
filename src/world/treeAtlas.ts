import * as THREE from "three";

function dilate(ctx: CanvasRenderingContext2D, x0: number, width: number, height: number): void {
  const image = ctx.getImageData(x0, 0, width, height);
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
  ctx.putImageData(image, x0, 0);
}

function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot: number, tone: string): void {
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

function paintClump(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  tones: string[],
  seed: number,
): void {
  for (let ring = 3; ring >= 0; ring--) {
    const count = 7 + ring * 3;
    const reach = radius * (0.18 + ring * 0.22);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + seed * 0.7 + ring * 0.35;
      const wobble = 0.82 + ((i * 3 + seed) % 5) * 0.05;
      leaf(
        ctx,
        cx + Math.cos(ang) * reach * wobble,
        cy + Math.sin(ang) * reach * 1.05 * wobble,
        radius * 0.34,
        radius * 0.24,
        ang,
        tones[(i + ring + seed) % tones.length]!,
      );
    }
  }
  leaf(ctx, cx, cy, radius * 0.42, radius * 0.34, 0.2, tones[seed % tones.length]!);
}

export function createTreeAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Baumatlas fehlt");
  ctx.clearRect(0, 0, 512, 256);

  ctx.fillStyle = "#7d5c3c";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#5e422c";
  for (let y = 0; y < 256; y += 14) {
    ctx.fillRect(18, y + 2, 8, 10);
    ctx.fillRect(74, y + 7, 7, 9);
    ctx.fillRect(132, y + 1, 9, 11);
    ctx.fillRect(196, y + 6, 7, 10);
  }
  ctx.fillStyle = "#9a7350";
  for (let y = 6; y < 256; y += 22) ctx.fillRect(46, y, 4, 12);
  ctx.fillStyle = "#6a4a30";
  for (let y = 0; y < 256; y += 28) ctx.fillRect(228, y + 4, 6, 16);

  const leafTones = ["#4a7638", "#3d6830", "#578644", "#64924c", "#436e34", "#527c3c"];
  paintClump(ctx, 320, 128, 52, leafTones, 1);
  paintClump(ctx, 292, 62, 28, leafTones, 2);
  paintClump(ctx, 350, 68, 26, leafTones, 3);
  paintClump(ctx, 288, 188, 27, leafTones, 4);
  paintClump(ctx, 352, 186, 28, leafTones, 5);
  dilate(ctx, 256, 128, 256);

  const needleTones = ["#355e2c", "#447034", "#2e5428", "#4e7a3a"];
  for (let layer = 0; layer < 5; layer++) {
    const cy = 48 + layer * 38;
    for (let i = 0; i < 16; i++) {
      const ang = -1.15 + (i / 15) * 2.3;
      ctx.strokeStyle = needleTones[(i + layer) % needleTones.length]!;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(448, cy + 10);
      ctx.lineTo(448 + Math.sin(ang) * 46, cy - 16 + Math.cos(ang) * 8);
      ctx.stroke();
    }
    ctx.fillStyle = needleTones[layer % needleTones.length]!;
    ctx.beginPath();
    ctx.ellipse(448, cy, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  dilate(ctx, 384, 128, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
