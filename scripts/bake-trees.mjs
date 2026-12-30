// Erzeugt Atlas und Baumdateien unter public/assets/trees/.
// Aufruf aus dem Repo-Wurzelverzeichnis: node scripts/bake-trees.mjs
// Startet Vite auf Port 4191, außer BAKE_ORIGIN schon auf einen Server zeigt.
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { deflateSync, inflateSync } from "node:zlib";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}

function readAtlas(buffer) {
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
    } else if (type === "IDAT") idat.push(chunk);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  const inflated = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const data = Buffer.alloc(height * stride);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = inflated[src++];
    const row = y * stride;
    const prev = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const raw = inflated[src++];
      const left = x >= 4 ? data[row + x - 4] : 0;
      const up = y > 0 ? data[prev + x] : 0;
      const upLeft = y > 0 && x >= 4 ? data[prev + x - 4] : 0;
      let value = raw;
      if (filter === 1) value = (raw + left) & 255;
      else if (filter === 2) value = (raw + up) & 255;
      else if (filter === 3) value = (raw + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value = (raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 255;
      }
      data[row + x] = value;
    }
  }
  return { width, height, data };
}

function writeAtlas(width, height, data) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function bleedAtlas(path) {
  const atlas = readAtlas(readFileSync(path));
  const { width, height, data } = atlas;
  for (let pass = 0; pass < 24; pass++) {
    const next = Buffer.from(data);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] >= 24) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = x + ox;
            const ny = y + oy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const j = (ny * width + nx) * 4;
            if (data[j + 3] < 24 && data[j] + data[j + 1] + data[j + 2] === 0) continue;
            r += data[j];
            g += data[j + 1];
            b += data[j + 2];
            n += 1;
          }
        }
        if (!n) continue;
        next[i] = Math.round(r / n);
        next[i + 1] = Math.round(g / n);
        next[i + 2] = Math.round(b / n);
      }
    }
    data.set(next);
  }
  writeFileSync(path, writeAtlas(width, height, data));
}

if (process.argv.includes("--bleed-only")) {
  bleedAtlas("public/assets/trees/atlas.png");
  process.exit(0);
}

const origin = process.env.BAKE_ORIGIN || "http://127.0.0.1:4191";
const vite = process.env.BAKE_ORIGIN
  ? null
  : spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "4191", "--strictPort", "--bypass-lock"], { stdio: "ignore" });

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const response = await fetch(origin);
      if (response.ok || response.status === 404) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error("Vite für das Baumbacken startet nicht");
}

try {
  await waitForServer();
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error.message));
  await page.goto(`${origin}/scripts/bake-trees.html`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__bake), null, { timeout: 60000 });
  const bake = await page.evaluate(() => window.__bake);
  writeFileSync("public/assets/trees/atlas.png", Buffer.from(bake.atlas.split(",")[1], "base64"));
  bleedAtlas("public/assets/trees/atlas.png");
  for (const [name, b64] of Object.entries(bake.files)) {
    writeFileSync(`public/assets/trees/${name}.glb`, Buffer.from(b64, "base64"));
  }
  console.log(JSON.stringify(bake.info, null, 2));
  await browser.close();
} finally {
  vite?.kill("SIGTERM");
}
