// String-switch set (QA 90_review_qa '상2'): previous string still ringing (natural decay)
// when the next string is plucked. 12 ordered pairs x previous-string level -6/-12/-20 dB
// x clean / SNR 20 dB x standard / low-G.
import { createTuner, type TunerResult } from '../../src/dsp/tuner.ts';
import type { Tuning } from '../../src/dsp/tuning.ts';
import { karplusStrong, addNoise, mulberry32, openStringHz, type OpenString } from '../gen/index.ts';

export const SWITCH_REL_DB = [-6, -12, -20];
export const SWITCH_SNR: (number | null)[] = [null, 20];
const TUNING_STRINGS: Record<Tuning, OpenString[]> = {
  standard: ['G4', 'C4', 'E4', 'A4'],
  lowG: ['G3', 'C4', 'E4', 'A4'],
};
const LEAD = 0.3;
const AFTER = 1.6; // seconds analysed after the switch
const WIN: [number, number] = [0.3, 1.5];
const BLOCK = 128;

export interface SwitchClipResult {
  id: string; tuning: Tuning; from: string; to: string; relDb: number; snr: number | null; seed: number;
  responseSec: number | null; frames: number; correctFrames: number; maxErrCents: number | null; wrongShown: string[];
}

function rms(x: Float32Array, a: number, b: number) {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

export function runSwitchClip(tuning: Tuning, a: OpenString, b: OpenString, relDb: number, snr: number | null, seed: number, sr: number): SwitchClipResult {
  const rng = mulberry32(seed * 104729 + relDb * 31 + (snr ?? 0) * 7 + a.charCodeAt(0) * 13 + b.charCodeAt(0) * 17 + (tuning === 'lowG' ? 5 : 0) + sr);
  const offA = -20 + 40 * rng(), offB = -40 + 80 * rng();
  const gap = 0.4 + 0.5 * rng();
  const fA = openStringHz(a, 440) * Math.pow(2, offA / 1200);
  const fB = openStringHz(b, 440) * Math.pow(2, offB / 1200);
  const A = karplusStrong({ f0: fA, sampleRate: sr, duration: gap + AFTER + 0.1, seed: seed * 7 + 1, decay: 0.996 + 0.003 * rng(), pickPos: 0.1 + 0.2 * rng(), B: 1e-5 });
  const Bn = karplusStrong({ f0: fB, sampleRate: sr, duration: AFTER + 0.1, seed: seed * 7 + 2, decay: 0.996 + 0.003 * rng(), pickPos: 0.1 + 0.2 * rng(), B: 1e-5 });
  const lead = Math.round(LEAD * sr), at = lead + Math.round(gap * sr), w = Math.round(0.1 * sr);
  // scale previous string so that its level just before the switch is relDb below the new pluck
  const gA = (rms(Bn, 0, w) * Math.pow(10, relDb / 20)) / rms(A, at - lead - w, at - lead);
  const x = new Float32Array(at + Bn.length);
  for (let i = 0; i < A.length && lead + i < x.length; i++) x[lead + i] = A[i] * gA;
  for (let i = 0; i < Bn.length; i++) x[at + i] += Bn[i];
  let input: Float32Array = x;
  if (snr !== null) input = addNoise(x, { snrDb: snr, kind: seed % 2 ? 'white' : 'pink', seed: seed * 3 + 1, refRange: [at, at + Math.round(1.5 * sr)] }).mixed;

  const t = createTuner({ sampleRate: sr, tuning, a4: 440 });
  const ts = at / sr;
  const name = b[0];
  let responseSec: number | null = null, run3 = 0, frames = 0, correct = 0, maxErr: number | null = null;
  const wrong = new Set<string>();
  for (let i = 0; i < input.length; i += BLOCK) {
    const r: TunerResult | null = t.push(input.subarray(i, Math.min(input.length, i + BLOCK)));
    if (!r || r.time < ts) continue;
    const dt = r.time - ts;
    const ok = r.string?.label === b && r.cents !== null && Math.abs(r.cents - offB) <= 3;
    if (responseSec === null) {
      run3 = ok ? run3 + 1 : 0;
      if (run3 >= 3) responseSec = dt;
    }
    if (dt >= WIN[0] && dt <= WIN[1]) {
      frames++;
      if (r.string?.label === b) {
        correct++;
        const e = Math.abs((r.cents ?? 0) - offB);
        maxErr = Math.max(maxErr ?? 0, e);
      } else wrong.add(r.string?.label ?? 'none');
    }
  }
  return {
    id: `${tuning}:${a}->${b}@${relDb}dB/${snr ?? 'clean'}/s${seed}/${sr}`, tuning, from: a, to: b, relDb, snr, seed,
    responseSec, frames, correctFrames: correct, maxErrCents: maxErr, wrongShown: [...wrong],
  };
  void name;
}

export function runSwitchSet(seeds: number[], rates = [48000, 44100]): SwitchClipResult[] {
  const out: SwitchClipResult[] = [];
  let k = 0;
  for (const tuning of ['standard', 'lowG'] as Tuning[]) {
    const strs = TUNING_STRINGS[tuning];
    for (const a of strs) for (const b of strs) {
      if (a === b) continue;
      for (const relDb of SWITCH_REL_DB) for (const snr of SWITCH_SNR) for (const seed of seeds) {
        out.push(runSwitchClip(tuning, a, b, relDb, snr, seed, rates[k++ % rates.length]));
      }
    }
  }
  return out;
}

export function summarizeSwitch(rs: SwitchClipResult[]) {
  const resp = rs.map((r) => r.responseSec ?? Infinity).sort((p, q) => p - q);
  const p = (q: number) => resp[Math.min(resp.length - 1, Math.floor(q * resp.length))];
  const frames = rs.reduce((s, r) => s + r.frames, 0), correct = rs.reduce((s, r) => s + r.correctFrames, 0);
  const errs = rs.map((r) => r.maxErrCents ?? Infinity);
  const r3 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
  return {
    clips: rs.length,
    noResponse: rs.filter((r) => r.responseSec === null).length,
    responseP50: r3(p(0.5)), responseP95: r3(p(0.95)), responseMax: r3(resp[resp.length - 1]),
    correctStringRate: r3(correct / Math.max(1, frames)),
    clipsBelow95pct: rs.filter((r) => r.correctFrames < 0.95 * r.frames).length,
    clipsMaxErrOver3c: errs.filter((e) => e > 3).length,
  };
}
