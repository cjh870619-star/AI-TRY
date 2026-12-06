// P3-1 보정 벤치(수치 확인용, 보고 파일 없음 — 결과는 16_dev_D.md). 기준 미달 시 종료 코드 1.
//   npx tsx test/bench/eval-calibration.bench.ts
// f0: 5줄(G4 C4 E4 A4 + 로우G G3) × 44.1/48k × 디튠 −20~+20센트(10 간격) × 시드 3, 2회 튕김, 마이크 근사·잔향 0.3초·분홍 SNR 30/20dB
// 지연: 44.1/48k × 실제 지연 40·120·250ms × 시드 5 (클릭 8회, 마이크 근사·잔향·분홍 SNR 20dB)
import { measureStringPlucks, measureLatencyLoopback } from '../../src/dsp/eval/calibration.ts';
import { karplusStrong, mulberry32 } from '../gen/index.ts';
import { augment, loopbackRecording, midiHz, uniform } from '../gen/strum.ts';

const f0Err: number[] = [];
let n = 0;
for (const m of [67, 60, 64, 69, 55]) for (const sr of [44100, 48000]) for (const dc of [-20, -10, 0, 10, 20]) for (const seed of [1, 2, 3]) for (const snr of [30, 20]) {
  const truth = midiHz(m) * Math.pow(2, dc / 1200);
  const r = mulberry32(seed * 1000 + m + dc);
  const lead = Math.round(0.4 * sr);
  const a = karplusStrong({ f0: truth, sampleRate: sr, duration: 1.3, seed: seed * 10 + m, decay: uniform(r, 0.996, 0.999), pickPos: uniform(r, 0.1, 0.3) });
  const b = karplusStrong({ f0: truth, sampleRate: sr, duration: 1.3, seed: seed * 10 + m + 5, decay: uniform(r, 0.996, 0.999), pickPos: uniform(r, 0.1, 0.3) });
  const x = new Float32Array(lead + a.length + Math.round(0.3 * sr) + b.length);
  x.set(a, lead); x.set(b, lead + a.length + Math.round(0.3 * sr));
  const y = augment(x, sr, { snrDb: snr, noiseKind: 'pink', rt60: 0.3, mic: true, seed }, [lead, lead + a.length]);
  const res = measureStringPlucks(y, sr, midiHz(m));
  f0Err.push(Math.abs(1200 * Math.log2(res.string.f0 / truth)));
  n++;
}
const lat: number[] = [];
let latFail = 0;
for (const sr of [44100, 48000]) for (const L of [0.04, 0.12, 0.25]) for (const seed of [1, 2, 3, 4, 5]) {
  const clicks = Array.from({ length: 8 }, (_, i) => 0.5 + i * 0.5);
  const { input, template } = loopbackRecording(sr, clicks, L, 5, seed);
  const r = measureLatencyLoopback(input, template, clicks, sr);
  if (!r.ok) latFail++;
  lat.push(Math.abs(r.latencyMs - L * 1000));
}
const max = (a: number[]) => Math.max(...a);
const p95 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.ceil(0.95 * a.length) - 1];
const out = { f0: { n, maxCents: +max(f0Err).toFixed(3), p95Cents: +p95(f0Err).toFixed(3) }, latency: { n: lat.length, maxErrMs: +max(lat).toFixed(2), failed: latFail } };
const pass = out.f0.maxCents <= 1 && out.latency.maxErrMs <= 5 && latFail === 0;
console.log(JSON.stringify({ ...out, pass }));
process.exit(pass ? 0 : 1);
