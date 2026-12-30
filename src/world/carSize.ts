export type CarKind = 0 | 1 | 2;

export interface CarSpec {
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  wheelWidth: number;
  axle: number;
  halfTrack: number;
}

const SPECS: CarSpec[] = [
  { length: 4.3, width: 1.8, height: 1.259, wheelRadius: 0.272, wheelWidth: 0.198, axle: 1.344, halfTrack: 0.783 },
  { length: 4.3, width: 1.8, height: 1.172, wheelRadius: 0.261, wheelWidth: 0.19, axle: 1.27, halfTrack: 0.744 },
  { length: 4.4, width: 1.8, height: 1.303, wheelRadius: 0.279, wheelWidth: 0.203, axle: 1.377, halfTrack: 0.719 },
];

export function carSpec(kind: number): CarSpec {
  return SPECS[((kind % 3) + 3) % 3]!;
}
