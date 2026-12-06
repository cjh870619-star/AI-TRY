// 보정·연습 평가 e2e용 합성 시퀀스(가짜 마이크 WAV). 저작권 무관(합성음), 라벨 포함.
import { strumNotes, renderNotes, augment, midiHz, OPEN_MIDI, type NoteEvent, type MuteKind } from './strum.ts';
import { bestShape } from '../../src/music/shapes.ts';

export const CALIB = { quietSec: 3.0, firstPluck: 3.5, spacing: 1.5, total: 17 };

/** 0~3초 잡음만 → 4번 줄부터 1번 줄까지 각 2회 튕김(1.5초 간격) */
export function calibSequence(sr: number, tuning: 'standard' | 'lowG' = 'standard'): Float32Array {
  const notes: NoteEvent[] = [];
  let t = CALIB.firstPluck;
  for (let s = 0; s < 4; s++) {
    for (let k = 0; k < 2; k++) {
      notes.push({ stringIdx: s, time: t, f0: midiHz(OPEN_MIDI[tuning][s]), ampLin: 0.9, damped: false, seed: 300 + s * 7 + k });
      t += CALIB.spacing;
    }
  }
  const x = renderNotes(notes, sr, CALIB.total, 31);
  return augment(x, sr, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 32 }, [Math.round(CALIB.firstPluck * sr), Math.round((t - 0.5) * sr)]);
}

export interface PracticeLabel {
  beat: number;
  expected: string;
  played: string | null; // null = 안 침
  mute: number | null; // 막은 줄 인덱스(0 = 4번 줄 G)
  offsetMs: number;
  /** e2e·시험에서 확인할 기대 판정 */
  want: { timing: 'ok' | 'early' | 'late' | 'missed'; chord: 'match' | 'mismatch' | null; muted: number | null };
}

export const PRACTICE = {
  bpm: 90, songBpm: 120, beat0: 4.0, // 파일 4.0초 = 박 0
  bars: ['C', 'Am', 'F', 'G7'],
  chordpro: ['{title: 가짜 연습곡}', '{key: C}', '{time: 4/4}', '{tempo: 120}', '[C:4]가나다라 [Am:4]마바사아', '[F:4]자차카타 [G7:4]파하가나'].join('\n') + '\n',
};

export function practiceLabels(): PracticeLabel[] {
  const out: PracticeLabel[] = [];
  PRACTICE.bars.forEach((c, bar) => {
    for (let b = 0; b < 4; b++) {
      const beat = bar * 4 + b;
      out.push({ beat, expected: c, played: c, mute: null, offsetMs: 0, want: { timing: 'ok', chord: 'match', muted: null } });
    }
  });
  const set = (beat: number, p: Partial<PracticeLabel>) => Object.assign(out[beat]!, p);
  set(7, { played: null, want: { timing: 'missed', chord: null, muted: null } }); // 2마디 4박 안 침
  set(9, { mute: 2, want: { timing: 'ok', chord: 'match', muted: 2 } }); // 3마디 2박 F, 2번 줄(E)을 손가락으로 막아 '툭'(앞 박 울림도 끊김)
  set(12, { offsetMs: -120, want: { timing: 'early', chord: 'match', muted: null } }); // 4마디 1박 120ms 빠름(e2e 시작 시각 오차 10~30ms가 있어도 '빠름' 경계와 충분히 떨어짐)
  set(14, { played: 'C', want: { timing: 'ok', chord: 'mismatch', muted: null } }); // 4마디 3박 G7 대신 C
  return out;
}

/** 박 0 = PRACTICE.beat0초. 박마다 다운 스트로크 */
export function practiceSequence(sr: number, labels = practiceLabels()): Float32Array {
  const beat = 60 / PRACTICE.bpm;
  const notes: NoteEvent[] = [];
  for (const l of labels) {
    if (!l.played) continue;
    const mute: MuteKind[] = [0, 1, 2, 3].map((i) => (i === l.mute ? 'damped' : 'none'));
    const t = PRACTICE.beat0 + l.beat * beat + l.offsetMs / 1000;
    notes.push(...strumNotes({ frets: [...bestShape(l.played)!.frets], tuning: 'standard', direction: 'down', gapMs: 15, levelsDb: [0, -1, 0, -1], mute }, t, 500 + l.beat));
  }
  const total = PRACTICE.beat0 + labels.length * beat + 2;
  const x = renderNotes(notes, sr, total, 41);
  return augment(x, sr, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 42 }, [Math.round(PRACTICE.beat0 * sr), x.length]);
}
