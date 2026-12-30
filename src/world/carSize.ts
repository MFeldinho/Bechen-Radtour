export type CarKind = 0 | 1 | 2;

export interface PlateMount {
  y: number;
  z: number;
}

export interface CarSpec {
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  wheelWidth: number;
  axle: number;
  axleFront: number;
  axleRear: number;
  halfTrack: number;
  plateFront: PlateMount;
  plateRear: PlateMount;
}

const SPECS: CarSpec[] = [
  {
    length: 4.3,
    width: 1.82,
    height: 1.45,
    wheelRadius: 0.33,
    wheelWidth: 0.24,
    axle: 1.296,
    axleFront: 1.352,
    axleRear: 1.241,
    halfTrack: 0.787,
    plateFront: { y: 0.41, z: -2.088 },
    plateRear: { y: 0.631, z: 2.093 },
  },
  {
    length: 4.3,
    width: 1.82,
    height: 1.45,
    wheelRadius: 0.33,
    wheelWidth: 0.24,
    axle: 1.242,
    axleFront: 1.218,
    axleRear: 1.267,
    halfTrack: 0.736,
    plateFront: { y: 0.389, z: -2.13 },
    plateRear: { y: 0.61, z: 2.082 },
  },
  {
    length: 4.4,
    width: 1.82,
    height: 1.65,
    wheelRadius: 0.33,
    wheelWidth: 0.24,
    axle: 1.342,
    axleFront: 1.377,
    axleRear: 1.308,
    halfTrack: 0.725,
    plateFront: { y: 0.448, z: -2.14 },
    plateRear: { y: 0.666, z: 2.143 },
  },
];

export function carSpec(kind: number): CarSpec {
  return SPECS[((kind % 3) + 3) % 3]!;
}
