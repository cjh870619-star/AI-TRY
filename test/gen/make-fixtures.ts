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

// 코드 탭 코드 확인 e2e(개발팀 F, 13c U5): 로우G C 코드 다운 스트럼 3번(합성음).
//   1.5초 정상 C / 3.3초 C줄(3번, 인덱스 1) 손가락에 닿아 '툭' / 5.1초 E줄(2번, 인덱스 2) '툭'. 6.8초 뒤 3초 무음.
//   Node에서 같은 WAV를 G의 createChordCheck(기본 보정)에 넣으면: 맞음 / 맞음 + C줄 안 울림 / E줄 안 울림(판정은 다른 코드 또는 불확실).
import { strumNotes, renderNotes, augment, type MuteKind } from './strum.ts';
import { bestShape } from '../../src/music/shapes.ts';
export const CHORDCHECK_FX = { tuning: 'lowG' as const, chord: 'C', strums: [[1.5, -1], [3.3, 1], [5.1, 2]] as [number, number][], seed: 71 };
export function chordCheckSequence(sr: number): Float32Array {
  const { tuning, chord, strums, seed } = CHORDCHECK_FX;
  const frets = [...bestShape(chord)!.frets];
  const notes = strums.flatMap(([t, mi], k) => strumNotes({
    frets, tuning, direction: 'down', gapMs: 15, levelsDb: [0, -1, 0, -1], mute: [0, 1, 2, 3].map((i) => (i === mi ? 'damped' : 'none')) as MuteKind[],
  }, t, seed + k));
  const x0 = renderNotes(notes, sr, 6.8, seed);
  const a = augment(x0, sr, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: seed + 2 }, [Math.round(1.5 * sr), x0.length]);
  const x = new Float32Array(a.length + sr * 3);
  x.set(a);
  return x;
}
if (process.argv[1]?.endsWith('make-fixtures.ts')) {
  writeWav16(new URL('chordcheck_c_lowg_48k.wav', dir).pathname, chordCheckSequence(sr), sr);
  console.log('wrote test/fixtures/chordcheck_c_lowg_48k.wav');
}

// 코드 확인 튜닝 의심 e2e(재작업 중4): 표준 튜닝 악기로 C 정상 스트럼 2번(1.5초, 3.3초). 앱 설정을 로우G로 두고 확인하면
// 엔진은 G줄을 'unknown' + tuningSuspect 'standard'로 낸다(Node 확인).
export function chordCheckStdSequence(sr: number): Float32Array {
  const frets = [...bestShape('C')!.frets];
  const notes = [1.5, 3.3].flatMap((t, k) => strumNotes({ frets, tuning: 'standard', direction: 'down', gapMs: 15, levelsDb: [0, -1, 0, -1] }, t, 71 + k));
  const x0 = renderNotes(notes, sr, 5.0, 71);
  const a = augment(x0, sr, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 73 }, [Math.round(1.5 * sr), x0.length]);
  const x = new Float32Array(a.length + sr * 3);
  x.set(a);
  return x;
}
if (process.argv[1]?.endsWith('make-fixtures.ts')) {
  writeWav16(new URL('chordcheck_c_std_48k.wav', dir).pathname, chordCheckStdSequence(sr), sr);
  console.log('wrote test/fixtures/chordcheck_c_std_48k.wav');
}

// 코드 전환 연습 e2e(4차 U1, 개발팀 H): C↔Am 60 BPM 코드당 4박 30초(28박, 전환 6번), 표준 튜닝, 박 0 = 파일 5.0초.
//   정상 다운 스트럼에 결함 3가지: 9·10박 C에서 3번 줄(C, 인덱스 1) '툭' / 13박 150ms 늦게 / 20박 C→Am 전환에서 C를 그대로 침.
//   기대: 성공한 전환 5/6(20박 실패), 박자 '느림' 1박 이상, 자주 안 울린 줄에 3번 줄. 마지막 연주 뒤 2초 무음.
export const DRILL_FX = {
  bpm: 60, beat0: 5.0, chords: ['C', 'Am'] as const, beatsPerChord: 4, seconds: 30, totalBeats: 28,
  mute: { beats: [9, 10], stringIdx: 1 }, late: { beat: 13, ms: 150 }, wrong: { beat: 20, played: 'C' }, seed: 81,
};
export function drillSequence(sr: number): Float32Array {
  const f = DRILL_FX;
  const beat = 60 / f.bpm;
  const jit = [0, 8, -6, 4, -9, 6, -3, 9];
  const notes = Array.from({ length: f.totalBeats }, (_, b) => {
    const expected = f.chords[Math.floor(b / f.beatsPerChord) % 2]!;
    const played = b === f.wrong.beat ? f.wrong.played : expected;
    const off = b === f.late.beat ? f.late.ms : jit[b % jit.length]!;
    const mute = [0, 1, 2, 3].map((i) => (f.mute.beats.includes(b) && i === f.mute.stringIdx ? 'damped' : 'none')) as MuteKind[];
    return strumNotes({ frets: [...bestShape(played)!.frets], tuning: 'standard', direction: 'down', gapMs: 15, levelsDb: [0, -1, 0, -1], mute }, f.beat0 + b * beat + off / 1000, f.seed * 100 + b);
  }).flat();
  const total = f.beat0 + f.totalBeats * beat + 2;
  const x = renderNotes(notes, sr, total, f.seed);
  return augment(x, sr, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: f.seed + 1 }, [Math.round(f.beat0 * sr), x.length]);
}
if (process.argv[1]?.endsWith('make-fixtures.ts')) {
  writeWav16(new URL('drill_c_am_60_48k.wav', dir).pathname, drillSequence(sr), sr);
  console.log('wrote test/fixtures/drill_c_am_60_48k.wav');
}
