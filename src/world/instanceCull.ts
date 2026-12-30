import * as THREE from "three";

export function cullRadiusM(_flying: boolean, _cameraHeightAboveGround: number): number {
  return 800;
}

export function visibleInstances<T extends { x: number; z: number }>(
  items: T[],
  cameraX: number,
  cameraZ: number,
  radius: number,
): T[] {
  const radius2 = radius * radius;
  return items.filter((item) => {
    const dx = item.x - cameraX;
    const dz = item.z - cameraZ;
    return dx * dx + dz * dz <= radius2;
  });
}

interface Snapshot {
  mesh: THREE.InstancedMesh;
  matrices: THREE.Matrix4[];
  positions: { x: number; z: number }[];
}

function underRoot(node: THREE.Object3D, name: string): boolean {
  let current: THREE.Object3D | null = node.parent;
  while (current) {
    if (current.name === name) return true;
    current = current.parent;
  }
  return false;
}

export function createInstanceCull(scene: THREE.Scene): {
  update: (cameraX: number, cameraZ: number, flying: boolean, heightAboveGround: number) => void;
} {
  const snapshots: Snapshot[] = [];
  scene.traverse((node) => {
    if (!(node instanceof THREE.InstancedMesh)) return;
    if (!underRoot(node, "vegetation") || node.name !== "tree") return;
    const matrices: THREE.Matrix4[] = [];
    const positions: { x: number; z: number }[] = [];
    node.updateWorldMatrix(true, false);
    const matrix = new THREE.Matrix4();
    const world = new THREE.Matrix4();
    const position = new THREE.Vector3();
    for (let i = 0; i < node.count; i++) {
      node.getMatrixAt(i, matrix);
      matrices.push(matrix.clone());
      world.multiplyMatrices(node.matrixWorld, matrix);
      position.setFromMatrixPosition(world);
      positions.push({ x: position.x, z: position.z });
    }
    snapshots.push({ mesh: node, matrices, positions });
  });

  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  let lastRadius = Number.NaN;

  return {
    update(cameraX, cameraZ, flying, heightAboveGround) {
      const radius = cullRadiusM(flying, heightAboveGround);
      if (Math.hypot(cameraX - lastX, cameraZ - lastZ) < 3 && radius === lastRadius) return;
      lastX = cameraX;
      lastZ = cameraZ;
      lastRadius = radius;
      const radius2 = radius * radius;
      for (const snapshot of snapshots) {
        let written = 0;
        for (let i = 0; i < snapshot.matrices.length; i++) {
          const pos = snapshot.positions[i]!;
          const dx = pos.x - cameraX;
          const dz = pos.z - cameraZ;
          if (dx * dx + dz * dz > radius2) continue;
          snapshot.mesh.setMatrixAt(written, snapshot.matrices[i]!);
          written += 1;
        }
        snapshot.mesh.count = written;
        snapshot.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
