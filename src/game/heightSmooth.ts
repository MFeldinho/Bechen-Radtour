export interface HeightSmoother {
  value: number | null;
  lastValid: number | null;
}

export function createHeightSmoother(): HeightSmoother {
  return { value: null, lastValid: null };
}

export function smoothHeight(
  smoother: HeightSmoother,
  sample: number | undefined,
  dt: number,
  follow = 8,
): number | null {
  if (typeof sample === "number" && Number.isFinite(sample)) {
    smoother.lastValid = sample;
  }
  const target = smoother.lastValid;
  if (target === null) {
    return smoother.value;
  }
  if (smoother.value === null) {
    smoother.value = target;
    return smoother.value;
  }
  const alpha = 1 - Math.exp(-follow * Math.max(dt, 0));
  smoother.value = smoother.value + (target - smoother.value) * alpha;
  return smoother.value;
}
