/**
 * 쉬운 코드 대체(11_plan 1.4).
 *  1단계 확장음 줄이기: maj7·6·add9 → 장3화음, 9 → 7, m6·m7b5 → m, 7sus4 → sus4, dim7 → dim
 *        (7, m7, sus2, sus4, dim, aug는 유지 — 우쿨렐레에서 대체로 쉽고 곡 느낌을 크게 바꿈)
 *  2단계 분수 코드 베이스 제거: C/E → C
 *  3단계 난이도 4 이상 코드가 남으면 -5~+6반음 중 '난이도 합'이 가장 작은 조를 추천
 *        (동점이면 최고 난이도가 낮은 쪽 → 이동 폭이 작은 쪽 → 올리는 쪽)
 * 난이도는 운지 사전의 첫 운지(가장 쉬운 운지) 기준.
 */
import { formatChord, parseChord, type Quality } from './chordname';
import { bestShape } from './shapes';
import { transposeChord, transposeChordPro } from './transpose';
import { parseChordPro, serializeChordPro, mapChords, chordsOf } from './chordpro';

export const EXTENSION_REDUCTION: Readonly<Partial<Record<Quality, Quality>>> = {
  maj7: '',
  '6': '',
  add9: '',
  '9': '7',
  m6: 'm',
  m7b5: 'm',
  '7sus4': 'sus4',
  dim7: 'dim',
};

export const HARD_LEVEL = 4;

export type SimplifyStep = 'extension' | 'bass';

export function simplifyChord(name: string): { name: string; steps: SimplifyStep[] } {
  const c = parseChord(name);
  if (!c) return { name, steps: [] };
  const steps: SimplifyStep[] = [];
  const reduced = EXTENSION_REDUCTION[c.quality];
  if (reduced !== undefined) {
    c.quality = reduced;
    steps.push('extension');
  }
  if (c.bass !== undefined) {
    delete c.bass;
    delete c.bassName;
    steps.push('bass');
  }
  return { name: steps.length ? formatChord(c) : name, steps };
}

export function chordDifficulty(name: string): number | undefined {
  return bestShape(name)?.difficulty;
}

export interface KeyScore {
  shift: number;
  /** 등장 횟수 가중 난이도 합(사전에 없는 코드는 제외) */
  total: number;
  max: number;
}

export interface EasyKeyRecommendation {
  /** 난이도 HARD_LEVEL 이상 코드가 있어 조옮김을 권하는가 */
  needed: boolean;
  /** 추천 이동(반음). needed=false면 0 */
  shift: number;
  total: number;
  originalTotal: number;
  /** -5~+6 전체 순위(좋은 순) */
  ranking: KeyScore[];
}

function score(chords: readonly string[], shift: number): KeyScore {
  let total = 0;
  let max = 0;
  for (const ch of chords) {
    const d = chordDifficulty(shift === 0 ? ch : transposeChord(ch, shift));
    if (d === undefined) continue;
    total += d;
    max = Math.max(max, d);
  }
  return { shift, total, max };
}

/** 코드 목록(곡 등장 순서, 중복 포함)으로 쉬운 조를 추천한다 */
export function recommendEasyKey(chords: readonly string[]): EasyKeyRecommendation {
  const ranking: KeyScore[] = [];
  for (let s = -5; s <= 6; s++) ranking.push(score(chords, s));
  ranking.sort(
    (a, b) => a.total - b.total || a.max - b.max || Math.abs(a.shift) - Math.abs(b.shift) || b.shift - a.shift,
  );
  const original = ranking.find((r) => r.shift === 0)!;
  const needed = original.max >= HARD_LEVEL && ranking[0]!.total < original.total;
  const pick = needed ? ranking[0]! : original;
  return { needed, shift: pick.shift, total: pick.total, originalTotal: original.total, ranking };
}

export interface EasyResult {
  chordpro: string;
  /** 적용한 조옮김(반음). 0이면 없음 */
  shift: number;
  /** 바뀐 코드(원래 이름 → 최종 이름), 처음 등장 순서, 중복 제거 */
  changes: { from: string; to: string }[];
  recommendation: EasyKeyRecommendation;
}

/** ChordPro 문서에 쉬운 코드 3단계를 적용한다(원문 문자열은 바꾸지 않음) */
export function easyChordPro(text: string): EasyResult {
  const { doc } = parseChordPro(text);
  const original = chordsOf(doc);
  const simplified = mapChords(doc, (c) => simplifyChord(c).name);
  const rec = recommendEasyKey(chordsOf(simplified));
  let out = serializeChordPro(simplified);
  if (rec.needed) out = transposeChordPro(out, rec.shift);
  const final = chordsOf(parseChordPro(out).doc);
  const changes: { from: string; to: string }[] = [];
  const seen = new Set<string>();
  original.forEach((from, i) => {
    const to = final[i] ?? from;
    if (from !== to && !seen.has(from)) {
      seen.add(from);
      changes.push({ from, to });
    }
  });
  return { chordpro: out, shift: rec.needed ? rec.shift : 0, changes, recommendation: rec };
}
