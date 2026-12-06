// RBJ cookbook biquads + streaming cascade (stateful, for block processing).

export interface BiquadCoefs { b0: number; b1: number; b2: number; a1: number; a2: number }

export function biquad(type: 'lowpass' | 'highpass' | 'peaking', f: number, q: number, sr: number, gainDb = 0): BiquadCoefs {
  const w = (2 * Math.PI * f) / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (type === 'lowpass') {
    b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
  } else if (type === 'highpass') {
    b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
  } else {
    const A = Math.pow(10, gainDb / 40);
    b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Stateful cascade of biquads, processes one sample at a time. */
export class BiquadCascade {
  private st: Float64Array;
  constructor(private readonly c: BiquadCoefs[]) { this.st = new Float64Array(c.length * 4); }
  reset(): void { this.st.fill(0); }
  process(x: number): number {
    const st = this.st;
    let v = x;
    for (let i = 0; i < this.c.length; i++) {
      const f = this.c[i], o = i * 4;
      const y = f.b0 * v + f.b1 * st[o] + f.b2 * st[o + 1] - f.a1 * st[o + 2] - f.a2 * st[o + 3];
      st[o + 1] = st[o]; st[o] = v; st[o + 3] = st[o + 2]; st[o + 2] = y;
      v = y;
    }
    return v;
  }
}

/** Tuner pre-filter: HPF 120 Hz (2nd order) + LPF fc (4th order Butterworth). */
export function tunerPrefilter(sr: number, lowpassHz = 1500): BiquadCascade {
  return new BiquadCascade([
    biquad('highpass', 120, Math.SQRT1_2, sr),
    biquad('lowpass', lowpassHz, 0.5412, sr),
    biquad('lowpass', lowpassHz, 1.3066, sr),
  ]);
}
