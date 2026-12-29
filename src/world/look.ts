import * as THREE from "three";

function canvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvasEl = document.createElement("canvas");
  canvasEl.width = w;
  canvasEl.height = h;
  const ctx = canvasEl.getContext("2d");
  if (!ctx) throw new Error("Textur-Canvas fehlt.");
  return { canvas: canvasEl, ctx };
}

function toTexture(canvasEl: HTMLCanvasElement): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(canvasEl);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

export function clothTexture(kind: "jeans" | "hoodie" | "leather" | "sport" | "jacket", base: string, accent: string): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(128, 128);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  if (kind === "jeans") {
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(64, 8);
    ctx.lineTo(64, 120);
    ctx.stroke();
    ctx.strokeStyle = "rgba(20,24,40,0.35)";
    ctx.strokeRect(18, 18, 28, 22);
    ctx.strokeRect(82, 18, 28, 22);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    for (let y = 0; y < 128; y += 4) ctx.fillRect(0, y, 128, 1);
  } else if (kind === "hoodie") {
    ctx.fillStyle = accent;
    ctx.fillRect(58, 0, 12, 128);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(50, 18);
    ctx.quadraticCurveTo(64, 36, 78, 18);
    ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    ctx.fillRect(22, 70, 28, 22);
    ctx.fillRect(78, 70, 28, 22);
  } else if (kind === "leather") {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 128, 18);
    ctx.fillRect(60, 18, 8, 110);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(10, 28, 40, 70);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.strokeRect(8, 8, 112, 112);
  } else if (kind === "sport") {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 28, 128, 10);
    ctx.fillRect(0, 48, 128, 6);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(54, 0, 20, 128);
  } else {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 128, 16);
    ctx.fillRect(60, 16, 8, 112);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(16, 40, 36, 28);
    ctx.fillRect(76, 40, 36, 28);
  }
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(0, 0, 128, 18);
  return toTexture(c);
}

export function faceTexture(opts: {
  skin: string;
  hair: string;
  beard?: boolean;
  glasses?: boolean;
  lips?: string;
}): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(256, 256);
  ctx.fillStyle = opts.skin;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = opts.hair;
  ctx.fillRect(0, 0, 256, 46);
  ctx.beginPath();
  ctx.ellipse(128, 52, 112, 38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(92,52,36,0.18)";
  ctx.beginPath();
  ctx.ellipse(128, 168, 28, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f7f3ec";
  ctx.beginPath();
  ctx.ellipse(86, 120, 26, 16, 0, 0, Math.PI * 2);
  ctx.ellipse(170, 120, 26, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a120e";
  ctx.beginPath();
  ctx.arc(88, 121, 10.4, 0, Math.PI * 2);
  ctx.arc(172, 121, 10.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f7f1ea";
  ctx.beginPath();
  ctx.arc(94, 121, 1.8, 0, Math.PI * 2);
  ctx.arc(170, 121, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = opts.hair;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(70, 106);
  ctx.quadraticCurveTo(90, 98, 110, 106);
  ctx.moveTo(146, 106);
  ctx.quadraticCurveTo(166, 98, 186, 106);
  ctx.stroke();
  ctx.strokeStyle = "rgba(120,72,52,0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 132);
  ctx.lineTo(122, 158);
  ctx.quadraticCurveTo(128, 164, 136, 158);
  ctx.stroke();
  ctx.fillStyle = opts.lips ?? "#8d534c";
  ctx.beginPath();
  ctx.ellipse(128, 188, 18, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#6e3c38";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, 188);
  ctx.quadraticCurveTo(128, 194, 144, 188);
  ctx.stroke();
  if (opts.beard) {
    ctx.fillStyle = opts.hair;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(128, 208, 56, 32, 0, 0, Math.PI);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (opts.glasses) {
    ctx.strokeStyle = "#1a1c20";
    ctx.lineWidth = 6;
    ctx.strokeRect(56, 102, 58, 34);
    ctx.strokeRect(142, 102, 58, 34);
    ctx.beginPath();
    ctx.moveTo(114, 118);
    ctx.lineTo(142, 118);
    ctx.stroke();
    ctx.fillStyle = "rgba(20,28,36,0.28)";
    ctx.fillRect(60, 106, 50, 26);
    ctx.fillRect(146, 106, 50, 26);
  }
  return toTexture(c);
}

export function skinTexture(base: string): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(64, 64);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "rgba(255,220,190,0.18)";
  ctx.fillRect(0, 0, 64, 18);
  ctx.fillStyle = "rgba(80,40,24,0.12)";
  ctx.fillRect(0, 46, 64, 18);
  return toTexture(c);
}

export function shoeTexture(): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(64, 64);
  ctx.fillStyle = "#3a2418";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#2a1a12";
  ctx.fillRect(0, 40, 64, 24);
  ctx.fillStyle = "#e8e0d0";
  ctx.fillRect(6, 46, 52, 8);
  ctx.strokeStyle = "#0d0e10";
  ctx.strokeRect(4, 4, 56, 56);
  return toTexture(c);
}

export function rimTexture(): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(128, 128);
  ctx.fillStyle = "#1a1c20";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#c5ccd3";
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a2e34";
  ctx.beginPath();
  ctx.arc(64, 64, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#e8edf1";
  ctx.lineWidth = 8;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
    ctx.stroke();
  }
  ctx.fillStyle = "#9aa3ab";
  ctx.beginPath();
  ctx.arc(64, 64, 8, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}

export function tireTexture(): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(64, 64);
  ctx.fillStyle = "#141414";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#1e1e1e";
  for (let y = 0; y < 64; y += 6) {
    ctx.fillRect(0, y, 64, 2);
  }
  ctx.fillStyle = "#2a2a2a";
  for (let x = 0; x < 64; x += 8) {
    ctx.fillRect(x, 0, 3, 64);
  }
  return toTexture(c);
}

export function plateTexture(): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(256, 64);
  ctx.fillStyle = "#f7f7f2";
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = "#1d4f91";
  ctx.fillRect(4, 4, 28, 56);
  ctx.fillStyle = "#f4f4f0";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("D", 11, 40);
  ctx.fillStyle = "#111";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText("GL BE 515", 40, 44);
  return toTexture(c);
}

export function doorTexture(color: string): THREE.CanvasTexture {
  const { canvas: c, ctx } = canvas(128, 128);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 8, 50, 112);
  ctx.strokeRect(68, 8, 50, 112);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(0, 0, 128, 16);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(0, 112, 128, 16);
  return toTexture(c);
}
