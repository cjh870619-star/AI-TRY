// 5차 콘텐츠팀 A: 창작곡 15~20곡 + 코드 진행 연습곡 10곡 기획 조건 점검.
// 곡별 박 합계·운지 사전·멜로디 길이·강박 어울림은 test/music/builtin.test.ts가 모든 기본곡에 자동 적용한다.
import { describe, it, expect } from 'vitest';
import { builtinSongs, type BuiltinSong } from '../../src/builtin/index';
import { parseChordPro, chordsOf } from '../../src/music/chordpro';
import { bestShape } from '../../src/music/shapes';
import { builtinToSong } from '../../src/ui/builtin';

type Cat = { category?: string };
const PREV = new Set(['original-morning-walk', 'original-evening-beach']);
const cat = (s: BuiltinSong) => (s as BuiltinSong & Cat).category;
const created = builtinSongs.filter((s) => cat(s) === 'original' && !PREV.has(s.id));
const progs = builtinSongs.filter((s) => cat(s) === 'progression');
const SEVENTH = /7/;

function info(s: BuiltinSong) {
  const { doc } = parseChordPro(s.chordpro);
  const chords = chordsOf(doc);
  const bar = Number(s.meta!.timeSig.split('/')[0]);
  let beats = 0;
  let lyricChars = 0;
  for (const l of doc.lines)
    if (l.kind === 'lyrics')
      for (const p of l.parts) {
        beats += p.beats ?? 0;
        lyricChars += p.text.replace(/\s/g, '').length;
      }
  return { chords, bars: beats / bar, lyricChars, doc };
}

describe('5차 창작곡(콘텐츠팀 A)', () => {
  it('15~20곡, license original, category original, id 접두어 original-', () => {
    expect(created.length).toBeGreaterThanOrEqual(15);
    expect(created.length).toBeLessThanOrEqual(20);
    for (const s of created) {
      expect(s.license).toBe('original');
      expect(s.id.startsWith('original-')).toBe(true);
    }
  });

  it('난이도 단계: 코드 2개 곡, 3~4개 곡, 7th 코드 곡, 바레 코드 1개 포함 곡이 모두 있음', () => {
    const counts = created.map((s) => new Set(info(s).chords).size);
    expect(counts.filter((n) => n === 2).length).toBeGreaterThanOrEqual(3);
    expect(counts.filter((n) => n >= 3 && n <= 4).length).toBeGreaterThanOrEqual(3);
    const seventh = created.filter((s) => info(s).chords.some((c) => SEVENTH.test(c) && c !== 'G7' && c !== 'C7'));
    expect(seventh.length).toBeGreaterThanOrEqual(3);
    const barre = created.filter((s) => {
      const b = new Set(info(s).chords.filter((c) => bestShape(c)?.barre && !SEVENTH.test(c)));
      return b.size === 1;
    });
    expect(barre.length).toBeGreaterThanOrEqual(1);
    expect(barre.length).toBeLessThanOrEqual(2);
  });

  it('박자 4/4·3/4·6/8 모두, 영어 곡 2~4곡, 길이 8~24마디, 멜로디 있음', () => {
    const ts = new Set(created.map((s) => s.meta!.timeSig));
    expect(ts).toEqual(new Set(['4/4', '3/4', '6/8']));
    const english = created.filter((s) => !/[가-힣]/.test(info(s).doc.lines.map((l) => (l.kind === 'lyrics' ? l.parts.map((p) => p.text).join('') : '')).join('')));
    expect(english.length).toBeGreaterThanOrEqual(2);
    expect(english.length).toBeLessThanOrEqual(4);
    for (const s of created) {
      const { bars } = info(s);
      expect(bars, s.title).toBeGreaterThanOrEqual(8);
      expect(bars, s.title).toBeLessThanOrEqual(24);
      expect(s.melody?.length, s.title).toBeGreaterThan(0);
    }
  });
});

describe('5차 코드 진행 연습곡(콘텐츠팀 A)', () => {
  it('10곡, 가사·멜로디 없음, original·progression, 8~16마디', () => {
    expect(progs.length).toBe(10);
    for (const s of progs) {
      const i = info(s);
      expect(s.license).toBe('original');
      expect(s.melody).toBeUndefined();
      expect(i.lyricChars, s.title).toBe(0);
      expect(i.bars, s.title).toBeGreaterThanOrEqual(8);
      expect(i.bars, s.title).toBeLessThanOrEqual(16);
    }
  });

  it('요청한 진행 종류: 12마디 블루스(7th), 왈츠 3/4, 6/8, 단조 i–iv–V7, ii–V–I, 바레', () => {
    const by = (re: RegExp) => progs.find((s) => re.test(s.title))!;
    const blues = by(/블루스/);
    expect(info(blues).bars).toBe(12);
    expect(info(blues).chords.every((c) => SEVENTH.test(c))).toBe(true);
    expect(by(/왈츠/).meta!.timeSig).toBe('3/4');
    expect(by(/6\/8/).meta!.timeSig).toBe('6/8');
    expect(new Set(info(by(/단조/)).chords)).toEqual(new Set(['Am', 'Dm', 'E7']));
    expect(info(by(/ii–V–I/)).chords.slice(0, 3)).toEqual(['Am7', 'D7', 'Gmaj7']);
    expect(info(by(/바레/)).chords.some((c) => bestShape(c)?.barre)).toBe(true);
    expect(info(by(/4코드/)).chords.slice(0, 4)).toEqual(['C', 'G', 'Am', 'F']);
    expect(info(by(/50년대/)).chords.slice(0, 4)).toEqual(['C', 'Am', 'F', 'G7']);
  });

  it('멜로디 없는 곡도 앱 Song으로 변환됨(멜로디 필드 없음)', () => {
    for (const s of progs) {
      const song = builtinToSong(s);
      expect(song.melody).toBeUndefined();
      expect(song.meta.timeSig).toBe(s.meta!.timeSig);
      expect(song.meta.bpm).toBe(s.meta!.bpm);
    }
  });
});
