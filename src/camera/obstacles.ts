export interface CameraTree {
  x: number;
  z: number;
  scale: number;
  kind?: "leaf" | "pine" | "bush";
}

export interface CameraHedge {
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
}

export interface CameraDonkey {
  x: number;
  z: number;
  yaw: number;
  halfLength: number;
  halfWidth: number;
  height: number;
}

export interface CameraObstacleSource {
  insideBuilding: (x: number, z: number) => boolean;
  buildingTop: (x: number, z: number) => number;
  ground: (x: number, z: number) => number;
  trees: CameraTree[];
  hedges: CameraHedge[];
  donkey: CameraDonkey | null;
}

/** Flat 12 m buildings and a linear tree scan, matching the camera check before R2. */
export function createCameraBlocked(source: CameraObstacleSource): (x: number, y: number, z: number) => boolean {
  return (x, y, z) => {
    if (source.insideBuilding(x, z) && y < source.ground(x, z) + 12) return true;
    return source.trees.some(
      (tree) =>
        Math.hypot(tree.x - x, tree.z - z) < 1.15 * tree.scale && y < source.ground(tree.x, tree.z) + 5.4 * tree.scale,
    );
  };
}
