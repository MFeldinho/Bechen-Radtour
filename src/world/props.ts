import * as THREE from "three";
import { CHECKPOINTS, type Checkpoint } from "../game/checkpoints";
import { JUMP_RAMPS, type JumpRamp } from "../game/ramps";
import { eselCheckpointRing } from "./landmarks";
import { mergeMeshesByMaterial } from "./merge";

export interface CheckpointView {
  group: THREE.Group;
  rings: Map<string, THREE.Object3D>;
  ground: THREE.InstancedMesh;
  aerial: THREE.InstancedMesh;
  groundGlow: THREE.InstancedMesh;
  aerialGlow: THREE.InstancedMesh;
  groundColumn: THREE.InstancedMesh;
}

const dummy = new THREE.Object3D();

function layFlat(yaw: number, tiltX: number): void {
  dummy.quaternion.identity();
  dummy.rotateY(yaw);
  dummy.rotateX(tiltX);
}

export function createRamps(sample: (x: number, z: number) => number): THREE.Group {
  const root = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.78, metalness: 0.04 });
  const dirt = new THREE.MeshStandardMaterial({ color: 0x5c4a38, roughness: 0.94 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x5a3c24, roughness: 0.74 });
  for (const ramp of JUMP_RAMPS) {
    root.add(makeRamp(ramp, sample, wood, dirt, rail));
  }
  mergeMeshesByMaterial(root);
  return root;
}

function makeRamp(
  ramp: JumpRamp,
  sample: (x: number, z: number) => number,
  wood: THREE.Material,
  dirt: THREE.Material,
  rail: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const y = sample(ramp.x, ramp.z);
  group.position.set(ramp.x, y, ramp.z);
  group.rotation.y = (-ramp.headingDeg * Math.PI) / 180;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(ramp.widthM, 0.16, ramp.lengthM), wood);
  deck.position.set(0, ramp.heightM * 0.5, 0);
  deck.rotation.x = -Math.atan2(ramp.heightM, ramp.lengthM);
  deck.castShadow = true;
  deck.receiveShadow = true;
  const fill = new THREE.Mesh(new THREE.BoxGeometry(ramp.widthM * 0.92, ramp.heightM * 0.5, ramp.lengthM * 0.7), dirt);
  fill.position.set(0, ramp.heightM * 0.22, 0.4);
  fill.castShadow = true;
  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, ramp.lengthM), rail);
  leftRail.position.set(-ramp.widthM * 0.48, ramp.heightM * 0.55, 0);
  leftRail.rotation.x = deck.rotation.x;
  const rightRail = leftRail.clone();
  rightRail.position.x = ramp.widthM * 0.48;
  leftRail.castShadow = true;
  rightRail.castShadow = true;
  group.add(deck, fill, leftRail, rightRail);
  mergeMeshesByMaterial(group);
  return group;
}

function ringPose(checkpoint: Checkpoint, sample: (x: number, z: number) => number): { x: number; y: number; z: number } {
  const ringAt =
    checkpoint.poiId === "esel" && !checkpoint.aerial ? eselCheckpointRing() : { x: checkpoint.x, z: checkpoint.z };
  const ground = sample(ringAt.x, ringAt.z);
  return {
    x: ringAt.x,
    y: checkpoint.aerial ? ground + checkpoint.heightOffsetM : ground + 0.08,
    z: ringAt.z,
  };
}

export function createCheckpoints(sample: (x: number, z: number) => number): CheckpointView {
  const group = new THREE.Group();
  const rings = new Map<string, THREE.Object3D>();
  const groundIds = CHECKPOINTS.filter((item) => !item.aerial);
  const aerialIds = CHECKPOINTS.filter((item) => item.aerial);
  const material = new THREE.MeshStandardMaterial({
    color: 0xf0c14a,
    emissive: 0xffc94a,
    emissiveIntensity: 1.55,
    transparent: true,
    opacity: 0.9,
    roughness: 0.28,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffd56a,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ground = new THREE.InstancedMesh(new THREE.TorusGeometry(1.85, 0.085, 16, 128), material, Math.max(1, groundIds.length));
  const aerial = new THREE.InstancedMesh(new THREE.TorusGeometry(2.35, 0.09, 16, 128), material, Math.max(1, aerialIds.length));
  const groundGlow = new THREE.InstancedMesh(new THREE.RingGeometry(1.68, 1.98, 128), glowMat, Math.max(1, groundIds.length));
  const aerialGlow = new THREE.InstancedMesh(new THREE.RingGeometry(2.16, 2.5, 128), glowMat, Math.max(1, aerialIds.length));
  const columnMat = new THREE.MeshBasicMaterial({
    color: 0xffd56a,
    transparent: true,
    opacity: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const groundColumn = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.22, 2.15, 28, 1, true),
    columnMat,
    Math.max(1, groundIds.length),
  );
  ground.count = groundIds.length;
  aerial.count = aerialIds.length;
  groundGlow.count = groundIds.length;
  aerialGlow.count = aerialIds.length;
  groundColumn.count = groundIds.length;

  const placeRing = (checkpoint: Checkpoint, mesh: THREE.InstancedMesh, glow: THREE.InstancedMesh, index: number) => {
    const pose = ringPose(checkpoint, sample);
    const marker = new THREE.Object3D();
    marker.position.set(pose.x, pose.y, pose.z);
    marker.userData.checkpointId = checkpoint.id;
    marker.userData.slot = index;
    marker.userData.aerial = checkpoint.aerial;
    rings.set(checkpoint.id, marker);
    dummy.position.copy(marker.position);
    dummy.scale.setScalar(1);
    layFlat(0, Math.PI / 2);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    layFlat(0, -Math.PI / 2);
    dummy.updateMatrix();
    glow.setMatrixAt(index, dummy.matrix);
    if (!checkpoint.aerial) {
      dummy.position.set(pose.x, pose.y + 1.05, pose.z);
      dummy.quaternion.identity();
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      groundColumn.setMatrixAt(index, dummy.matrix);
    }
  };

  groundIds.forEach((checkpoint, index) => placeRing(checkpoint, ground, groundGlow, index));
  aerialIds.forEach((checkpoint, index) => placeRing(checkpoint, aerial, aerialGlow, index));
  for (const mesh of [ground, aerial, groundGlow, aerialGlow, groundColumn]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, rings, ground, aerial, groundGlow, aerialGlow, groundColumn };
}

function writeRing(view: CheckpointView, marker: THREE.Object3D): void {
  const aerial = Boolean(marker.userData.aerial);
  const mesh = aerial ? view.aerial : view.ground;
  const glow = aerial ? view.aerialGlow : view.groundGlow;
  const index = marker.userData.slot as number;
  const scale = marker.visible ? marker.scale.x : 0.0001;
  dummy.position.copy(marker.position);
  dummy.scale.setScalar(scale);
  layFlat(marker.rotation.y, Math.PI / 2);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
  layFlat(marker.rotation.y, -Math.PI / 2);
  dummy.updateMatrix();
  glow.setMatrixAt(index, dummy.matrix);
  mesh.instanceMatrix.needsUpdate = true;
  glow.instanceMatrix.needsUpdate = true;
  if (!aerial) {
    dummy.position.set(marker.position.x, marker.position.y + 1.05, marker.position.z);
    dummy.quaternion.identity();
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    view.groundColumn.setMatrixAt(index, dummy.matrix);
    view.groundColumn.instanceMatrix.needsUpdate = true;
  }
}

export function markCheckpointCollected(view: CheckpointView, id: string): void {
  const ring = view.rings.get(id);
  if (!ring) return;
  ring.visible = false;
  writeRing(view, ring);
}

export function resetCheckpointMarkers(view: CheckpointView): void {
  for (const ring of view.rings.values()) {
    ring.visible = true;
    ring.scale.setScalar(1);
    writeRing(view, ring);
  }
}

export function pulseCheckpoints(view: CheckpointView, time: number): void {
  for (const ring of view.rings.values()) {
    if (!ring.visible) continue;
    ring.rotation.y = time * 0.7;
    const pulse = 1 + Math.sin(time * 2.4 + ring.position.x) * 0.04;
    ring.scale.setScalar(pulse);
    writeRing(view, ring);
  }
}
