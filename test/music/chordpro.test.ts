import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseChordPro, serializeChordPro, getMeta, chordsOf, mapChords, type ChordProLine } from '../../src/music/chordpro';

const dir = join(__dirname, 'fixtures/chordpro');
const files = readdirSync(dir).filter((f) => f.endsWith('.cho')).sort();

describe('ChordPro 왕복(파싱→직렬화) — 가짜 가사 픽스처 20개', () => {
  it('픽스처가 20개다', () => expect(files.length).toBe(20));
  for (const f of files) {
    it(f, () => {
      const src = readFileSync(join(dir, f), 'utf8');
      const { doc, issues } = parseChordPro(src);
      expect(issues).toEqual([]);
      expect(serializeChordPro(doc)).toBe(src);
      // 두 번째 왕복도 같은 구조
      expect(parseChordPro(serializeChordPro(doc)).doc).toEqual(doc);
    });
  }
});

describe('ChordPro 파서 세부', () => {
  it('메타 지시어를 읽는다(긴 이름 기준)', () => {
    const { doc } = parseChordPro(readFileSync(join(dir, '02-beats.cho'), 'utf8'));
    expect(getMeta(doc)).toEqual({ title: '박자 연습곡', time: '4/4', tempo: '92', capo: '2' });
  });

  it('짧은 지시어는 긴 이름으로 정규화', () => {
    const { doc } = parseChordPro('{t:가짜}\n{st: 부제}\n{c: 설명}\n{soc}\n[C]가\n{eoc}\n');
    expect(serializeChordPro(doc)).toBe('{title: 가짜}\n{subtitle: 부제}\n{comment: 설명}\n{start_of_chorus}\n[C]가\n{end_of_chorus}\n');
  });

  it('인라인 코드·박 정보를 부분으로 나눈다', () => {
    const { doc } = parseChordPro('가[C:4]나다 [G7]라\n');
    expect(doc.lines[0]).toEqual({
      kind: 'lyrics',
      parts: [{ text: '가' }, { chord: 'C', beats: 4, text: '나다 ' }, { chord: 'G7', text: '라' }],
    } satisfies ChordProLine);
  });

  it('숫자 대괄호 [4]는 바로 앞 코드의 박 수로 합치고 코드로 보지 않는다', () => {
    const { doc, issues } = parseChordPro('[C][4]가나 [G7][2]다 [1]라\n');
    expect(chordsOf(doc)).toEqual(['C', 'G7']);
    expect(serializeChordPro(doc)).toBe('[C:4]가나 [G7:2]다 라\n');
    expect(issues.map((i) => i.code)).toEqual(['stray-beats']);
  });

  it('구간 안의 섹션 정보', () => {
    const { doc } = parseChordPro(readFileSync(join(dir, '03-chorus.cho'), 'utf8'));
    const lyr = doc.lines.filter((l) => l.kind === 'lyrics');
    expect(lyr.map((l) => (l.kind === 'lyrics' ? l.section : undefined))).toEqual(['verse', 'verse', 'chorus', 'chorus']);
  });

  it('탭 구간 안은 해석하지 않는다', () => {
    const { doc } = parseChordPro(readFileSync(join(dir, '08-tab.cho'), 'utf8'));
    expect(chordsOf(doc)).toEqual(['C']);
  });

  it('mapChords는 원본을 바꾸지 않고 새 문서를 만든다', () => {
    const { doc } = parseChordPro('[C:2]가 [G]나\n');
    const out = mapChords(doc, (c) => c + 'm');
    expect(serializeChordPro(out)).toBe('[Cm:2]가 [Gm]나\n');
    expect(serializeChordPro(doc)).toBe('[C:2]가 [G]나\n');
  });

  it('CRLF·닫히지 않은 대괄호·잘못된 지시어도 예외 없이 처리', () => {
    const { doc, issues } = parseChordPro('{title: 가}\r\n[C가나 [G]다\r\n{\r\n');
    expect(serializeChordPro(doc)).toBe('{title: 가}\n\\[C가나 [G]다\n\\{\n');
    expect(issues.map((i) => i.code)).toEqual(['unclosed-bracket', 'bad-directive']);
  });

  it('지나치게 긴 입력은 잘라내고 issue를 남긴다', () => {
    const big = '[C]가나다\n'.repeat(200_000);
    const { doc, issues } = parseChordPro(big, { maxLength: 100_000 });
    expect(issues.some((i) => i.code === 'too-long')).toBe(true);
    expect(doc.lines.length).toBeLessThanOrEqual(100_000 / 4);
  });

  it('beats:false 옵션은 박 정보를 빼고 표준 ChordPro로 내보낸다', () => {
    const { doc } = parseChordPro('[C:4]가 [G:2]나\n');
    expect(serializeChordPro(doc, { beats: false })).toBe('[C]가 [G]나\n');
  });
});
