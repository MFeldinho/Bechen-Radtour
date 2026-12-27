export class MeshAccum {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];

  addVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const index = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    return index;
  }

  addTriangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  addQuad(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
    uScale = 1,
    vScale = 1,
  ): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = dx - ax;
    const vy = dy - ay;
    const vz = dz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const i0 = this.addVertex(ax, ay, az, nx, ny, nz, 0, 0);
    const i1 = this.addVertex(bx, by, bz, nx, ny, nz, uScale, 0);
    const i2 = this.addVertex(cx, cy, cz, nx, ny, nz, uScale, vScale);
    const i3 = this.addVertex(dx, dy, dz, nx, ny, nz, 0, vScale);
    if (ny < 0) {
      this.addTriangle(i0, i2, i1);
      this.addTriangle(i0, i3, i2);
    } else {
      this.addTriangle(i0, i1, i2);
      this.addTriangle(i0, i2, i3);
    }
  }

  addTri(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const i0 = this.addVertex(ax, ay, az, nx, ny, nz, 0, 0);
    const i1 = this.addVertex(bx, by, bz, nx, ny, nz, 1, 0);
    const i2 = this.addVertex(cx, cy, cz, nx, ny, nz, 0.5, 1);
    this.addTriangle(i0, i1, i2);
  }

  addTriangleFacingUp(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const i0 = this.addVertex(ax, ay, az, nx, ny, nz, 0, 0);
    const i1 = this.addVertex(bx, by, bz, nx, ny, nz, 1, 0);
    const i2 = this.addVertex(cx, cy, cz, nx, ny, nz, 0.5, 1);
    if (ny < 0) {
      this.addTriangle(i0, i2, i1);
    } else {
      this.addTriangle(i0, i1, i2);
    }
  }

  isEmpty(): boolean {
    return this.indices.length === 0;
  }
}

export function pointInPolygon(x: number, z: number, pts: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i]![0];
    const zi = pts[i]![1];
    const xj = pts[j]![0];
    const zj = pts[j]![1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonCentroid(pts: readonly [number, number][]): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (const p of pts) {
    x += p[0];
    z += p[1];
  }
  const n = Math.max(1, pts.length);
  return { x: x / n, z: z / n };
}

export function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}
