// Generates e2e audio fixtures (synthetic, no copyrighted material).
import { mkdirSync } from 'node:fs';
import { karplusStrong, addNoise } from './index.ts';
import { writeWav16 } from './wav.ts';

const dir = new URL('../fixtures/', import.meta.url);
mkdirSync(dir, { recursive: true });
const sr = 48000;
// A4 + 7 cents, slow-decay pluck, 3 s (Chromium loops the file), light white noise (SNR 40 dB)
const f0 = 440 * Math.pow(2, 7 / 1200);
const tone = karplusStrong({ f0, sampleRate: sr, duration: 3, seed: 7, decay: 0.999, peak: 0.6 });
const { mixed } = addNoise(tone, { snrDb: 40, kind: 'white', seed: 7 });
writeWav16(new URL('a4_plus7c_48k.wav', dir).pathname, mixed, sr);
console.log('wrote test/fixtures/a4_plus7c_48k.wav', { f0: f0.toFixed(3) });

// 보정·연습 평가 e2e(개발팀 C 2차): 가짜 마이크 WAV 2개(합성음, 라벨은 test/gen/eval-fixtures.ts)
import { calibSequence, practiceSequence } from './eval-fixtures.ts';
writeWav16(new URL('calib_seq_48k.wav', dir).pathname, calibSequence(sr), sr);
writeWav16(new URL('practice_seq_48k.wav', dir).pathname, practiceSequence(sr), sr);
console.log('wrote test/fixtures/calib_seq_48k.wav, practice_seq_48k.wav');
