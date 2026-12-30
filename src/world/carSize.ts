export type CarKind = 0 | 1 | 2 | 3;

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
  { length: 4.12, width: 1.74, height: 1.42, wheelRadius: 0.31, wheelWidth: 0.22, axle: 1.22, halfTrack: 0.82 },
  { length: 4.68, width: 1.82, height: 1.48, wheelRadius: 0.32, wheelWidth: 0.22, axle: 1.38, halfTrack: 0.86 },
  { length: 4.78, width: 1.9, height: 1.68, wheelRadius: 0.35, wheelWidth: 0.24, axle: 1.42, halfTrack: 0.9 },
  { length: 5.22, width: 1.96, height: 1.96, wheelRadius: 0.34, wheelWidth: 0.24, axle: 1.58, halfTrack: 0.92 },
];

export function carSpec(kind: number): CarSpec {
  return SPECS[kind % 4]!;
}
