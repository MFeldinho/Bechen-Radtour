import { fetchBuffer } from "./assets";

let pending: Promise<ArrayBuffer> | null = null;

export function resetLod2GlbCache(): void {
  pending = null;
}

export function loadLod2Glb(): Promise<ArrayBuffer> {
  pending ??= fetchBuffer("bechen-lod2.glb");
  return pending;
}
