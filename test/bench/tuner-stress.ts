// Multi-string stress sets (QA 90_review_qa_r2 신1·신2):
//   seq3   : three different open strings plucked in a row (target = third), gaps 0.35 / 0.6 s
//   strum  : four-string down strum, then one string (target)
//   loud   : two-string switch with the previous string -3 / 0 / +6 dB relative to the new pluck
// Each clip is evaluated in auto mode and in locked-string mode (lock = target string).
import { createTuner, type TunerResult } from '../../src/dsp/tuner.ts';
import { openStrings, type Tuning } from '../../src/dsp/tuning.ts';
import { karplusStrong, addNoise, mulberry32, openStringHz, type OpenString } from '../gen/index.ts';
import { tunerPrefilter } from '../../src/dsp/biquad.ts';

const STR: Record<Tuning, OpenString[]> = { standard: ['G4', 'C4', 'E4', 'A4'], lowG: ['G3', 'C4', 'E4', 'A4'] };
const LEAD = 0.3;
const AFTER = 1.6;
const BLOCK = 128;
export const WRONG_FROM = 0.15; // previous display may be held this long after the target pluck
export const WIN: [number, number] = [0.3, 1.5];

interface Pluck { s: OpenString; cents: number; t: number; gainDb: number }
export interface Scenario {
  id: string; set: 'seq3' | 'strum' | 'loud'; tuning: Tuning; plucks: Pluck[]; target: number; snr: number | null; sr: number; seed: number;
  /** loud set: in-band (tuner prefilter) RMS of the previous string over 0.1 s before the switch,
   *  relative to the new string over 0.05-0.15 s after it */
  prevRelDb?: number;
}

export interface ModeResult {
  responseSec: number | null; frames: number; correct: number; wrong: number; far: number; unsure: number; none: number;
  errs: number[]; wrongShown: string[];
}
export interface StressResult { sc: Scenario; auto: ModeResult; locked: ModeResult }

function rms(x: Float32Array, a: number, b: number) {
  let s = 0;
  for (let i = Math.max(0, a); i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

export function render(sc: Scenario): { x: Float32Array; tTarget: number } {
  const sr = sc.sr;
  const tg = sc.plucks[sc.target];
  const end = tg.t + AFTER;
  const x = new Float32Array(Math.round((LEAD + end) * sr));
  const rng = mulberry32(sc.seed * 7717 + sc.plucks.length);
  const sigs = sc.plucks.map((p, k) => {
    const f0 = openStringHz(p.s, 440) * Math.pow(2, p.cents / 1200);
    return karplusStrong({ f0, sampleRate: sr, duration: end - p.t + 0.05, seed: sc.seed * 31 + k, decay: 0.996 + 0.003 * rng(), pickPos: 0.1 + 0.2 * rng(), B: 1e-5, peak: 0.5 * Math.pow(10, p.gainDb / 20) });
  });
  if (sc.prevRelDb !== undefined) {
    const f1 = tunerPrefilter(sr), f2 = tunerPrefilter(sr);
    const prev = sigs[0].map((v) => f1.process(v)), next = sigs[1].map((v) => f2.process(v));
    const sw = Math.round((tg.t - sc.plucks[0].t) * sr), w = Math.round(0.1 * sr);
    const g = (rms(next, Math.round(0.05 * sr), Math.round(0.15 * sr)) * Math.pow(10, sc.prevRelDb / 20)) / rms(prev, sw - w, sw);
    sigs[0] = sigs[0].map((v) => v * g);
  }
  // a string that is plucked again stops its previous vibration (5 ms fade), as on a real instrument
  sc.plucks.forEach((p, k) => {
    const next = sc.plucks.findIndex((q, j) => j > k && q.s === p.s);
    if (next < 0) return;
    const stop = Math.round((sc.plucks[next].t - p.t) * sr), fade = Math.round(0.005 * sr);
    for (let i = stop; i < sigs[k].length; i++) sigs[k][i] *= Math.max(0, 1 - (i - stop) / fade);
  });
  sc.plucks.forEach((p, k) => {
    const at = Math.round((LEAD + p.t) * sr);
    const y = sigs[k];
    for (let i = 0; i < y.length && at + i < x.length; i++) x[at + i] += y[i];
  });
  const at = Math.round((LEAD + tg.t) * sr);
  if (sc.snr === null) return { x, tTarget: LEAD + tg.t };
  const { mixed } = addNoise(x, { snrDb: sc.snr, kind: sc.seed % 2 ? 'white' : 'pink', seed: sc.seed * 5 + 3, refRange: [at, Math.min(x.length, at + Math.round(1.5 * sr))] });
  return { x: mixed, tTarget: LEAD + tg.t };
}

function evaluate(sc: Scenario, x: Float32Array, tT: number, lock: boolean): ModeResult {
  const t = createTuner({ sampleRate: sc.sr, tuning: sc.tuning, a4: 440 });
  const tg = sc.plucks[sc.target];
  if (lock) {
    const idx = openStrings(sc.tuning).find((s) => s.label === tg.s)!.number;
    t.setLockedString(idx);
  }
  const r0: ModeResult = { responseSec: null, frames: 0, correct: 0, wrong: 0, far: 0, unsure: 0, none: 0, errs: [], wrongShown: [] };
  const wrongSet = new Set<string>();
  let run3 = 0;
  for (let i = 0; i < x.length; i += BLOCK) {
    const r: TunerResult | null = t.push(x.subarray(i, Math.min(x.length, i + BLOCK)));
    if (!r || r.time < tT) continue;
    const dt = r.time - tT;
    const okStr = r.string?.label === tg.s;
    const ok = okStr && r.cents !== null && Math.abs(r.cents - tg.cents) <= 3 && r.status !== 'far';
    if (r0.responseSec === null) { run3 = ok ? run3 + 1 : 0; if (run3 >= 3) r0.responseSec = dt; }
    const shown = r.string !== null && r.cents !== null && r.status !== 'none' && r.status !== 'unsure';
    if (dt >= WRONG_FROM && shown) {
      if (!okStr) { r0.wrong++; wrongSet.add(`${r.string!.label}${r.cents! >= 0 ? '+' : ''}${Math.round(r.cents!)}`); }
      else if (r.status === 'far') { r0.far++; wrongSet.add(`${r.string!.label}${Math.round(r.cents!)}far`); }
    }
    if (dt >= WIN[0] && dt <= WIN[1]) {
      r0.frames++;
      if (r.status === 'unsure') r0.unsure++;
      else if (!shown) r0.none++;
      else if (okStr) {
        const e = Math.abs(r.cents! - tg.cents);
        r0.errs.push(e);
        // round 2 (14_dev_A 7장): the label alone is always right in locked mode, so a frame
        // counts as correct only when the reading is also within ±50 c of the truth
        if (e <= 50) r0.correct++;
      }
    }
  }
  r0.wrongShown = [...wrongSet].slice(0, 6);
  return r0;
}

export function runScenario(sc: Scenario): StressResult {
  const { x, tTarget } = render(sc);
  return { sc, auto: evaluate(sc, x, tTarget, false), locked: evaluate(sc, x, tTarget, true) };
}

/** Build the three stress sets for the given seeds. */
export function buildStress(seeds: number[]): Scenario[] {
  const out: Scenario[] = [];
  let k = 0;
  const rates = [48000, 44100];
  for (const seed of seeds) {
    for (const tuning of ['standard', 'lowG'] as Tuning[]) {
      const S = STR[tuning];
      for (const snr of [null, 20] as (number | null)[]) {
        // seq3: all ordered triples of distinct strings, two gaps
        for (const a of S) for (const b of S) for (const c of S) {
          if (a === b || b === c || a === c) continue;
          for (const gap of [0.35, 0.6]) {
            const rng = mulberry32(seed * 1009 + k);
            const cents = () => Math.round(-30 + 60 * rng());
            const g = () => -3 + 6 * rng();
            out.push({ id: `seq3:${tuning}:${a}>${b}>${c}@${gap}/${snr ?? 'clean'}/s${seed}`, set: 'seq3', tuning, snr, seed, sr: rates[k++ % 2], target: 2,
              plucks: [{ s: a, cents: cents(), t: 0, gainDb: g() }, { s: b, cents: cents(), t: gap, gainDb: g() }, { s: c, cents: cents(), t: 2 * gap, gainDb: g() }] });
          }
        }
        // strum then one string
        for (const c of S) for (const strumDb of [-12, -6]) {
          const rng = mulberry32(seed * 2003 + k);
          const dt = 0.008 + 0.012 * rng();
          const tOne = 0.6 + 0.4 * rng();
          const plucks: Pluck[] = S.map((s, i) => ({ s, cents: Math.round(-20 + 40 * rng()), t: i * dt, gainDb: strumDb }));
          plucks.push({ s: c, cents: Math.round(-30 + 60 * rng()), t: tOne, gainDb: 0 });
          out.push({ id: `strum:${tuning}:GCEA(${strumDb}dB)>${c}/${snr ?? 'clean'}/s${seed}`, set: 'strum', tuning, snr, seed, sr: rates[k++ % 2], target: 4, plucks });
        }
        // loud previous string: -3 / 0 / +6 dB in the tuner band at the switch
        for (const a of S) for (const b of S) {
          if (a === b) continue;
          for (const rel of [-3, 0, 6]) {
            const rng = mulberry32(seed * 3001 + k);
            const gap = 0.4 + 0.5 * rng();
            out.push({ id: `loud:${tuning}:${a}>${b}@${rel}dB/${snr ?? 'clean'}/s${seed}`, set: 'loud', tuning, snr, seed, sr: rates[k++ % 2], target: 1,
              prevRelDb: rel, plucks: [{ s: a, cents: Math.round(-20 + 40 * rng()), t: 0, gainDb: 0 }, { s: b, cents: Math.round(-30 + 60 * rng()), t: gap, gainDb: 0 }] });
          }
        }
      }
    }
  }
  return out;
}

export function summarizeMode(rs: ModeResult[]) {
  const resp = rs.map((r) => r.responseSec ?? Infinity).sort((p, q) => p - q);
  const errs = rs.flatMap((r) => r.errs).sort((p, q) => p - q);
  const q = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null);
  const r3 = (v: number | null) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);
  const frames = rs.reduce((s, r) => s + r.frames, 0);
  return {
    clips: rs.length,
    wrongFrames: rs.reduce((s, r) => s + r.wrong, 0),
    farFrames: rs.reduce((s, r) => s + r.far, 0),
    clipsWithWrongOrFar: rs.filter((r) => r.wrong + r.far > 0).length,
    noResponse: rs.filter((r) => r.responseSec === null).length,
    responseP50: r3(q(resp, 0.5)), responseP95: r3(q(resp, 0.95)),
    correctRate: r3(rs.reduce((s, r) => s + r.correct, 0) / Math.max(1, frames)),
    unsureRate: r3(rs.reduce((s, r) => s + r.unsure, 0) / Math.max(1, frames)),
    noneRate: r3(rs.reduce((s, r) => s + r.none, 0) / Math.max(1, frames)),
    centsP95: r3(q(errs, 0.95)), centsMax: r3(errs.length ? errs[errs.length - 1] : null),
  };
}
