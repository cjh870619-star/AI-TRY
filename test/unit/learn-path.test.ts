// 6차 U2(개발팀 M): 배우기 길 순수 모형 — 단계 배정(42곡), 단계 코드 단조 증가, '다음 곡' 추천 규칙, 바레 조기 추천 금지.
// 기대값: 디자인·UX팀 30_tools/learn_path_expected.json(= test/fixtures/learn-path-expected.json), 30_design_v6.md 2.4 표.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { builtinToSong, loadBuiltinSources } from '../../src/ui/builtin.ts';
import { buildBook } from '../../src/ui/songbook.ts';
import type { PracticeSession } from '../../src/store/types.ts';
import {
  BARRE_CHORDS, LEARN_MATCH_MIN, STAGES, buildPath, cumulativeChords, learnState, reasonText, recommend, stageOf,
} from '../../src/ui/learn/learn-path.ts';
import type { LearnInput } from '../../src/ui/learn/contract.ts';

const SOURCES = loadBuiltinSources();
const BOOK = buildBook(SOURCES);
const BUILTIN = SOURCES.map((b) => builtinToSong(b));
const EXPECTED = JSON.parse(readFileSync(fileURLToPath(new URL('../fixtures/learn-path-expected.json', import.meta.url)), 'utf8')) as {
  stages: { n: number; name: string; newChords: string[] }[];
  songs: { id: string; stage: number; role: 'song' | 'support'; order: number }[];
};

let seq = 0;
function sess(songId: string, rate: number, startedAt: number, kind?: 'song' | 'drill' | 'play'): PracticeSession {
  const s: PracticeSession = {
    id: `s${++seq}`, songId, startedAt, bpm: 80, calibrationId: 'c', tuning: 'standard', events: [],
    summary: { chordMatchRate: rate, timingOkRate: 1, mutedByString: [0, 0, 0, 0] },
  };
  if (kind) s.kind = kind;
  return s;
}
const input = (known: string[], sessions: PracticeSession[] = [], extraPlayed: string[] = []): LearnInput =>
  ({ builtin: BUILTIN, book: BOOK, known, sessions, extraPlayed });
const short = (r: ReturnType<typeof recommend>) => [r.songId, r.reason, r.missing, r.stage];

const path = buildPath(BUILTIN, BOOK);
const cum4 = [...cumulativeChords(4)].sort();
const upTo4 = path.flatMap((st) => (st.n <= 4 ? [...st.songs, ...st.support] : []));

describe('단계 정의', () => {
  it('5단계 이름·새 코드가 설계서와 같음', () => {
    expect(STAGES.map((s) => ({ n: s.n, name: s.name, newChords: [...s.newChords] }))).toEqual(EXPECTED.stages);
  });
  it('누적 코드 집합이 단조 증가(진부분집합), 새 코드 겹침 없음', () => {
    for (let n = 1; n < 5; n++) {
      const a = cumulativeChords(n); const b = cumulativeChords(n + 1);
      expect([...a].every((c) => b.has(c))).toBe(true);
      expect(b.size).toBeGreaterThan(a.size);
    }
    const all = STAGES.flatMap((s) => s.newChords);
    expect(new Set(all).size).toBe(all.length);
    expect([...BARRE_CHORDS]).toEqual(['Bm', 'Bb']);
  });
  it('stageOf: 처음 들어가는 단계, 밖 코드면 null', () => {
    expect(stageOf(['C'])).toBe(1);
    expect(stageOf(['C', 'F'])).toBe(2);
    expect(stageOf(['G', 'D7'])).toBe(4);
    expect(stageOf(['Bb', 'F'])).toBe(5);
    expect(stageOf(['E'])).toBeNull();
    expect(stageOf([])).toBe(1);
  });
  it('기본 곡집 42곡을 앱이 실제로 읽음', () => {
    expect(BUILTIN).toHaveLength(42);
  });
});

describe('곡 배정(buildPath) — 42곡 빠짐없이 한 단계', () => {
  it('설계서 배정표(learn_path_expected.json)와 단계·구분·순서가 모두 같음', () => {
    const got = path.flatMap((st) => [
      ...st.songs.map((s, i) => ({ id: s.id, stage: st.n, role: 'song' as const, order: i + 1 })),
      ...st.support.map((s, i) => ({ id: s.id, stage: st.n, role: 'support' as const, order: i + 1 })),
    ]);
    expect(got).toEqual(EXPECTED.songs);
  });
  it('42곡 중복·누락 없음, 미배정 0', () => {
    const ids = path.flatMap((st) => [...st.songs, ...st.support].map((s) => s.id));
    expect(ids).toHaveLength(42);
    expect(new Set(ids).size).toBe(42);
    expect([...ids].sort()).toEqual(BUILTIN.map((s) => s.id).sort());
  });
  it('보조 연습 = progression 곡만, 바레 코드 곡은 5단계에만', () => {
    for (const st of path) {
      for (const s of st.support) expect(BOOK.get(s.id)!.category).toBe('progression');
      for (const s of st.songs) expect(BOOK.get(s.id)!.category).not.toBe('progression');
      for (const s of [...st.songs, ...st.support]) expect(s.keys.some((k) => BARRE_CHORDS.has(k))).toBe(st.n === 5);
    }
  });
  it('단계마다 본곡 1곡 이상', () => {
    for (const st of path) expect(st.songs.length).toBeGreaterThan(0);
  });
  it('곡 코드 밖 키(사전 밖)는 단계 없음 → 목록에서 빠지고 unassigned로 보고', () => {
    const odd = { ...BUILTIN[0]!, id: 'x-odd', chordpro: '{title: x}\n[E]가 [C]나\n' };
    const book = new Map(BOOK); book.delete('x-odd');
    const p = buildPath([...BUILTIN, odd], book);
    expect(p.flatMap((st) => st.songs.map((s) => s.id))).not.toContain('x-odd');
    expect(p.unassigned).toEqual(['x-odd']);
  });
});

describe('다음 곡 추천(recommend) — 설계서 2.4 기대값', () => {
  it('a 새 사용자', () => expect(short(recommend(input([])))).toEqual(['pd-frere-jacques', 'learn1', ['C'], 1]));
  // 6차 재작업(검토 중2, PM 결정 2): 안내를 마치면 Hello, Ukulele의 코드(C·G7)를 익힌 코드로 본다 → 'C 하나만 배우면'이 아니라 ready·2단계
  it('b 안내 마침(Hello 친 것으로 봄, 그 곡 코드 C·G7 익힘)', () => expect(short(recommend(input([], [], ['original-hello-ukulele'])))).toEqual(['pd-frere-jacques', 'ready', [], 2]));
  it('c 할 줄 앎 C·G7', () => expect(short(recommend(input(['C', 'G7'])))).toEqual(['pd-frere-jacques', 'ready', [], 2]));
  it('d C·G7 + 트윙클 80%', () => expect(short(recommend(input(['C', 'G7'], [sess('builtin-twinkle', 0.8, 1)])))).toEqual(['pd-auld-lang-syne', 'ready', [], 2]));
  it('e C·G7·F·Am·C7', () => expect(short(recommend(input(['C', 'G7', 'F', 'Am', 'C7'])))).toEqual(['pd-auld-lang-syne', 'ready', [], 3]));
  it('f 4단계 코드 중 Em만 모름', () => expect(short(recommend(input(cum4.filter((c) => c !== 'Em'))))).toEqual(['original-snowman-friend', 'ready', [], 4]));
  it('g 1~4단계 모두 앎', () => expect(short(recommend(input(cum4)))).toEqual(['original-snowman-friend', 'ready', [], 5]));
  it('h 바레 빼고 다 앎 + 1~4단계 곡 모두 침 → 바레 곡 learn1', () => {
    const ss = upTo4.map((s, i) => sess(s.id, 0.5, i));
    expect(short(recommend(input(cum4, ss)))).toEqual(['original-evening-beach', 'learn1', ['Bm'], 5]);
  });
  it('j C·G7 + Hello·Mary 50%', () => {
    expect(short(recommend(input(['C', 'G7'], [sess('original-hello-ukulele', 0.5, 1), sess('builtin-mary-lamb', 0.5, 2)])))).toEqual(['pd-frere-jacques', 'ready', [], 2]);
  });
  it('i Em 모름 + 1~4단계 곡 모두 침 → 바레 대신 다시 치기(가장 오래된 곡)', () => {
    // 파이썬 기준 구현과 같게 startedAt = 원래 곡 순서(idx): 아리랑(idx 0)이 가장 오래됨
    const ss = BUILTIN.map((s, i) => ({ s, i })).filter(({ s }) => upTo4.some((p) => p.id === s.id)).map(({ s, i }) => sess(s.id, 0.5, i));
    const r = recommend(input(cum4.filter((c) => c !== 'Em'), ss));
    expect(short(r)).toEqual(['builtin-arirang', 'again', [], 4]);
    expect(r.lastAt).toBe(0);
  });
});

describe('추천 입력별 변화', () => {
  it('known 추가로 이유 learn1 → ready', () => {
    expect(recommend(input([])).reason).toBe('learn1');
    expect(recommend(input(['C', 'G7'])).reason).toBe('ready');
  });
  it(`일치율 ${LEARN_MATCH_MIN} 경계: 0.7은 익힘, 0.69는 아님`, () => {
    expect(LEARN_MATCH_MIN).toBe(0.7);
    expect(recommend(input(['C', 'G7'], [sess('builtin-twinkle', 0.7, 1)])).songId).toBe('pd-auld-lang-syne');
    expect(recommend(input(['C', 'G7'], [sess('builtin-twinkle', 0.69, 1)])).songId).toBe('pd-frere-jacques');
  });
  it('drill 기록은 무시(코드·연습한 곡 모두)', () => {
    const r = recommend(input(['C', 'G7'], [sess('pd-frere-jacques', 1, 1, 'drill'), sess('builtin-twinkle', 1, 2, 'drill')]));
    expect(r.songId).toBe('pd-frere-jacques');
  });
  it('반주 따라 치기(play) 기록도 무시(리텐션 1차 ⑤: 판정 없는 기록이 연습함·익힘이 되지 않게)', () => {
    const r = recommend(input(['C', 'G7'], [sess('pd-frere-jacques', 1, 1, 'play'), sess('builtin-twinkle', 1, 2, 'play')]));
    expect(r.songId).toBe('pd-frere-jacques');
  });
  it('extraPlayed 곡의 코드는 익힌 코드로 봄(배우기 길 계산에서만, 입력 known은 바꾸지 않음)', () => {
    const known: string[] = [];
    const inp = input(known, [], ['original-hello-ukulele']);
    const st = learnState(inp);
    expect(st.knownSet.has('C') && st.knownSet.has('G7')).toBe(true);
    expect(st.current).toBe(2);
    expect(known).toEqual([]);
    expect(inp.known).toEqual([]);
    expect(reasonText(recommend(inp))).not.toContain('하나만 배우면');
  });
  it('extraPlayed는 연습한 곡으로 봄', () => {
    const played = ['pd-frere-jacques'];
    expect(recommend(input(['C', 'G7'], [], played)).songId).toBe('original-umbrella-three');
  });
  it('exclude(방금 친 곡)는 빼고 추천', () => {
    expect(recommend(input(['C', 'G7']), 'pd-frere-jacques').songId).toBe('original-umbrella-three');
  });
  it('sessions null(읽는 중)도 빈 기록처럼 계산', () => {
    expect(recommend({ ...input([]), sessions: null }).songId).toBe('pd-frere-jacques');
  });
  it('learnN: 지금 단계 곡이 모두 새 코드 2개 이상일 때', () => {
    // C·G7만 알고 1단계 곡과 2단계의 '새 코드 1개' 곡(F만 더하는 곡)을 다 쳤으면 남은 2단계 곡은 모두 새 코드 2개 이상 → learnN
    const k = ['C', 'G7'];
    const st2 = path.find((s) => s.n === 2)!.songs.filter((s) => s.keys.filter((x) => !k.includes(x)).length === 1);
    const st1 = path.find((s) => s.n === 1)!.songs;
    // 6차 재작업: extraPlayed 곡의 코드는 익힌 코드가 되므로, '쳤지만 코드는 못 익힘'은 일치율 0.5 기록으로 만든다
    const played = [...st1, ...st2].map((s, i) => sess(s.id, 0.5, i));
    const r = recommend(input(k, played));
    expect(r.reason).toBe('learnN');
    expect(r.missing.length).toBeGreaterThanOrEqual(2);
    expect(r.stage).toBe(2);
  });
});

describe('바레 조기 추천 금지(무작위 상태 다수)', () => {
  it('4단계 코드를 다 익히기 전에는 Bm·Bb 곡 추천 0건 (5,000가지)', () => {
    let x = 12345;
    const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
    const c4 = [...cumulativeChords(4)];
    let bad = 0; let checked = 0;
    for (let t = 0; t < 5000; t++) {
      const known = c4.filter(() => rnd() < 0.6);
      const sessions = BUILTIN.filter(() => rnd() < 0.5).map((s, i) => sess(s.id, rnd(), i));
      const extra = BUILTIN.filter(() => rnd() < 0.1).map((s) => s.id);
      const inp = input(known, sessions, extra);
      const st = learnState(inp);
      if (c4.every((c) => st.knownSet.has(c))) continue;
      checked++;
      const r = recommend(inp);
      const keys = r.songId ? path.flatMap((p) => p.songs).find((s) => s.id === r.songId)!.keys : [];
      if (keys.some((k) => BARRE_CHORDS.has(k))) bad++;
    }
    expect(checked).toBeGreaterThan(1000);
    expect(bad).toBe(0);
  });
});

describe('이유 문구(reasonText)', () => {
  it('설계서 문구 표 그대로, 합니다체', () => {
    expect(reasonText({ songId: 'x', reason: 'ready', missing: [], stage: 2 })).toBe('할 줄 아는 코드로 칠 수 있습니다');
    expect(reasonText({ songId: 'x', reason: 'learn1', missing: ['F'], stage: 2 })).toBe('새 코드 F 하나만 배우면 칠 수 있습니다');
    expect(reasonText({ songId: 'x', reason: 'learnN', missing: ['Am', 'C7'], stage: 2 })).toBe('새 코드 2개(Am, C7)를 배우는 곡입니다');
    expect(reasonText({ songId: 'x', reason: 'again', missing: [], stage: 4, lastAt: new Date(2026, 11, 9, 12).getTime() })).toBe('다시 쳐 보면 좋습니다(마지막 연습 12. 9.)');
    expect(reasonText({ songId: null, reason: 'none', missing: [], stage: 5 })).toBe('추천할 곡이 없습니다. 아래 단계에서 골라 보세요');
  });
});
