// Tuner accuracy benchmark (11_plan 4.1-4.3). Writes reports/accuracy-tuner.json,
// exits 1 when any pass criterion fails.
//   npm run bench:tuner                 full set, evaluation seeds (official report)
//   npm run bench:tuner -- --split train  tuning (development) seeds; never used for the report
//   npm run bench:tuner -- --quick        1/10 of the cent grid (smoke run)
// Seed split (QA 90_review_qa 하12): engine constants were chosen on the train seeds only.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createTuner, type TunerResult } from '../../src/dsp/tuner.ts';
import { runSwitchSet, summarizeSwitch, SWITCH_REL_DB, SWITCH_SNR } from './tuner-switch.ts';
import { buildStress, runScenario, summarizeMode } from './tuner-stress.ts';
import type { Tuning } from '../../src/dsp/tuning.ts';
import {
  karplusStrong, addNoise, mulberry32, openStringHz, whiteNoise, pinkNoise, scaleToDbfs, reverb, micFilter,
  type OpenString,
} from '../gen/index.ts';

const quick = process.argv.includes('--quick');
const split = process.argv.includes('--split') && process.argv[process.argv.indexOf('--split') + 1] === 'train' ? 'train' : 'eval';
// Evaluation seeds are used once. Retired: 11-13 (round-1 report, 14_dev_A 6.4), 21-23 (QA review),
// 31-33 and 41-43 (round-2 runs 1 and 2: both failed, the engine was then fixed on their failing
// clips, which are now unit tests in test/unit/tuner-stress-r2.test.ts). Round-2 run 3 uses 51-53.
const SEEDS_BY_SPLIT = { train: { main: [1, 2, 3], switch: [1, 2], stress: [1, 2] }, eval: { main: [51, 52, 53], switch: [51, 52, 53], stress: [51, 52, 53] } };
const RETIRED_EVAL_SEEDS = { round1: [11, 12, 13], qaReview: [21, 22, 23], round2Run1: [31, 32, 33], round2Run2: [41, 42, 43] };
const BLOCK = 128;
const LEAD = 0.3; // seconds before onset
const TONE = 1.6; // seconds of tone
const WIN: [number, number] = [0.3, 1.5]; // error window after onset (11_plan 4.2)

const STRINGS: { s: OpenString; tuning: Tuning; name: string }[] = [
  { s: 'G4', tuning: 'standard', name: 'G' },
  { s: 'C4', tuning: 'standard', name: 'C' },
  { s: 'E4', tuning: 'standard', name: 'E' },
  { s: 'A4', tuning: 'standard', name: 'A' },
  { s: 'G3', tuning: 'lowG', name: 'G' },
];
const RATES = [44100, 48000];
const SEEDS = SEEDS_BY_SPLIT[split].main;
const OFFSETS: number[] = [];
for (let c = -50; c <= 50; c += quick ? 10 : 1) OFFSETS.push(c);

type Cond = { label: string; snrDb: number | null };
const CONDS: Cond[] = [
  { label: 'clean', snrDb: null },
  { label: 'snr30', snrDb: 30 },
  { label: 'snr20', snrDb: 20 },
];

interface ClipStat {
  errors: number[]; // |displayed - truth| cents for frames in window
  missing: number; // frames in window without a value
  responseSec: number | null;
  stringOk: boolean;
}

function run(x: Float32Array, sr: number, tuning: Tuning): TunerResult[] {
  const t = createTuner({ sampleRate: sr, tuning, a4: 440 });
  const out: TunerResult[] = [];
  for (let i = 0; i < x.length; i += BLOCK) {
    const r = t.push(x.subarray(i, Math.min(x.length, i + BLOCK)));
    if (r) out.push(r);
  }
  return out;
}

function clip(sr: number, f0: number, seed: number, snrDb: number | null, kindSeed: number): Float32Array {
  const rng = mulberry32(seed * 7919 + Math.round(f0 * 100) + sr);
  const decay = 0.996 + rng() * 0.003;
  const pickPos = 0.1 + rng() * 0.2;
  const tone = karplusStrong({ f0, sampleRate: sr, duration: TONE, seed: seed * 1000 + Math.round(f0), decay, pickPos, B: 1e-5 });
  const lead = Math.round(LEAD * sr);
  const x = new Float32Array(lead + tone.length);
  x.set(tone, lead);
  if (snrDb === null) return x;
  const toneEnd = lead + Math.round(WIN[1] * sr);
  const kind = kindSeed % 2 ? 'white' : 'pink';
  return addNoise(x, { snrDb, kind, seed: seed * 31 + kindSeed, refRange: [lead, toneEnd] }).mixed;
}

function evalClip(res: TunerResult[], truthCents: number, name: string): ClipStat {
  const errors: number[] = [];
  let missing = 0;
  let stringOk = true;
  for (const r of res) {
    const t = r.time - LEAD;
    if (t < WIN[0] || t > WIN[1]) continue;
    if (r.cents === null || r.string === null) { missing++; stringOk = false; continue; }
    errors.push(Math.abs(r.cents - truthCents));
    if (r.string.name !== name) stringOk = false;
  }
  // response: onset -> third consecutive frame within ±3 cents of the truth
  let responseSec: number | null = null;
  let run3 = 0;
  for (const r of res) {
    if (r.time < LEAD) continue;
    const ok = r.cents !== null && r.string?.name === name && Math.abs(r.cents - truthCents) <= 3;
    run3 = ok ? run3 + 1 : 0;
    if (run3 >= 3) { responseSec = r.time - LEAD; break; }
  }
  return { errors, missing, responseSec, stringOk };
}

const pct = (a: number[], p: number) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const r3 = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);

const t0 = Date.now();
const results: Record<string, unknown> = {};
const summary: Record<string, { clips: number; clipsMaxOver3c: number; clipsGrossOver50c: number; p50: number | null; p95: number | null; max: number | null; missingFrames: number; stringOkClips: number; responseP95: number | null; responseMax: number | null; noResponse: number; stringRate: number }> = {};

for (const cond of CONDS) {
  const allErr: number[] = [];
  const resp: number[] = [];
  let clips = 0, missingFrames = 0, noResponse = 0, stringOk = 0, over3 = 0, gross = 0;
  const worst: { clip: string; maxErr: number }[] = [];
  for (const sr of RATES) {
    for (const st of STRINGS) {
      for (const off of OFFSETS) {
        for (const seed of SEEDS) {
          const f0 = openStringHz(st.s, 440) * Math.pow(2, off / 1200);
          const x = clip(sr, f0, seed, cond.snrDb, seed + off + 100);
          const res = run(x, sr, st.tuning);
          const c = evalClip(res, off, st.name);
          clips++;
          for (const e of c.errors) allErr.push(e);
          missingFrames += c.missing;
          if (c.responseSec === null) noResponse++; else resp.push(c.responseSec);
          if (c.stringOk) stringOk++;
          const m = c.errors.length ? c.errors.reduce((m, v) => Math.max(m, v), 0) : Infinity;
          if (m > 3) over3++;
          if (m > 50) gross++;
          worst.push({ clip: `${st.s}${off >= 0 ? '+' : ''}${off}c@${sr}/seed${seed}`, maxErr: r3(m)! });
        }
      }
    }
  }
  worst.sort((a, b) => b.maxErr - a.maxErr);
  summary[cond.label] = {
    clips, clipsMaxOver3c: over3, clipsGrossOver50c: gross,
    p50: r3(pct(allErr, 50)), p95: r3(pct(allErr, 95)), max: r3(allErr.length ? allErr.reduce((m, v) => Math.max(m, v), 0) : null),
    missingFrames, responseP95: r3(pct(resp, 95)), responseMax: r3(resp.length ? resp.reduce((m, v) => Math.max(m, v), 0) : null),
    noResponse, stringRate: r3(stringOk / clips)!, stringOkClips: stringOk,
  };
  results[cond.label] = { worst5: worst.slice(0, 5) };
  console.log(cond.label, JSON.stringify(summary[cond.label]));
}

// --- false display test: 60 s of silence / noise only ---
const falseDisplay: { input: string; sampleRate: number; seconds: number; frames: number; falseFrames: number }[] = [];
const noiseSec = quick ? 10 : 60;
for (const sr of RATES) {
  const n = Math.round(noiseSec * sr);
  const inputs: [string, () => Float32Array][] = [
    ['silence(0)', () => new Float32Array(n)],
    ['dither -90dBFS', () => scaleToDbfs(whiteNoise(n, mulberry32(1)), -90)],
    ['white -60dBFS', () => scaleToDbfs(whiteNoise(n, mulberry32(2)), -60)],
    ['white -40dBFS', () => scaleToDbfs(whiteNoise(n, mulberry32(3)), -40)],
    ['white -20dBFS', () => scaleToDbfs(whiteNoise(n, mulberry32(4)), -20)],
    ['pink -50dBFS', () => scaleToDbfs(pinkNoise(n, mulberry32(5)), -50)],
    ['pink -30dBFS', () => scaleToDbfs(pinkNoise(n, mulberry32(6)), -30)],
    ['pink -30dBFS +mic +reverb0.6', () => reverb(micFilter(scaleToDbfs(pinkNoise(n, mulberry32(7)), -30), sr), { sampleRate: sr, rt60: 0.6, wet: 0.4 })],
  ];
  for (const [label, make] of inputs) {
    for (const tuning of ['standard', 'lowG'] as const) {
      const res = run(make(), sr, tuning);
      const falseFrames = res.filter((r) => r.status !== 'none' || r.frequency !== null).length;
      falseDisplay.push({ input: `${label} [${tuning}]`, sampleRate: sr, seconds: noiseSec, frames: res.length, falseFrames });
    }
  }
}
const falseTotal = falseDisplay.reduce((s, r) => s + r.falseFrames, 0);
console.log('false display frames total', falseTotal);

// --- string switch set (previous string still ringing) ---
const sw = runSwitchSet(quick ? SEEDS_BY_SPLIT[split].switch.slice(0, 1) : SEEDS_BY_SPLIT[split].switch);
const switchSummary = summarizeSwitch(sw);
const switchByCond: Record<string, ReturnType<typeof summarizeSwitch>> = {};
for (const d of SWITCH_REL_DB) for (const sn of SWITCH_SNR) switchByCond[`prev${d}dB_${sn === null ? 'clean' : 'snr' + sn}`] = summarizeSwitch(sw.filter((r) => r.relDb === d && r.snr === sn));
const switchFailures = sw.filter((r) => r.responseSec === null || r.responseSec > 0.3 || r.correctFrames < 0.95 * r.frames)
  .map((r) => ({ id: r.id, responseSec: r.responseSec, correct: `${r.correctFrames}/${r.frames}`, wrongShown: r.wrongShown }));
console.log('switch', JSON.stringify(switchSummary));

// --- multi-string stress sets (QA r2 신1·신2): auto mode and locked-string mode ---
const stressRes = buildStress(quick ? SEEDS_BY_SPLIT[split].stress.slice(0, 1) : SEEDS_BY_SPLIT[split].stress).map(runScenario);
const stress: Record<string, { auto: ReturnType<typeof summarizeMode>; locked: ReturnType<typeof summarizeMode> }> = {};
const LOUD_LEVELS = [-3, 0, 6];
const stressGroups: [string, (r: (typeof stressRes)[number]) => boolean][] = [
  ...(['seq3', 'strum', 'loud'] as const).map((set) => [set, (r: (typeof stressRes)[number]) => r.sc.set === set] as [string, (r: (typeof stressRes)[number]) => boolean]),
  ...LOUD_LEVELS.map((d) => [`loud${d >= 0 ? '+' : ''}${d}dB`, (r: (typeof stressRes)[number]) => r.sc.set === 'loud' && r.sc.prevRelDb === d] as [string, (r: (typeof stressRes)[number]) => boolean]),
  ['all', () => true],
];
for (const [set, pick] of stressGroups) {
  const rs = stressRes.filter(pick);
  stress[set] = { auto: summarizeMode(rs.map((r) => r.auto)), locked: summarizeMode(rs.map((r) => r.locked)) };
  console.log('stress', set, 'auto', JSON.stringify(stress[set].auto));
  console.log('stress', set, 'locked', JSON.stringify(stress[set].locked));
}
const stressFailures = {
  autoWrongOrFar: stressRes.filter((r) => r.auto.wrong + r.auto.far > 0).slice(0, 30).map((r) => ({ id: r.sc.id, wrong: r.auto.wrong, far: r.auto.far, shown: r.auto.wrongShown })),
  locked: stressRes.filter((r) => r.locked.responseSec === null || r.locked.responseSec > 0.3 || r.locked.correct < 0.95 * r.locked.frames)
    .slice(0, 30).map((r) => ({ id: r.sc.id, responseSec: r.locked.responseSec, correct: `${r.locked.correct}/${r.locked.frames}` })),
};

const criteria = [
  { id: 'clean_max_le_3c', pass: (summary.clean.max ?? Infinity) <= 3 && summary.clean.missingFrames === 0, value: summary.clean.max },
  { id: 'snr30_p95_le_3c', pass: (summary.snr30.p95 ?? Infinity) <= 3, value: summary.snr30.p95 },
  { id: 'snr20_p95_le_3c', pass: (summary.snr20.p95 ?? Infinity) <= 3, value: summary.snr20.p95 },
  ...CONDS.map((c) => ({ id: `${c.label}_response_p95_le_0.3s`, pass: (summary[c.label].responseP95 ?? Infinity) <= 0.3 && summary[c.label].noResponse === 0, value: summary[c.label].responseP95 })),
  { id: 'clean_string_id_100pct', pass: summary.clean.stringRate === 1, value: summary.clean.stringRate },
  { id: 'false_display_0', pass: falseTotal === 0, value: falseTotal },
  // PM criterion: p95 over all switch clips, a clip that never responds counts as +Infinity (noResponse reported in switch.summary)
  { id: 'switch_response_p95_le_0.3s', pass: (switchSummary.responseP95 ?? Infinity) <= 0.3, value: switchSummary.responseP95 },
  { id: 'switch_correct_string_ge_95pct', pass: (switchSummary.correctStringRate ?? 0) >= 0.95, value: switchSummary.correctStringRate },
  // PM r2: auto mode never shows a wrong string or a >50-cent reading after a new pluck ('unsure'/'none' allowed)
  { id: 'stress_auto_wrong_or_far_frames_0', pass: stress.all.auto.wrongFrames + stress.all.auto.farFrames === 0, value: stress.all.auto.wrongFrames + stress.all.auto.farFrames },
  // PM r2: locked-string mode regardless of the other strings' level
  { id: 'stress_locked_response_p95_le_0.3s', pass: (stress.all.locked.responseP95 ?? Infinity) <= 0.3, value: stress.all.locked.responseP95 },
  { id: 'stress_locked_correct_ge_95pct', pass: (stress.all.locked.correctRate ?? 0) >= 0.95, value: stress.all.locked.correctRate },
  { id: 'stress_locked_cents_p95_le_3', pass: (stress.all.locked.centsP95 ?? Infinity) <= 3, value: stress.all.locked.centsP95 },
  // PM r2 '앞 줄 크기와 무관하게': the three locked criteria must also hold for each previous-string level separately
  ...LOUD_LEVELS.map((d) => {
    const m = stress[`loud${d >= 0 ? '+' : ''}${d}dB`].locked;
    return { id: `stress_locked_prev${d >= 0 ? '+' : ''}${d}dB_all3`, pass: (m.responseP95 ?? Infinity) <= 0.3 && (m.correctRate ?? 0) >= 0.95 && (m.centsP95 ?? Infinity) <= 3,
      value: `p95 ${m.responseP95}s / ${m.correctRate} / ${m.centsP95}c` as unknown as number };
  }),
];

let commit: string | null = null;
try { commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git repo */ }

// fingerprint of the engine sources (the app folder is not a git repo)
const engineFiles = ['tuner.ts', 'pitch.ts', 'comb.ts', 'biquad.ts', 'fft.ts', 'tuning.ts'];
const engineHash = createHash('sha256');
for (const f of engineFiles) engineHash.update(readFileSync(new URL(`../../src/dsp/${f}`, import.meta.url)));
const engineSha256 = engineHash.digest('hex');

const tmp = createTuner({ sampleRate: 48000, tuning: 'standard' });
const report = {
  generatedAt: new Date().toISOString(),
  commit,
  engineSha256, engineFiles,
  mode: quick ? 'quick' : 'full',
  split,
  seeds: SEEDS_BY_SPLIT[split],
  retiredEvalSeeds: RETIRED_EVAL_SEEDS,
  engine: { algorithm: 'YIN (FFT difference fn) + parabolic interp + sub-multiple check; onset-triggered harmonic-comb cancellation of displayed/previous note', frameSize48k: tmp.frameSize, hop48k: tmp.hop, block: BLOCK, median: 5 },
  set: {
    strings: STRINGS.map((s) => `${s.s}(${s.tuning})`), centsGrid: [OFFSETS[0], OFFSETS[OFFSETS.length - 1], OFFSETS[1] - OFFSETS[0]],
    sampleRates: RATES, seeds: SEEDS, leadSec: LEAD, toneSec: TONE, errorWindowSec: WIN,
    ks: 'decay U(0.996,0.999), pickPos U(0.1,0.3), B=1e-5, LP 5 kHz',
    noise: 'SNR measured over tone 0..1.5 s, white/pink alternating by clip',
  },
  definitions: {
    centsError: '|displayed cents - true offset| for result frames 0.3-1.5 s after onset',
    response: 'onset -> 3rd consecutive frame within ±3 cents (and correct string)',
    stringId: 'all frames in window show the correct open string',
    falseDisplay: 'frames whose status != none during silence/noise-only input',
  },
  summary,
  switch: { summary: switchSummary, byCondition: switchByCond, failures: switchFailures,
    set: '12 ordered pairs x previous string -6/-12/-20 dB (RMS 0.1 s before vs new pluck 0.1 s) x clean/SNR 20 dB x standard/lowG, 44.1/48 kHz alternating, previous string decays naturally, new string offset U(-40,40) c, gap U(0.4,0.9) s',
    definitions: { response: 'switch -> 3rd consecutive frame with correct string label and within ±3 c', correctString: 'frames 0.3-1.5 s after switch showing the new string label (none counts as wrong)' } },
  stress: { summary: stress, failures: stressFailures,
    set: 'seq3: all ordered triples of distinct open strings, gaps 0.35/0.6 s, ±3 dB; strum: 4-string down strum at -12/-6 dB then one string at 0.6-1.0 s; loud: 12 pairs with previous string -3/0/+6 dB in the tuner band at the switch. Each x clean/SNR 20 dB x standard/lowG, 44.1/48 kHz alternating. Re-plucked strings stop their previous vibration.',
    definitions: { wrongFrames: 'frames from 0.15 s after the target pluck to the end of the clip (1.6 s) showing another string', farFrames: 'frames (same span) showing the target string with status far', response: 'target pluck -> 3rd consecutive frame on the target string within ±3 c', correctRate: 'frames 0.3-1.5 s showing the target string within ±50 c of the truth (unsure/none count as not correct)', cents: '|error| of frames showing the target string, 0.3-1.5 s' } },
  details: results,
  falseDisplay,
  criteria,
  pass: criteria.every((c) => c.pass),
  elapsedSec: Math.round((Date.now() - t0) / 100) / 10,
};
mkdirSync(new URL('../../reports/', import.meta.url), { recursive: true });
writeFileSync(new URL('../../reports/accuracy-tuner.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
for (const c of criteria) console.log(`${c.pass ? 'PASS' : 'FAIL'} ${c.id} = ${c.value}`);
console.log(`elapsed ${report.elapsedSec}s -> reports/accuracy-tuner.json`);
process.exit(report.pass ? 0 : 1);
