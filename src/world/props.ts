import * as THREE from "three";
import { CHECKPOINTS, type Checkpoint } from "../game/checkpoints";
import { JUMP_RAMPS, type JumpRamp } from "../game/ramps";
import { eselCheckpointRing } from "./landmarks";

export interface CheckpointView {
  group: THREE.Group;
  rings: Map<string, THREE.Object3D>;
}

export function createRamps(sample: (x: number, z: number) => number): THREE.Group {
  const root = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.78, metalness: 0.04 });
  const dirt = new THREE.MeshStandardMaterial({ color: 0x5c4a38, roughness: 0.94 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x5a3c24, roughness: 0.74 });
  for (const ramp of JUMP_RAMPS) {
    root.add(makeRamp(ramp, sample, wood, dirt, rail));
  }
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
  return group;
}

export function createCheckpoints(sample: (x: number, z: number) => number): CheckpointView {
  const group = new THREE.Group();
  const rings = new Map<string, THREE.Object3D>();
  for (const checkpoint of CHECKPOINTS) {
    const ring = makeRing(checkpoint, sample);
    rings.set(checkpoint.id, ring);
    group.add(ring);
  }
  return { group, rings };
}

function makeRing(checkpoint: Checkpoint, sample: (x: number, z: number) => number): THREE.Object3D {
  const ringAt =
    checkpoint.poiId === "esel" && !checkpoint.aerial ? eselCheckpointRing() : { x: checkpoint.x, z: checkpoint.z };
  const ground = sample(ringAt.x, ringAt.z);
  const color = checkpoint.aerial ? 0x7bdff2 : 0x80ed99;
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.82,
    roughness: 0.3,
  });
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(checkpoint.aerial ? 2.6 : 1.55, 0.12, 10, 28), material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(ringAt.x, ground + checkpoint.heightOffsetM, ringAt.z);
  mesh.userData.checkpointId = checkpoint.id;
  return mesh;
}

export function markCheckpointCollected(view: CheckpointView, id: string): void {
  const ring = view.rings.get(id);
  if (ring) {
    ring.visible = false;
  }
}

export function resetCheckpointMarkers(view: CheckpointView): void {
  for (const ring of view.rings.values()) {
    ring.visible = true;
  }
}

export function pulseCheckpoints(view: CheckpointView, time: number): void {
  for (const ring of view.rings.values()) {
    if (!ring.visible) continue;
    ring.rotation.z = time * 0.8;
    ring.position.y += Math.sin(time * 2.2 + ring.position.x) * 0.002;
  }
}
