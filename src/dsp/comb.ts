// Harmonic cancellation comb: y[n] = x[n] - x[n - fs/f] (fractional delay, 4-point Lagrange).
// Nulls f and all of its harmonics; any other periodic signal keeps its period (LTI filter),
// so a pitch tracker on the output sees only the remaining notes.

export function combCancel(x: Float32Array, out: Float32Array, sampleRate: number, f: number): void {
  const P = sampleRate / f;
  const n0 = Math.floor(P), d = P - n0;
  const wm1 = (-d * (d - 1) * (d - 2)) / 6;
  const w0 = ((d + 1) * (d - 1) * (d - 2)) / 2;
  const w1 = (-(d + 1) * d * (d - 2)) / 2;
  const w2 = ((d + 1) * d * (d - 1)) / 6;
  const start = n0 + 2;
  for (let n = 0; n < Math.min(start, x.length); n++) out[n] = 0;
  for (let n = start; n < x.length; n++) {
    const m = n - n0;
    const delayed = wm1 * x[m + 1] + w0 * x[m] + w1 * x[m - 1] + w2 * x[m - 2];
    out[n] = x[n] - delayed;
  }
}

/** Number of leading samples invalidated by cancelling f (at sampleRate). */
export function combLatency(sampleRate: number, f: number): number {
  return Math.floor(sampleRate / f) + 3;
}
