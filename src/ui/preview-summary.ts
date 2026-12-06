/**
 * 가져오기 미리보기 요약(보안 r2 N3): 전체 ChordPro를 화면용 줄로 풀지 않고 글자를 한 번 훑어
 * 고유 코드(앞 CHIP_MAX개만 보관, 전체 수는 셈)·가사 줄 수·운지 없는 코드를 낸다. 처음 8줄 렌더는 워커가 만든 preview를 쓴다.
 */
import { bestShape } from '../music/index.ts';

export const CHIP_MAX = 50;
const CHORD_RE = /\[([^\]\s:]{1,16})(?::\d{1,2})?\]/g;

export function previewSummary(chordpro: string): { chords: string[]; totalChords: number; lyricLines: number; noShape: string[] } {
  const seen = new Set<string>();
  const chords: string[] = [];
  let lyricLines = 0;
  let start = 0;
  const text = chordpro ?? '';
  while (start <= text.length) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    const line = text.slice(start, end);
    const t = line.trimStart();
    if (t && !t.startsWith('{') && !t.startsWith('#')) {
      lyricLines++;
      CHORD_RE.lastIndex = 0;
      for (let m = CHORD_RE.exec(line); m; m = CHORD_RE.exec(line)) {
        const c = m[1]!;
        if (seen.has(c)) continue;
        seen.add(c);
        if (chords.length < CHIP_MAX) chords.push(c);
      }
    }
    start = end + 1;
  }
  return { chords, totalChords: seen.size, lyricLines, noShape: chords.filter((c) => !bestShape(c)) };
}
