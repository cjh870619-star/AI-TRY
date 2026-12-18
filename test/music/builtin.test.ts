// 기본 탑재곡 점검: 파싱·운지 사전·라이선스·박 합계·멜로디-코드 어울림
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtinSongs, type BuiltinSong } from '../../src/builtin/index';
import { parseMelody, noteToMidi } from '../../src/builtin/melody';
import { parseChordPro, getMeta, chordsOf, type ChordProDoc } from '../../src/music/chordpro';
import { parseChord, chordTones } from '../../src/music/chordname';
import { getShapes, bestShape } from '../../src/music/shapes';
import { CATALOG, type CatalogBody } from '../../src/catalog/index';

const EPS = 1e-9;
const NON_OVERLAP = ['G7', 'C7', 'E7', 'A7']; // 표준 튜닝에서 줄 겹침 없는 코드(14_dev_B 2.2)
/** 5차 콘텐츠팀 A: 바레 연습용으로 창작곡에만 난이도 4를 허용하는 코드 */
const BARRE_PRACTICE = new Set(['Bb']);
const isProgression = (s: BuiltinSong) => (s as BuiltinSong & { category?: string }).category === 'progression';

interface ChordSpan { chord: string; start: number; beats: number }

function barLength(timeSig: string): number {
  const [n] = timeSig.split('/');
  return Number(n);
}

/** 가사 줄의 코드를 순서대로 이어 붙인 시간표와 줄별 박 합계 */
function timeline(doc: ChordProDoc): { spans: ChordSpan[]; lineBeats: number[]; missingBeats: string[] } {
  const spans: ChordSpan[] = [];
  const lineBeats: number[] = [];
  const missingBeats: string[] = [];
  let t = 0;
  for (const line of doc.lines) {
    if (line.kind !== 'lyrics') continue;
    let sum = 0;
    for (const p of line.parts) {
      if (p.chord === undefined) continue;
      if (p.beats === undefined) {
        missingBeats.push(p.chord);
        continue;
      }
      spans.push({ chord: p.chord, start: t, beats: p.beats });
      t += p.beats;
      sum += p.beats;
    }
    if (sum > 0) lineBeats.push(sum);
  }
  return { spans, lineBeats, missingBeats };
}

function chordAt(spans: ChordSpan[], beat: number): string | undefined {
  return spans.find((s) => beat >= s.start - EPS && beat < s.start + s.beats - EPS)?.chord;
}

/** 강박(3/4: 1박, 4/4: 1·3박, 6/8: 1·4번째 8분) 멜로디 음이 그 박 코드의 구성음인 비율 */
function strongBeatFit(song: BuiltinSong, spans: ChordSpan[], total: number): { hit: number; n: number; misses: string[] } {
  const ts = song.meta!.timeSig;
  const bar = barLength(ts);
  const strong = ts === '4/4' ? [0, 2] : ts === '6/8' ? [0, 3] : [0];
  let hit = 0;
  let n = 0;
  const misses: string[] = [];
  for (let b = 0; b < total; b += bar) {
    for (const s of strong) {
      const pos = b + s;
      const note = song.melody!.find((m) => pos >= m.beat - EPS && pos < m.beat + m.dur - EPS);
      const chord = chordAt(spans, pos);
      if (!note || !chord) continue; // 쉼표·코드 없음은 제외
      n++;
      const tones = chordTones(parseChord(chord)!);
      if (tones.includes(note.midi % 12)) hit++;
      else misses.push(`${pos}박 ${chord}/${note.midi}`);
    }
  }
  return { hit, n, misses };
}

const licensesMd = readFileSync(join(__dirname, '../../src/builtin/LICENSES.md'), 'utf8');

describe('기본곡 목록', () => {
  it('공공영역 3곡 이상(5차 콘텐츠팀 B 만료곡 포함) + 창작 2곡 이상(5차 콘텐츠팀 A 추가분 포함), id 중복 없음', () => {
    const pd = builtinSongs.filter((s) => s.license === 'public-domain');
    const orig = builtinSongs.filter((s) => s.license === 'original');
    expect(pd.length).toBeGreaterThanOrEqual(3);
    expect(orig.length).toBeGreaterThanOrEqual(2);
    expect(new Set(builtinSongs.map((s) => s.id)).size).toBe(builtinSongs.length);
  });

  it('멜로디 표기 변환기: 음이름 → MIDI', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('F#4')).toBe(66);
    expect(noteToMidi('C#5')).toBe(73);
    expect(parseMelody('C4:1 r:1 | E4:2')).toEqual([
      { beat: 0, midi: 60, dur: 1 },
      { beat: 2, midi: 64, dur: 2 },
    ]);
  });
});

// 무료판 D8: 곡 받기 목록의 곡도 기본곡과 같은 기준(박 합계·멜로디·강박 어울림·난이도·LICENSES.md)으로 점검한다
const catalogBodies = import.meta.glob<{ default: CatalogBody }>('../../src/catalog/songs/*.ts', { eager: true });
const catalogSongs: BuiltinSong[] = CATALOG.map((e) => {
  const body = catalogBodies[`../../src/catalog/songs/${e.id}.ts`]!.default;
  return { id: e.id, title: e.title, chordpro: body.chordpro, license: e.license, category: 'traditional', melody: body.melody ? parseMelody(body.melody) : undefined, meta: { timeSig: e.timeSig, bpm: e.bpm, strumPatternId: e.strumPatternId } };
});

describe.each([...builtinSongs, ...catalogSongs].map((s) => [s.title, s] as const))('%s', (_title, song) => {
  const { doc, issues } = parseChordPro(song.chordpro);
  const meta = getMeta(doc);
  const tl = timeline(doc);
  const bar = barLength(song.meta!.timeSig);
  const total = tl.spans.reduce((a, s) => a + s.beats, 0);

  it('ChordPro 파서가 문제(issues) 없이 해석', () => {
    expect(issues).toEqual([]);
    expect(doc.lines.length).toBeGreaterThan(0);
  });

  it('license 필드와 LICENSES.md 기재', () => {
    expect(['public-domain', 'original']).toContain(song.license);
    expect(licensesMd).toContain(song.title);
  });

  it('메타(title·key·time·tempo)가 index 값과 일치', () => {
    expect(meta.title).toBe(song.title);
    expect(meta.key).toBeTruthy();
    expect(meta.time).toBe(song.meta!.timeSig);
    expect(Number(meta.tempo)).toBe(song.meta!.bpm);
  });

  it('모든 코드가 이름 해석되고 운지 사전에 있음, 난이도 제한', () => {
    const names = chordsOf(doc);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(parseChord(name), name).not.toBeNull();
      expect(getShapes(name).length, name).toBeGreaterThan(0);
      const d = bestShape(name)!.difficulty;
      // 공공영역 편곡은 난이도 1~2만, 창작2의 기획 코드(Em·D7·Bm)만 3 허용
      // 5차: 창작곡의 바레 연습 코드(Bb)는 4까지
      expect(d, name).toBeLessThanOrEqual(song.license === 'public-domain' ? 2 : BARRE_PRACTICE.has(name) ? 4 : 3);
    }
  });

  it('모든 코드에 박 정보가 있고 줄마다·곡 전체 박 합계가 마디 단위', () => {
    expect(tl.missingBeats).toEqual([]);
    for (const b of tl.lineBeats) expect(b % bar).toBe(0);
    expect(total % bar).toBe(0);
    // 코드는 마디 경계를 넘지 않음
    for (const s of tl.spans) {
      const inBar = s.start % bar;
      expect(inBar + s.beats, `${s.chord}@${s.start}`).toBeLessThanOrEqual(bar + EPS);
    }
  });

  // 5차: 코드 진행 연습곡(category 'progression')은 멜로디가 없다 → 멜로디 검사 대신 '없음'을 확인
  if (isProgression(song)) {
    it('코드 진행 연습곡: 멜로디 없음', () => {
      expect(song.melody).toBeUndefined();
    });
  } else {
  it('멜로디: 순서·겹침 없음·마디 경계 안·길이가 코드 시간표와 같음', () => {
    const mel = song.melody!;
    expect(mel.length).toBeGreaterThan(0);
    let prevEnd = 0;
    for (const m of mel) {
      expect(Number.isInteger(m.midi)).toBe(true);
      expect(m.midi).toBeGreaterThanOrEqual(55); // 우쿨렐레·노래 음역 대략(G3 이상)
      expect(m.midi).toBeLessThanOrEqual(81); // A5 이하
      expect(m.dur).toBeGreaterThan(0);
      expect(m.beat).toBeGreaterThanOrEqual(prevEnd - EPS);
      const inBar = m.beat % bar;
      expect(inBar + m.dur, `음 ${m.midi}@${m.beat}`).toBeLessThanOrEqual(bar + EPS);
      prevEnd = m.beat + m.dur;
    }
    expect(Math.abs(prevEnd - total)).toBeLessThan(EPS);
  });

  it('강박 멜로디 음이 코드 구성음인 비율 ≥ 60%', () => {
    const r = strongBeatFit(song, tl.spans, total);
    expect(r.n).toBeGreaterThan(0);
    const ratio = r.hit / r.n;
    console.log(`[builtin] ${song.title}: 강박 ${r.n}개 중 ${r.hit}개 일치(${(ratio * 100).toFixed(1)}%)${r.misses.length ? ' 불일치 ' + r.misses.join(', ') : ''}`);
    expect(ratio).toBeGreaterThanOrEqual(0.6);
  });
  }

  if (song.license === 'original') {
    it('창작곡: 겹침 없는 코드(G7·C7·E7·A7) 1회 이상, 작사·작곡 표기', () => {
      const names = chordsOf(doc);
      expect(names.some((n) => NON_OVERLAP.includes(n))).toBe(true);
      if (!isProgression(song)) expect(meta.lyricist).toContain('Claude');
      expect(meta.composer).toContain('Claude');
    });
  }
});

describe('창작곡 기획(11_plan 6장) 일치', () => {
  const get = (id: string) => builtinSongs.find((s) => s.id === id)!;
  it('아침 산책: 4/4·80BPM, C·Am·F·G(+G7), 마디당 코드 1개', () => {
    const s = get('original-morning-walk');
    expect(s.meta).toMatchObject({ timeSig: '4/4', bpm: 80 });
    const { doc } = parseChordPro(s.chordpro);
    expect(new Set(chordsOf(doc))).toEqual(new Set(['C', 'Am', 'F', 'G', 'G7']));
    for (const sp of timeline(doc).spans) expect(sp.beats).toBe(4);
  });
  it('저녁 바닷가: 3/4·96BPM, G·Em·C·D7, 브리지에 Bm', () => {
    const s = get('original-evening-beach');
    expect(s.meta).toMatchObject({ timeSig: '3/4', bpm: 96 });
    const { doc } = parseChordPro(s.chordpro);
    const all = new Set(chordsOf(doc));
    for (const c of ['G', 'Em', 'C', 'D7', 'Bm']) expect(all.has(c), c).toBe(true);
    const bridge = doc.lines.filter((l) => l.kind === 'lyrics' && l.section === 'bridge');
    expect(bridge.length).toBeGreaterThan(0);
    expect(bridge.some((l) => l.kind === 'lyrics' && l.parts.some((p) => p.chord === 'Bm'))).toBe(true);
  });
});
