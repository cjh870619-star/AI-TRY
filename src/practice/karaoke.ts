/**
 * 연습 화면 노래방식 가사(대표 요청 12. 18.): 지금 줄과 다음 줄을 코드와 함께, 지금 칠 코드 칸을 표시.
 * events(박마다 1개)와 lineOf(그 박의 ChordPro 줄)로 계산한다. 순수 함수(Node 시험 가능).
 */
import type { ChordProLine, LyricPart } from '../music/chordpro.ts';

export interface KaraokeLine { line: number; parts: LyricPart[] }
export interface KaraokeView {
  now: KaraokeLine | null;
  /** now 안에서 지금 박이 든 칸(코드가 있는 칸) 인덱스. 카운트인 중이면 -1 */
  on: number;
  next: KaraokeLine | null;
  /** 다음 줄이 시작될 때까지 남은 박(지금 박 포함 안 함). 다음 줄이 없으면 null */
  toNext: number | null;
}

/** idx = 지금 박의 이벤트 인덱스(카운트인 중이면 0과 countIn=true) */
export function karaokeView(lines: readonly ChordProLine[], lineOf: readonly number[], idx: number, countIn = false): KaraokeView {
  const at = (n: number | undefined): KaraokeLine | null => {
    if (n === undefined) return null;
    const l = lines[n];
    return l && l.kind === 'lyrics' ? { line: n, parts: l.parts } : null;
  };
  if (!lineOf.length) return { now: null, on: -1, next: null, toNext: null };
  const i = Math.max(0, Math.min(lineOf.length - 1, idx));
  const curLine = lineOf[i]!;
  let first = i;
  while (first > 0 && lineOf[first - 1] === curLine) first--;
  let nextLine: number | undefined;
  let nextAt = -1;
  for (let k = i + 1; k < lineOf.length; k++) if (lineOf[k] !== curLine) { nextLine = lineOf[k]; nextAt = k; break; }
  const now = at(curLine);
  let on = -1;
  // 박 표기가 없는 코드가 있으면 칸 위치를 알 수 없으므로 표시하지 않는다(가져온 곡 등)
  if (now && !countIn && now.parts.every((p) => p.chord === undefined || p.beats !== undefined)) {
    let elapsed = i - first;
    for (let p = 0; p < now.parts.length; p++) {
      const part = now.parts[p]!;
      if (part.chord === undefined || part.beats === undefined) continue;
      if (elapsed < part.beats) { on = p; break; }
      elapsed -= part.beats;
    }
  }
  const next = at(nextLine);
  return { now, on, next, toNext: next ? nextAt - i : null };
}
