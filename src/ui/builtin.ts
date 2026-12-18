/**
 * 기본곡 연결. 콘텐츠팀이 src/builtin/index.ts 에서 `export const builtinSongs: BuiltinSong[]`을 내보내면
 * 빌드 때 자동으로 그 곡들을 씀(import.meta.glob은 파일이 없으면 빈 객체 → 아래 시험용 가짜 곡 1개로 동작).
 */
import { getMeta, parseChordPro } from '../music/index.ts';
import type { Song, TimeSig } from '../store/types.ts';
import { getPattern } from '../accomp/patterns.ts';

export interface BuiltinSong {
  id: string;
  title: string;
  chordpro: string;
  license: 'public-domain' | 'original' | string;
  /** 5차: 분류(없으면 license로 추정, ./songbook.ts) */
  category?: 'traditional' | 'original' | 'progression';
  melody?: { beat: number; midi: number; dur: number }[];
  /** 5차: 곡 항목의 권장 스트로크(src/accomp/patterns.ts id). timeSig·bpm은 ChordPro {time}·{tempo}를 쓴다 */
  meta?: { strumPatternId?: string };
}

/**
 * 스트로크 패턴 id 대응표: 반주 패턴(PATTERNS)에 있고 곡 박자표와 맞으면 그대로, 아니면(없는 id·다른 박자표)
 * 그 박자표의 기본 패턴(4/4 basic44, 3/4 waltz34, 6/8 six8). 반주(getPattern)와 같은 규칙이라 화면 표시와 소리가 어긋나지 않는다.
 */
export function resolveStrumId(id: string | undefined, timeSig: TimeSig): string {
  return getPattern(id, timeSig).id;
}

/** 파일이 생기기 전 시험용(가짜 가사·창작 진행, 저작권 무관) */
export const FALLBACK_BUILTIN: BuiltinSong[] = [
  {
    id: 'builtin-sample',
    title: '연습용 예시곡',
    license: 'original',
    chordpro: [
      '{title: 연습용 예시곡}', '{key: C}', '{time: 4/4}', '{tempo: 80}',
      '{comment: 1절}',
      '[C]가나다라 마바[Am]사 아자차',
      '[F]카타파하 [G7]가나다 라마바',
      '[C]사아자 차카[Am]타 파하가',
      '[F]나다라 [G7]마바사 [C]아',
    ].join('\n') + '\n',
  },
];

const mods = import.meta.glob<{ builtinSongs?: BuiltinSong[] }>('../builtin/index.ts', { eager: true });

function isBuiltin(x: unknown): x is BuiltinSong {
  const o = x as BuiltinSong;
  return !!o && typeof o.id === 'string' && typeof o.title === 'string' && typeof o.chordpro === 'string';
}

export function loadBuiltinSources(): BuiltinSong[] {
  const list = Object.values(mods)[0]?.builtinSongs;
  return Array.isArray(list) && list.some(isBuiltin) ? list.filter(isBuiltin) : FALLBACK_BUILTIN;
}

const TIME: TimeSig[] = ['4/4', '3/4', '6/8'];

export function builtinToSong(b: BuiltinSong, view?: Song['view']): Song {
  const m = getMeta(parseChordPro(b.chordpro).doc);
  const timeSig: TimeSig = TIME.includes(m.time as TimeSig) ? (m.time as TimeSig) : '4/4';
  const bpm = Number(m.tempo);
  const s: Song = {
    id: b.id,
    title: b.title,
    // 무료판 D4: 모르는 라이선스 문자열은 'private-use'(링크 보내기 불가)로 둔다. 만료곡·창작곡만 링크 대상
    origin: { kind: 'builtin', license: b.license === 'public-domain' ? 'public-domain' : b.license === 'original' ? 'original' : 'private-use' },
    chordpro: b.chordpro,
    meta: { timeSig, bpm: bpm >= 40 && bpm <= 200 ? bpm : 90, strumPatternId: resolveStrumId(b.meta?.strumPatternId, timeSig) },
    view: view ?? { transpose: 0, easy: false },
    updatedAt: 0,
  };
  if (m.artist) s.artist = m.artist;
  if (m.key) s.meta.key = m.key;
  if (b.melody) s.melody = b.melody;
  return s;
}

export const builtinViewKey = (id: string) => `view:${id}`;
