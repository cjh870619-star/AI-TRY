/**
 * 6차 U2 배우기 길 순수 모형(개발팀 M). 근거: 30_design_v6.md 2.1~2.4, 기준 구현 30_tools/learn_path.py.
 * - 단계: 새로 배우는 코드 기준 5단계(누적 집합 단조 증가). 곡 단계 = 곡 코드 키 집합이 처음 누적 집합에 들어가는 단계.
 * - 표는 하드코딩하지 않고 규칙으로 계산한다(단위 시험이 설계서 배정표와 비교).
 * - '다음 곡': 지금 칠 수 있는 곡 → 새 코드 1개 → 새 코드 여러 개 → 다시 치기. 4단계까지의 코드를 다 익히기 전에는 바레 곡(Bm·Bb) 추천 금지.
 */
import type { PracticeSession, Song } from '../../store/types.ts';
import { chordKey } from '../known-chords.ts';
import { songChordNames, songLevel, type BookInfo, type SongLevel } from '../songbook.ts';
import type { LearnInput } from './contract.ts';

export interface Stage { n: 1 | 2 | 3 | 4 | 5; name: string; newChords: readonly string[] }

export const STAGES: readonly Stage[] = [
  { n: 1, name: '첫 두 코드', newChords: ['C', 'G7'] },
  { n: 2, name: '기본 코드', newChords: ['F', 'Am', 'C7'] },
  { n: 3, name: '새 모양 코드', newChords: ['G', 'Dm', 'E7', 'A7', 'Cmaj7', 'Am7'] },
  { n: 4, name: 'G조 코드', newChords: ['D7', 'Em', 'Em7', 'Gmaj7'] },
  { n: 5, name: '바레 코드', newChords: ['Bm', 'Bb'] },
];
/** 바레 코드 = 5단계 새 코드 */
export const BARRE_CHORDS: ReadonlySet<string> = new Set(STAGES[4]!.newChords);
/** 연습 기록의 코드 일치율이 이 값 이상이면 그 곡의 코드를 익힌 것으로 본다 */
export const LEARN_MATCH_MIN = 0.7;

const CUM: ReadonlyArray<ReadonlySet<string>> = STAGES.map((_, i) => new Set(STAGES.slice(0, i + 1).flatMap((s) => s.newChords)));

/** n단계까지의 누적 코드(n ≤ 0이면 빈 집합) */
export function cumulativeChords(n: number): ReadonlySet<string> {
  if (n <= 0) return new Set();
  return CUM[Math.min(n, 5) - 1]!;
}

/** 코드 키 집합이 처음 들어가는 단계(밖 코드가 있으면 null) */
export function stageOf(chordKeys: Iterable<string>): Stage['n'] | null {
  const keys = [...chordKeys];
  for (const st of STAGES) if (keys.every((k) => CUM[st.n - 1]!.has(k))) return st.n;
  return null;
}

export interface PathSong {
  id: string;
  title: string;
  song: Song;
  /** 정규화 코드 키(등장 순, 중복 없음). 해석 못한 코드는 '?이름' */
  keys: string[];
  /** 화면 표시용 코드 이름(원래 조) */
  names: string[];
  stage: Stage['n'];
  support: boolean;
  level: SongLevel;
  bpm: number;
  idx: number;
}
export interface PathStage extends Stage { songs: PathSong[]; support: PathSong[] }
export type LearnPath = PathStage[] & { unassigned: string[] };

const LV: Record<SongLevel, number> = { easy: 0, normal: 1, hard: 2 };

function songNames(s: Song, info: BookInfo | undefined): string[] {
  return info ? info.chords : songChordNames(s.chordpro);
}

const cache = new WeakMap<readonly Song[], { book: ReadonlyMap<string, BookInfo>; path: LearnPath }>();

/** 기본곡 → 단계별 본곡·보조(코드 진행) 순서 */
export function buildPath(builtin: readonly Song[], book: ReadonlyMap<string, BookInfo>): LearnPath {
  const hit = cache.get(builtin);
  if (hit && hit.book === book) return hit.path;
  const items: (PathSong & { newCount: number })[] = [];
  const unassigned: string[] = [];
  builtin.forEach((s, idx) => {
    const info = book.get(s.id);
    const names = songNames(s, info);
    const keys: string[] = [];
    for (const nm of names) {
      const k = chordKey(nm) ?? `?${nm}`;
      if (!keys.includes(k)) keys.push(k);
    }
    const stage = stageOf(keys);
    if (stage === null) { unassigned.push(s.id); return; }
    const prev = cumulativeChords(stage - 1);
    items.push({
      id: s.id, title: s.title, song: s, keys, names, stage,
      support: info?.category === 'progression',
      level: info?.level ?? songLevel(names), bpm: s.meta.bpm, idx,
      newCount: keys.filter((k) => !prev.has(k)).length,
    });
  });
  const cmp = (a: typeof items[number], b: typeof items[number]) =>
    a.newCount - b.newCount || LV[a.level] - LV[b.level] || a.keys.length - b.keys.length || a.bpm - b.bpm || a.idx - b.idx;
  const strip = ({ newCount: _n, ...rest }: typeof items[number]): PathSong => rest;
  const stages = STAGES.map((st) => {
    const mine = items.filter((x) => x.stage === st.n).sort(cmp);
    return { ...st, songs: mine.filter((x) => !x.support).map(strip), support: mine.filter((x) => x.support).map(strip) };
  });
  const path = Object.assign(stages, { unassigned });
  cache.set(builtin, { book, path });
  return path;
}

export type Reason = 'ready' | 'learn1' | 'learnN' | 'again' | 'none';
export interface Recommendation {
  songId: string | null;
  reason: Reason;
  /** 아직 모르는 코드(곡 등장 순) */
  missing: string[];
  /** 지금 단계 S */
  stage: Stage['n'];
  /** again일 때 마지막 연습 시각 */
  lastAt?: number;
}

export interface LearnState {
  path: LearnPath;
  /** 익힌 코드 K = known ∪ 일치율 0.7 이상 기록이 있는 곡의 코드 ∪ extraPlayed 곡의 코드 */
  knownSet: Set<string>;
  /** 연습한 곡 = 연습 기록(drill 제외)이 있는 곡 ∪ extraPlayed */
  played: Set<string>;
  /** 곡별 마지막 연습 시각(drill 제외) */
  lastAt: Map<string, number>;
  /** 지금 단계 S(모두 익혔으면 5) */
  current: Stage['n'];
  /** 1~5단계 모두 익힘 */
  allDone: boolean;
}

function songSessions(sessions: readonly PracticeSession[] | null): PracticeSession[] {
  // 리텐션 1차 ⑤: 반주 따라 치기('play')는 판정이 없어 배우기 길(연습함·익힘)에서 뺀다
  return (sessions ?? []).filter((s) => s && s.kind !== 'drill' && s.kind !== 'play' && typeof s.songId === 'string');
}

export function learnState(input: LearnInput): LearnState {
  const path = buildPath(input.builtin, input.book);
  const byId = new Map(path.flatMap((st) => [...st.songs, ...st.support]).map((s) => [s.id, s]));
  const knownSet = new Set<string>();
  for (const k of input.known) { const n = chordKey(k); if (n) knownSet.add(n); }
  const played = new Set<string>(input.extraPlayed);
  // 6차 재작업(검토 중2, PM 결정 2): extraPlayed(안내에서 친 곡)의 코드도 익힌 코드로 본다. 이 계산에서만 쓰고 known(할 줄 아는 코드 설정값)은 바꾸지 않음
  for (const id of input.extraPlayed) for (const k of byId.get(id)?.keys ?? []) if (!k.startsWith('?')) knownSet.add(k);
  const lastAt = new Map<string, number>();
  for (const s of songSessions(input.sessions)) {
    played.add(s.songId);
    const t = Number(s.startedAt) || 0;
    lastAt.set(s.songId, Math.max(lastAt.get(s.songId) ?? -Infinity, t));
    const rate = s.summary?.chordMatchRate;
    if (typeof rate === 'number' && rate >= LEARN_MATCH_MIN) {
      for (const k of byId.get(s.songId)?.keys ?? []) if (!k.startsWith('?')) knownSet.add(k);
    }
  }
  const firstOpen = STAGES.find((st) => !st.newChords.every((c) => knownSet.has(c)));
  return { path, knownSet, played, lastAt, current: firstOpen?.n ?? 5, allDone: !firstOpen };
}

/** '다음 곡' 1곡. exclude = 방금 친 곡 */
export function recommend(input: LearnInput, exclude?: string): Recommendation {
  const st = learnState(input);
  const cur = st.current;
  const pool = st.path.filter((p) => p.n <= cur).flatMap((p) => p.songs)
    .filter((s) => s.id !== exclude && !(cur < 5 && s.keys.some((k) => BARRE_CHORDS.has(k))));
  // 단계 안 순서 = 단계 목록 순서(pool은 단계 오름차순·단계 안 순서로 이미 정렬됨)
  const order = new Map(pool.map((s, i) => [s.id, i]));
  const miss = (s: PathSong) => s.keys.filter((k) => !st.knownSet.has(k));
  const fresh = pool.filter((s) => !st.played.has(s.id));

  const ready = fresh.filter((s) => miss(s).length === 0).sort((a, b) => b.stage - a.stage || order.get(a.id)! - order.get(b.id)!);
  if (ready[0]) return { songId: ready[0].id, reason: 'ready', missing: [], stage: cur };
  const atCur = fresh.filter((s) => s.stage === cur);
  const one = atCur.find((s) => miss(s).length === 1);
  if (one) return { songId: one.id, reason: 'learn1', missing: miss(one), stage: cur };
  const many = [...atCur].sort((a, b) => miss(a).length - miss(b).length || order.get(a.id)! - order.get(b.id)!)[0];
  if (many) return { songId: many.id, reason: 'learnN', missing: miss(many), stage: cur };
  const again = pool.filter((s) => st.lastAt.has(s.id))
    .sort((a, b) => st.lastAt.get(a.id)! - st.lastAt.get(b.id)! || order.get(a.id)! - order.get(b.id)!)[0];
  if (again) return { songId: again.id, reason: 'again', missing: [], stage: cur, lastAt: st.lastAt.get(again.id)! };
  return { songId: null, reason: 'none', missing: [], stage: cur };
}

/** 추천 이유 한 줄(설계서 2.4 문구 표) */
export function reasonText(rec: Recommendation): string {
  switch (rec.reason) {
    case 'ready': return '할 줄 아는 코드로 칠 수 있습니다';
    case 'learn1': return `새 코드 ${rec.missing[0] ?? ''} 하나만 배우면 칠 수 있습니다`;
    case 'learnN': return `새 코드 ${rec.missing.length}개(${rec.missing.join(', ')})를 배우는 곡입니다`;
    case 'again': {
      if (rec.lastAt === undefined) return '다시 쳐 보면 좋습니다';
      const d = new Date(rec.lastAt);
      return `다시 쳐 보면 좋습니다(마지막 연습 ${d.getMonth() + 1}. ${d.getDate()}.)`;
    }
    default: return '추천할 곡이 없습니다. 아래 단계에서 골라 보세요';
  }
}
