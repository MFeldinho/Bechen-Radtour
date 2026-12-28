export interface JumpRamp {
  id: string;
  name: string;
  x: number;
  z: number;
  headingDeg: number;
  lengthM: number;
  widthM: number;
  heightM: number;
}

/** Sichtbare Sprungrampen an Straßen und Hügeln in Bechen. */
export const JUMP_RAMPS: JumpRamp[] = [
  { id: "ramp-esel", name: "Rampe Eselplatz", x: 6, z: 48, headingDeg: 156, lengthM: 7.5, widthM: 3.2, heightM: 1.35 },
  { id: "ramp-kirche", name: "Rampe Kirchweg", x: -168, z: 36, headingDeg: 210, lengthM: 7.2, widthM: 3.0, heightM: 1.25 },
  { id: "ramp-schule", name: "Rampe Schulweg", x: 128, z: -62, headingDeg: 42, lengthM: 7.4, widthM: 3.1, heightM: 1.3 },
  { id: "ramp-mitte", name: "Rampe Dorfmitte", x: 28, z: 96, headingDeg: 168, lengthM: 7.0, widthM: 3.0, heightM: 1.2 },
  { id: "ramp-sued", name: "Rampe Kölner Straße Süd", x: -168, z: 860, headingDeg: 172, lengthM: 8.0, widthM: 3.4, heightM: 1.45 },
  { id: "ramp-ost", name: "Rampe Osthang", x: 310, z: -180, headingDeg: 78, lengthM: 7.6, widthM: 3.1, heightM: 1.4 },
  { id: "ramp-wald", name: "Rampe Waldweg", x: -340, z: 210, headingDeg: 210, lengthM: 7.1, widthM: 2.8, heightM: 1.28 },
];

export function rampLocalOffset(ramp: JumpRamp, x: number, z: number): { along: number; side: number } {
  const rad = (ramp.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fz = -Math.cos(rad);
  const dx = x - ramp.x;
  const dz = z - ramp.z;
  return {
    along: dx * fx + dz * fz,
    side: dx * fz - dz * fx,
  };
}

export function findRampAt(x: number, z: number, ramps: readonly JumpRamp[] = JUMP_RAMPS): JumpRamp | null {
  for (const ramp of ramps) {
    const { along, side } = rampLocalOffset(ramp, x, z);
    if (Math.abs(along) <= ramp.lengthM * 0.5 && Math.abs(side) <= ramp.widthM * 0.55) {
      return ramp;
    }
  }
  return null;
}

export function rampSurfaceHeight(ramp: JumpRamp, x: number, z: number, groundHeight: number): number {
  const { along } = rampLocalOffset(ramp, x, z);
  const t = (along + ramp.lengthM * 0.5) / ramp.lengthM;
  const clamped = Math.min(1, Math.max(0, t));
  return groundHeight + ramp.heightM * clamped;
}

export function launchFromRamp(speedMps: number, ramp: JumpRamp): number {
  const slope = ramp.heightM / ramp.lengthM;
  return Math.max(3.2, Math.min(13.5, speedMps * (0.42 + slope * 1.8)));
}
