// Streaming tuner engine. Input: PCM Float32Array blocks of any length (typically 128).
// Independent of the audio source (Web Audio worklet, native plugin, test generator).
//
// Modes
//  - auto (default): finds the plucked string. Previously displayed notes that keep ringing are
//    removed with harmonic combs; when more than one note is left unexplained, or a large
//    deviation is not yet stable, the result is status 'unsure' (no value shown).
//  - locked string: setLockedString(n) searches only ±LOCK_RANGE_CENTS around string n's target
//    (spectral peak), ignoring every other string.
import { yinFrame, type YinResult } from './pitch.ts';
import { combCancel } from './comb.ts';
import { fft } from './fft.ts';
import { tunerPrefilter } from './biquad.ts';
import { openStrings, stringHz, centsBetween, type Tuning, type OpenString } from './tuning.ts';

export interface TunerOptions {
  sampleRate: number;
  tuning: Tuning;
  a4?: number; // reference pitch, default 440
  /** calibrated noise floor (dBFS). If omitted, an adaptive floor estimate is used. */
  noiseFloorDb?: number;
  frameSize?: number; // default: next pow2 of 80 ms (4096 @ 44.1/48 kHz)
  hop?: number; // default frameSize / 4
  /** start in locked-string mode (string number 1..4, 1 = A string) */
  lockedString?: number | null;
}

/**
 * none   : no usable signal
 * low/ok/high : within ±50 cents of the shown string
 * far    : more than 50 cents from the nearest string (stable for FAR_STABLE_SEC in auto mode)
 * unsure : several strings are ringing or the reading is not stable yet — show
 *          "여러 줄이 울립니다. 한 줄씩 튕기세요" and no value (frequency/string/cents are null)
 */
export type TunerStatus = 'none' | 'low' | 'ok' | 'high' | 'far' | 'unsure';
export type UnsureReason = 'multi' | 'settling';

export interface TunerResult {
  time: number; // seconds of audio consumed so far
  status: TunerStatus;
  unsure: UnsureReason | null; // why status === 'unsure'
  held: boolean; // showing the last stable value after the signal faded
  locked: number | null; // locked string number, null in auto mode
  frequency: number | null; // smoothed f0 (Hz)
  string: { number: number; name: string; label: string; frequency: number } | null;
  cents: number | null; // deviation from the string target
  semitones: number | null; // rounded semitone offset when status === 'far'
  inTune: boolean; // within ±OK_CENTS for >= IN_TUNE_SEC
  /**
   * Locked mode only: nothing near the locked string, but another open string is clearly ringing
   * (periodic, within ±OTHER_STRING_CENTS of it, for OTHER_STRING_FRAMES analyses in a row).
   * The UI tells the player which string it heard and how to unlock. null/undefined otherwise.
   */
  otherString?: number | null;
  raw: { frequency: number | null; aperiodicity: number; rmsDb: number; voiced: boolean; guarded: boolean };
}

export interface Tuner {
  push(block: Float32Array): TunerResult | null;
  reset(): void;
  setTuning(t: Tuning): void;
  setA4(a4: number): void;
  setNoiseFloorDb(db: number | undefined): void;
  /** Lock to one string (1..4, 1 = A, 4 = G) or null for auto. Throws on other values. */
  setLockedString(n: number | null): void;
  getLockedString(): number | null;
  readonly frameSize: number;
  readonly hop: number;
}

// Rules from 11_plan 1.2
export const OK_CENTS = 3;
export const IN_TUNE_SEC = 0.5;
export const HOLD_SEC = 0.8;
export const MAX_APERIODICITY = 0.1; // plan 1.2 says 0.2; 0.1 measured to reject noise-driven subharmonics (see 14_dev_A.md)
export const GATE_ABOVE_FLOOR_DB = 12;
export const ABS_MIN_DB = -60; // absolute minimum level for a voiced frame
export const FAR_STABLE_SEC = 0.4; // auto mode: a >50-cent reading must hold this long before it is shown
export const LOCK_RANGE_CENTS = 250;
const MEDIAN_LEN = 5;
const MEDIAN_MIN_VALID = 3;
const STRING_SWITCH_FRAMES = 2;
const ADAPTIVE_RISE_DB_PER_SEC = 3;
// Onset (new pluck): energy of a 256-sample chunk vs the mean of the chunks 2..6 before it.
const ONSET_CHUNK = 256;
const ONSET_RISE_DB = 3;
const ONSET_MIN_GAP_SEC = 0.1;
// Onset of a different note hidden under louder ringing notes: level of the signal with all
// known notes cancelled rises by RESID_ONSET_RISE_DB over its minimum of the last frames.
const RESID_ONSET_RISE_DB = 6;
const RESID_ONSET_MIN_REL_DB = -12;
const RESID_HIST = 8;
// Harmonic-jump guard. Sub-harmonics (1/2, 1/3, 1/4) of the shown note are never accepted;
// 2, 3, 4, 3/2, 2/3 only right after a new pluck.
const ONSET_WINDOW_SEC = 0.15;
const SUB_RATIOS = [1 / 2, 1 / 3, 1 / 4];
const UP_RATIOS = [2, 3, 4, 3 / 2, 2 / 3];
const HARMONIC_TOL_CENTS = 50;
// String switch with ringing notes: the shown note D and up to MAX_KNOWN earlier notes are
// cancelled with combs; a periodic remainder after a new pluck is the new note.
const SWITCH_EVAL_START_SEC = 0.04;
const SWITCH_EVAL_END_SEC = 0.4;
const SWITCH_MIN_REL_DB = -15;
const SWITCH_MIN_DIST_CENTS = 80;
const REPLUCK_RISE_DB = 3;
// a re-pluck must explain the rise: with that note cancelled too, the remainder is this much weaker
const REPLUCK_EXPLAINED_DB = 6;
const KNOWN_MAX_SEC = 6;
const MAX_KNOWN = 2;
// Octave errors of the cancelled remainder (its fundamental is weakened by the combs): a new-note
// candidate far from every open string, or far above the highest one, is checked an octave lower.
const OCTAVE_CHECK_SEMIS = 7; // above highest open string + this: never accepted as it is
const OCTAVE_CHECK_CENTS = 150; // farther than this from every open string: try the lower octave // earlier notes kept besides D (3 notes in total)
// 'unsure' (several notes): remainder after cancelling the estimate and known notes is periodic
// and carries this much energy (comb gain ~ +3 dB included).
const MULTI_MAX_APERIODICITY = 0.6; // remainder periodic enough to be cancelled as another note (train seeds)
const MULTI_MIN_REL_DB = -6;
const OTHER_MIN_REL_DB = -25; // weaker remainders are ignored
// a strong remainder that is only loosely periodic (several notes mixed) also makes it unsure
const UNSURE_MAX_APERIODICITY = 0.6;
const MAX_OTHERS = 3;
const FAR_STABLE_CENTS = 30;
// A note that appears without a recent pluck (no display before, or a jump to another string)
// is an older string still ringing after the plucked one faded: it is not shown.
const ACQUIRE_ONSET_SEC = 1.0;
const GLIDE_CENTS = 60; // a continuous glide (peg turned while ringing) may cross to another string
// readings just past ±50 c (a string slightly more than a quarter tone off) are shown at once;
// only clearly larger deviations must be stable first
const FAR_SETTLE_CENTS = 60;
// Search range: lowest open string of the tuning minus LOW_LIMIT_SEMIS.
const LOW_LIMIT_SEMIS = 2.75;
const F_MAX = 1100;
const FRAME_SEC = 0.08; // 4096 @ 44.1/48 kHz
const HOP_DIV = 4; // hop 1024 @ 44.1/48 kHz (11_plan 2.2)
const PREFILTER_LP_HZ = 1500;
// locked mode (spectral)
const LOCK_ZERO_PAD = 4;
const LOCK_STRONG_DB = 20; // candidates within this of the strongest peak in range
const LOCK_MIN_PEAK_DB = 15; // peak above the median spectrum level around the range
export const OTHER_STRING_CENTS = 50; // locked mode: YIN pitch this close to another open string = 'other string'
export const OTHER_STRING_FRAMES = 4; // consecutive analyses (~85 ms at hop 1024 / 48 kHz) before reporting it

export function lowLimitHz(t: Tuning, a4 = 440): number {
  const lowest = Math.min(...openStrings(t).map((s) => stringHz(s, a4)));
  return lowest * Math.pow(2, -LOW_LIMIT_SEMIS / 12);
}

export function createTuner(opts: TunerOptions): Tuner {
  const sr = opts.sampleRate;
  let tuning = opts.tuning;
  let a4 = opts.a4 ?? 440;
  let calibratedFloor = opts.noiseFloorDb;
  let locked: number | null = null;
  let L = opts.frameSize ?? 1;
  if (!opts.frameSize) while (L < sr * FRAME_SEC) L <<= 1;
  const hop = opts.hop ?? Math.max(128, Math.round(L / HOP_DIV));

  const pre = tunerPrefilter(sr, PREFILTER_LP_HZ);
  const ring = new Float32Array(L);
  const frame = new Float32Array(L);
  const bufA = new Float32Array(L);
  const bufB = new Float32Array(L);
  // locked-mode FFT buffers
  const NF = L * LOCK_ZERO_PAD;
  const fre = new Float64Array(NF), fim = new Float64Array(NF), mag = new Float64Array(NF / 2);
  const hann = new Float64Array(L);
  for (let i = 0; i < L; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (L - 1));

  let writePos = 0, filled = 0, sinceHop = 0, total = 0;

  // smoothing / display state
  let hist: (number | null)[] = [];
  let adaptiveFloor = -90;
  let curString: OpenString | null = null;
  let pendingString: OpenString | null = null;
  let pendingCount = 0;
  let lastDisplay: { cents: number; freq: number; s: OpenString } | null = null;
  let lastValidTime = -Infinity;
  let okSince: number | null = null;
  let noHold = false; // after 'unsure' the previous value must not be held
  let farRef: number | null = null, farSince = 0;
  // onset / ringing-note state
  let lastOnset = -Infinity;
  let acquireFrom = 0; // stream start / mode change counts like a pluck for ACQUIRE_ONSET_SEC
  let chunkSq = 0, chunkN = 0;
  const chunkDb: number[] = [];
  let lastGate = ABS_MIN_DB;
  let pendingOnset: number | null = null;
  let pendingOnsetD: number | null = null; // displayed note when the pending onset was marked
  let shownFreq: number | null = null; // last value actually shown (not a 'settling' candidate)
  let known: { f: number; since: number; level: number; preLevel: number }[] = [];
  const residHist: number[] = [];
  let otherCand: number | null = null, otherCount = 0; // locked mode: other-string candidate

  function reset() {
    pre.reset(); ring.fill(0); writePos = 0; filled = 0; sinceHop = 0; total = 0;
    hist = []; adaptiveFloor = -90; curString = null; pendingString = null; pendingCount = 0;
    lastDisplay = null; lastValidTime = -Infinity; okSince = null; noHold = false; farRef = null;
    lastOnset = -Infinity; chunkSq = 0; chunkN = 0; chunkDb.length = 0; lastGate = ABS_MIN_DB;
    pendingOnset = null; pendingOnsetD = null; shownFreq = null; known = []; residHist.length = 0; acquireFrom = 0;
    otherCand = null; otherCount = 0;
  }
  function clearDisplay() {
    curString = null; pendingString = null; pendingCount = 0; lastDisplay = null; okSince = null;
    known = []; residHist.length = 0; farRef = null; shownFreq = null;
  }

  const levelDb = (x: Float32Array) => {
    let q = 0;
    for (let i = 0; i < x.length; i++) q += x[i] * x[i];
    return 10 * Math.log10(q / x.length + 1e-20);
  };
  const centsApart = (f: number, g: number) => Math.abs(1200 * Math.log2(f / g));
  const isVoiced = (r: YinResult, gate: number, maxAp = MAX_APERIODICITY) =>
    r.frequency !== null && r.rmsDb >= gate && r.aperiodicity <= maxAp;
  const yinOpts = () => ({ fMin: lowLimitHz(tuning, a4), fMax: F_MAX });

  /** Frame with the given notes cancelled (leading samples invalidated by the combs removed). */
  function cancelled(notes: number[]): Float32Array {
    let src: Float32Array = frame;
    let dst = bufA;
    let pad = 0;
    for (const f of notes) {
      combCancel(src, dst, sr, f);
      pad += Math.floor(sr / f) + 3;
      src = dst;
      dst = dst === bufA ? bufB : bufA;
    }
    // drop the samples invalidated by the combs; rounded up to 256 so only a few frame lengths occur
    return src.subarray(Math.min(L >> 1, Math.ceil(pad / 256) * 256));
  }
  const yinOf = (x: Float32Array) => yinFrame(x, sr, yinOpts());

  function nearest(f: number): OpenString {
    let best = openStrings(tuning)[0], bd = Infinity;
    for (const s of openStrings(tuning)) {
      const d = Math.abs(centsBetween(f, stringHz(s, a4)));
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  const stringDistCents = (f: number) => Math.min(...openStrings(tuning).map((s) => centsApart(f, stringHz(s, a4))));
  const highestOpenHz = () => Math.max(...openStrings(tuning).map((s) => stringHz(s, a4)));
  function lockedOpen(): OpenString | null {
    return locked === null ? null : openStrings(tuning).find((s) => s.number === locked) ?? null;
  }
  function switchTo(f: number, time: number) {
    hist = [1200 * Math.log2(f / a4)];
    curString = nearest(f); pendingString = null; pendingCount = 0; okSince = null; farRef = null;
    lastDisplay = { freq: f, s: curString, cents: centsBetween(f, stringHz(curString, a4)) };
    lastValidTime = time;
    noHold = false;
  }

  function onChunk(db: number, time: number) {
    if (chunkDb.length >= 6) {
      let ref = 0;
      for (let i = chunkDb.length - 6; i < chunkDb.length - 1; i++) ref += chunkDb[i];
      ref /= 5;
      if (db - ref >= ONSET_RISE_DB && db >= lastGate && time - lastOnset > ONSET_MIN_GAP_SEC) markOnset(time);
    }
    chunkDb.push(db);
    if (chunkDb.length > 8) chunkDb.shift();
  }
  function markOnset(time: number) {
    lastOnset = time;
    pendingOnset = time;
    pendingOnsetD = lastDisplay?.freq ?? null;
    for (const k of known) k.preLevel = k.level;
  }

  /** Locked mode: the other open string that YIN clearly hears (periodic, ±OTHER_STRING_CENTS), or null. */
  function otherCandidate(y: YinResult, gate: number, lk: OpenString): number | null {
    if (y.frequency === null || y.rmsDb < gate || y.aperiodicity > MAX_APERIODICITY) return null;
    const s = nearest(y.frequency);
    return s.number !== lk.number && centsApart(y.frequency, stringHz(s, a4)) <= OTHER_STRING_CENTS ? s.number : null;
  }
  /** f is (within 30 cents) one of the first 8 harmonics of f0 → a real partial of the ringing note */
  function isPartialOf(f: number, f0: number): boolean {
    const k = Math.round(f / f0);
    return k >= 1 && k <= 8 && centsApart(f, k * f0) <= 30;
  }
  /** Count the other-string candidate; report it once stable for OTHER_STRING_FRAMES analyses. */
  function countOther(cand: number | null): number | null {
    if (cand === null) { otherCand = null; otherCount = 0; return null; }
    if (cand === otherCand) otherCount++; else { otherCand = cand; otherCount = 1; }
    return otherCount >= OTHER_STRING_FRAMES ? cand : null;
  }

  /** Locked mode: strongest-near-target spectral peak within ±LOCK_RANGE_CENTS. */
  function lockedEstimate(target: number, gate: number, rmsDb: number): { f: number | null; snrDb: number } {
    fre.fill(0); fim.fill(0);
    for (let i = 0; i < L; i++) fre[i] = frame[i] * hann[i];
    fft(fre, fim);
    for (let k = 0; k < NF / 2; k++) mag[k] = 20 * Math.log10(Math.hypot(fre[k], fim[k]) + 1e-12);
    const binHz = sr / NF;
    const lo = Math.max(2, Math.floor((target * Math.pow(2, -LOCK_RANGE_CENTS / 1200)) / binHz));
    const hi = Math.min(NF / 2 - 2, Math.ceil((target * Math.pow(2, LOCK_RANGE_CENTS / 1200)) / binHz));
    // reference level: median over one octave each side
    const rlo = Math.max(1, Math.floor(target / 2 / binHz)), rhi = Math.min(NF / 2 - 1, Math.ceil((target * 2) / binHz));
    const ref = Array.from(mag.subarray(rlo, rhi)).sort((p, q) => p - q)[(rhi - rlo) >> 1];
    const peaks: { k: number; v: number }[] = [];
    for (let k = lo; k <= hi; k++) if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1]) peaks.push({ k, v: mag[k] });
    if (!peaks.length || rmsDb < gate) return { f: null, snrDb: -Infinity };
    const top = Math.max(...peaks.map((p) => p.v));
    let best: { k: number; v: number } | null = null, bd = Infinity;
    for (const p of peaks) {
      if (p.v < top - LOCK_STRONG_DB) continue;
      const d = Math.abs(1200 * Math.log2((p.k * binHz) / target));
      if (d < bd) { bd = d; best = p; }
    }
    if (!best || best.v - ref < LOCK_MIN_PEAK_DB) return { f: null, snrDb: best ? best.v - ref : -Infinity };
    const a = mag[best.k - 1], b = mag[best.k], c = mag[best.k + 1];
    const den = a - 2 * b + c;
    const sh = den < 0 ? (0.5 * (a - c)) / den : 0;
    return { f: (best.k + sh) * binHz, snrDb: best.v - ref };
  }

  function analyze(): TunerResult {
    const start = writePos;
    frame.set(ring.subarray(start), 0);
    frame.set(ring.subarray(0, start), L - start);
    const time = total / sr;
    const y = yinOf(frame);

    const hopSec = hop / sr;
    if (y.rmsDb < adaptiveFloor) adaptiveFloor = y.rmsDb;
    else adaptiveFloor += ADAPTIVE_RISE_DB_PER_SEC * hopSec;
    const floor = calibratedFloor ?? adaptiveFloor;
    const gate = Math.max(ABS_MIN_DB, floor + GATE_ABOVE_FLOOR_DB);
    lastGate = gate;

    // ---------------- locked-string mode ----------------
    const lk = lockedOpen();
    if (lk) {
      const target = stringHz(lk, a4);
      const e = lockedEstimate(target, gate, y.rmsDb);
      // Another open string clearly ringing and the peak near the locked target is not one of its partials
      // (window leakage / noise) → treat as 'nothing at the locked string' and tell the player.
      // If the peak IS a partial (e.g. the locked string itself detuned toward a neighbour) keep the locked reading.
      const oc = otherCandidate(y, gate, lk);
      if (oc !== null && e.f !== null && !isPartialOf(e.f, y.frequency!)) e.f = null;
      const raw = { frequency: e.f, aperiodicity: y.aperiodicity, rmsDb: y.rmsDb, voiced: e.f !== null, guarded: false };
      hist.push(e.f !== null ? 1200 * Math.log2(e.f / a4) : null);
      if (hist.length > MEDIAN_LEN) hist.shift();
      const f = median();
      curString = lk;
      const other = e.f !== null ? countOther(null) : countOther(oc);
      if (f !== null) {
        const c = centsBetween(f, target);
        lastDisplay = { cents: c, freq: f, s: lk };
        lastValidTime = time;
        return build(time, f, lk, c, false, raw);
      }
      if (lastDisplay && time - lastValidTime <= HOLD_SEC) return build(time, lastDisplay.freq, lk, lastDisplay.cents, true, raw);
      lastDisplay = null; okSince = null;
      const r = empty(time, 'none', null, raw);
      r.otherString = other;
      return r;
    }

    // ---------------- auto mode ----------------
    const D = lastDisplay?.freq ?? null;
    known = known.filter((k) => D !== null && time - k.since <= KNOWN_MAX_SEC && centsApart(k.f, D) >= SWITCH_MIN_DIST_CENTS);
    const frameLevel = levelDb(frame.subarray(L >> 2));
    let est: YinResult = y;
    if (D !== null) {
      if (known.length) est = yinOf(cancelled(known.map((k) => k.f))); // track D with ringing notes removed
      // per known note: level of the signal with every other note cancelled (re-pluck detection)
      for (const k of known) k.level = levelDb(cancelled([D, ...known.filter((o) => o !== k).map((o) => o.f)]));
      // hidden onset: the remainder after cancelling all known notes suddenly grows
      const resid = levelDb(cancelled([D, ...known.map((k) => k.f)]));
      const minPrev = residHist.length ? Math.min(...residHist) : resid;
      if (pendingOnset === null && resid - minPrev >= RESID_ONSET_RISE_DB && resid - frameLevel >= RESID_ONSET_MIN_REL_DB && resid >= gate) markOnset(time);
      residHist.push(resid);
      if (residHist.length > RESID_HIST) residHist.shift();
    }

    // The display already moved to another note since the onset (e.g. the new pluck was found
    // from no display): the onset is used up, so leftovers are not taken for a new note.
    if (D !== null && pendingOnset !== null && shownFreq === D && (pendingOnsetD === null || centsApart(D, pendingOnsetD) > SWITCH_MIN_DIST_CENTS)) pendingOnset = null;
    let switched = false;
    if (D !== null && pendingOnset !== null) {
      const dt = time - pendingOnset;
      if (dt > SWITCH_EVAL_END_SEC) pendingOnset = null;
      else if (dt >= SWITCH_EVAL_START_SEC) {
        const notes = [D, ...known.map((k) => k.f)];
        const rest = cancelled(notes);
        let yc = yinOf(rest);
        if (yc.frequency !== null) {
          const f = yc.frequency;
          const tooHigh = f > highestOpenHz() * Math.pow(2, OCTAVE_CHECK_SEMIS / 12);
          if (tooHigh || stringDistCents(f) > OCTAVE_CHECK_CENTS) {
            const lo = f / 1.5 > lowLimitHz(tuning, a4) ? yinFrame(rest, sr, { fMin: lowLimitHz(tuning, a4), fMax: f / 1.5 }) : null;
            const octave = lo !== null && lo.frequency !== null && centsApart(lo.frequency, f / 2) < HARMONIC_TOL_CENTS && stringDistCents(lo.frequency) < stringDistCents(f);
            if (octave) yc = lo!;
            else if (tooHigh) yc = { ...yc, frequency: null };
          }
        }
        const rel = yc.rmsDb - frameLevel;
        if (isVoiced(yc, gate) && rel >= SWITCH_MIN_REL_DB && notes.every((f) => centsApart(yc.frequency!, f) > SWITCH_MIN_DIST_CENTS)) {
          known = [{ f: D, since: time, level: -120, preLevel: -120 }, ...known].slice(0, MAX_KNOWN);
          switchTo(yc.frequency!, time); est = yc; switched = true; pendingOnset = null;
        } else {
          // re-pluck of a ringing earlier note: its level (others cancelled) rose
          const restDb = levelDb(rest);
          for (const k of known) {
            if (k.level - k.preLevel < REPLUCK_RISE_DB) continue;
            if (k.level - restDb < REPLUCK_EXPLAINED_DB) continue; // another (new) note carries the rise
            const yk = yinOf(cancelled([D, ...known.filter((o) => o !== k).map((o) => o.f)]));
            if (isVoiced(yk, gate) && centsApart(yk.frequency!, k.f) < 50) {
              known = [{ f: D, since: time, level: -120, preLevel: -120 }, ...known.filter((o) => o !== k)].slice(0, MAX_KNOWN);
              switchTo(yk.frequency!, time); est = yk; switched = true; pendingOnset = null;
              break;
            }
          }
        }
      }
    }

    let voiced = isVoiced(est, gate);
    let guarded = false;
    if (voiced && D !== null && !switched) {
      const ratio = est.frequency! / D;
      const near = (ks: number[]) => ks.some((k) => Math.abs(1200 * Math.log2(ratio / k)) < HARMONIC_TOL_CENTS);
      const earlyMix = pendingOnset !== null && time - pendingOnset < SWITCH_EVAL_START_SEC && centsApart(est.frequency!, D) > SWITCH_MIN_DIST_CENTS;
      if (near(SUB_RATIOS) || (near(UP_RATIOS) && time - lastOnset > ONSET_WINDOW_SEC) || earlyMix) { voiced = false; guarded = true; }
    }
    const raw = { frequency: est.frequency, aperiodicity: est.aperiodicity, rmsDb: est.rmsDb, voiced, guarded };

    // Other unexplained notes (e.g. strum leftovers): find them one by one on the remainder,
    // cancel them and re-estimate. A strong one (>= MULTI_MIN_REL_DB) makes the reading unsure.
    if (voiced) {
      const others: number[] = [];
      for (let it = 0; it < MAX_OTHERS; it++) {
        const yr = yinOf(cancelled([est.frequency!, ...known.map((k) => k.f), ...others]));
        const rel = yr.rmsDb - frameLevel;
        if (rel >= MULTI_MIN_REL_DB && isVoiced(yr, gate, UNSURE_MAX_APERIODICITY)) {
          hist.push(null);
          if (hist.length > MEDIAN_LEN) hist.shift();
          noHold = true;
          return empty(time, 'unsure', 'multi', raw);
        }
        if (!isVoiced(yr, gate, MULTI_MAX_APERIODICITY) || rel < OTHER_MIN_REL_DB) break;
        if ([est.frequency!, ...known.map((k) => k.f), ...others].some((f) => centsApart(yr.frequency!, f) < SWITCH_MIN_DIST_CENTS)) break;
        others.push(yr.frequency!);
        const re = yinOf(cancelled([...known.map((k) => k.f), ...others]));
        if (!isVoiced(re, gate) || centsApart(re.frequency!, est.frequency!) > 50) break;
        est = re;
      }
    }

    if (!switched) hist.push(voiced ? 1200 * Math.log2(est.frequency! / a4) : null);
    if (hist.length > MEDIAN_LEN) hist.shift();
    const freq = median();

    if (freq !== null) {
      const n = nearest(freq);
      if (time - Math.max(lastOnset, acquireFrom) > ACQUIRE_ONSET_SEC && (lastDisplay === null || (n !== lastDisplay.s && centsApart(freq, lastDisplay.freq) > GLIDE_CENTS))) {
        noHold = true;
        if (lastDisplay && time - lastValidTime <= HOLD_SEC) return empty(time, 'none', null, raw); // keep D for cancellation
        clearDisplay();
        return empty(time, 'none', null, raw);
      }
      noHold = false;
      if (!curString) curString = n;
      else if (n !== curString) {
        if (pendingString === n) pendingCount++;
        else { pendingString = n; pendingCount = 1; }
        if (pendingCount >= STRING_SWITCH_FRAMES) { curString = n; pendingString = null; pendingCount = 0; }
        else if (lastDisplay) {
          lastValidTime = time;
          return build(time, lastDisplay.freq, lastDisplay.s, lastDisplay.cents, false, raw);
        }
      } else { pendingString = null; pendingCount = 0; }
      const s = curString;
      const c = centsBetween(freq, stringHz(s, a4));
      // a large deviation is shown only after it has been stable for FAR_STABLE_SEC
      if (Math.abs(c) > FAR_SETTLE_CENTS) {
        if (farRef === null || centsApart(freq, farRef) > FAR_STABLE_CENTS) { farRef = freq; farSince = time; }
        if (time - farSince < FAR_STABLE_SEC) {
          lastDisplay = { cents: c, freq, s };
          lastValidTime = time;
          noHold = true;
          return empty(time, 'unsure', 'settling', raw);
        }
      } else farRef = null;
      lastDisplay = { cents: c, freq, s };
      lastValidTime = time;
      return build(time, freq, s, c, false, raw);
    }
    if (!noHold && lastDisplay && time - lastValidTime <= HOLD_SEC) {
      return build(time, lastDisplay.freq, lastDisplay.s, lastDisplay.cents, true, raw);
    }
    if (lastDisplay && time - lastValidTime <= HOLD_SEC) return empty(time, 'none', null, raw); // keep D for cancellation
    clearDisplay();
    return empty(time, 'none', null, raw);
  }

  function median(): number | null {
    const valid = hist.filter((v): v is number => v !== null).sort((p, q) => p - q);
    if (valid.length < MEDIAN_MIN_VALID) return null;
    const m = valid.length;
    const med = m % 2 ? valid[(m - 1) / 2] : 0.5 * (valid[m / 2 - 1] + valid[m / 2]);
    return a4 * Math.pow(2, med / 1200);
  }

  function empty(time: number, status: 'none' | 'unsure', why: UnsureReason | null, raw: TunerResult['raw']): TunerResult {
    okSince = null;
    return { time, status, unsure: why, held: false, locked, frequency: null, string: null, cents: null, semitones: null, inTune: false, raw };
  }

  function build(time: number, freq: number, s: OpenString, c: number, held: boolean, raw: TunerResult['raw']): TunerResult {
    let status: TunerStatus;
    if (Math.abs(c) > 50) status = 'far';
    else if (c < -OK_CENTS) status = 'low';
    else if (c > OK_CENTS) status = 'high';
    else status = 'ok';
    if (!held) shownFreq = freq;
    if (status === 'ok' && !held) okSince ??= time;
    else if (!held) okSince = null;
    const inTune = status === 'ok' && okSince !== null && time - okSince >= IN_TUNE_SEC - 1e-9;
    return {
      time, status, unsure: null, held, locked, frequency: freq,
      string: { number: s.number, name: s.name, label: s.label, frequency: stringHz(s, a4) },
      cents: c, semitones: status === 'far' ? Math.round(c / 100) : null, inTune, raw,
    };
  }

  function setLockedString(n: number | null) {
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 4)) throw new RangeError(`string number must be 1..4 or null: ${n}`);
    if (n === locked) return;
    locked = n;
    otherCand = null; otherCount = 0;
    hist = []; clearDisplay(); lastValidTime = -Infinity; pendingOnset = null; noHold = false; acquireFrom = total / sr;
  }
  if (opts.lockedString !== undefined) setLockedString(opts.lockedString);

  return {
    frameSize: L,
    hop,
    reset,
    setTuning(t) { tuning = t; curString = null; hist = []; clearDisplay(); acquireFrom = total / sr; },
    setA4(v) { a4 = v; hist = []; acquireFrom = total / sr; },
    setNoiseFloorDb(db) { calibratedFloor = db; },
    setLockedString,
    getLockedString: () => locked,
    push(block) {
      let result: TunerResult | null = null;
      for (let i = 0; i < block.length; i++) {
        const v = pre.process(block[i]);
        ring[writePos] = v;
        chunkSq += v * v;
        if (++chunkN === ONSET_CHUNK) {
          onChunk(10 * Math.log10(chunkSq / ONSET_CHUNK + 1e-20), (total + 1) / sr);
          chunkSq = 0; chunkN = 0;
        }
        writePos = (writePos + 1) % L;
        total++;
        if (filled < L) filled++;
        sinceHop++;
        if (filled >= L && sinceHop >= hop) {
          sinceHop = 0;
          result = analyze();
        }
      }
      return result;
    },
  };
}
