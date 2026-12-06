// npm run bench:real -- <폴더 또는 .zip> [--out reports/accuracy-real.json]
// 검증 기록 모드(설정 → 버전 7번)로 내보낸 JSON+WAV(또는 묶음 ZIP)를 읽어 판정 정확도를 다시 계산한다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { evaluate, loadRecords } from './real-lib.ts';

const args = process.argv.slice(2);
const src = args.find((a) => !a.startsWith('--'));
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1]! : 'reports/accuracy-real.json';
if (!src) { console.error('사용법: npm run bench:real -- <내보낸 기록 폴더 또는 .zip> [--out 파일]'); process.exit(2); }
const recs = loadRecords(src);
if (!recs.length) { console.error(`기록(uke-validation-v1 JSON)이 없습니다: ${src}`); process.exit(1); }
const t0 = Date.now();
const rep = evaluate(recs);
const pct = (x: number | null) => (x === null ? '–' : `${(x * 100).toFixed(1)}%`);
console.log(`기록 ${rep.records}개, ${((Date.now() - t0) / 1000).toFixed(1)}초`);
console.log(`개방현 판별(튜너 엔진, 튕김 단위): ${rep.open.correct}/${rep.open.n} (${pct(rep.open.rate)}) — 합격 기준 40/40(줄마다 10회)`);
console.log(`코드 정상 스트로크: 일치 ${pct(rep.chordNormal.matchRate)} (${rep.chordNormal.match}/${rep.chordNormal.strokes}), 오거부 ${pct(rep.chordNormal.falseReject)}, 불확실 ${rep.chordNormal.uncertain}`);
console.log(`막은 줄: 판정 가능 ${rep.mute.judgeable}개 중 검출 ${pct(rep.mute.recallJudgeable)}, 판정 불가 ${rep.mute.undeterminable}, 다른 줄 오표시(high) ${rep.mute.falseMutedOther}/${rep.mute.otherStrings}`);
console.log(`박자: 정확 ${pct(rep.timing.okRate)} (빠름 ${rep.timing.early}, 느림 ${rep.timing.late}, 놓침 ${rep.timing.missed})`);
console.log(`기록 당시 판정과 같은 비율: ${rep.consistency.same}/${rep.consistency.compared}`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), source: src, ...rep }, null, 1));
console.log(`기록: ${out}`);
