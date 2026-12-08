/**
 * 앱 기본 탑재곡(배포 번들 포함).
 * - 'public-domain': 작사·작곡자 사후 70년 경과(또는 작자 미상 전래) 확인곡. 편곡·채보는 콘텐츠팀 신규 작업
 * - 'original': Claude(콘텐츠팀) 창작곡
 * 저작권 판정 근거·출처·확인일: ./LICENSES.md
 *
 * melody.beat는 곡 시작부터 센 박 위치(0부터, 박자표 분모 단위), dur는 박 수. 자세한 표기는 ./melody.ts
 */
import arirangCho from './songs/arirang.cho?raw';
import twinkleCho from './songs/twinkle.cho?raw';
import maryCho from './songs/mary.cho?raw';
import morningWalkCho from './songs/morning-walk.cho?raw';
import eveningBeachCho from './songs/evening-beach.cho?raw';
import {
  ARIRANG_MELODY,
  TWINKLE_MELODY,
  MARY_MELODY,
  MORNING_WALK_MELODY,
  EVENING_BEACH_MELODY,
  parseMelody,
  type MelodyNote,
} from './melody';

export type BuiltinLicense = 'public-domain' | 'original';
export type BuiltinTimeSig = '4/4' | '3/4' | '6/8';

export interface BuiltinSong {
  id: string;
  title: string;
  artist?: string;
  chordpro: string;
  license: BuiltinLicense;
  /** 5차: 라이브러리 분류. 없으면 license로 추정(public-domain → traditional, original → original) */
  category?: 'traditional' | 'original' | 'progression';
  melody?: MelodyNote[];
  meta?: { timeSig: BuiltinTimeSig; bpm: number; strumPatternId?: string };
}

export const builtinSongs: BuiltinSong[] = [
  {
    id: 'builtin-arirang',
    title: '아리랑',
    artist: '전래 민요(본조 아리랑)',
    chordpro: arirangCho,
    license: 'public-domain',
    melody: parseMelody(ARIRANG_MELODY),
    meta: { timeSig: '3/4', bpm: 88 },
  },
  {
    id: 'builtin-twinkle',
    title: 'Twinkle, Twinkle, Little Star',
    artist: 'Jane Taylor / 프랑스 전래 선율',
    chordpro: twinkleCho,
    license: 'public-domain',
    melody: parseMelody(TWINKLE_MELODY),
    meta: { timeSig: '4/4', bpm: 92 },
  },
  {
    id: 'builtin-mary-lamb',
    title: 'Mary Had a Little Lamb',
    artist: 'Sarah Josepha Hale / 미국 전래 선율',
    chordpro: maryCho,
    license: 'public-domain',
    melody: parseMelody(MARY_MELODY),
    meta: { timeSig: '4/4', bpm: 100 },
  },
  {
    id: 'original-morning-walk',
    title: '아침 산책',
    artist: '우쿨렐레 연습 앱 창작곡',
    chordpro: morningWalkCho,
    license: 'original',
    melody: parseMelody(MORNING_WALK_MELODY),
    meta: { timeSig: '4/4', bpm: 80 },
  },
  {
    id: 'original-evening-beach',
    title: '저녁 바닷가',
    artist: '우쿨렐레 연습 앱 창작곡',
    chordpro: eveningBeachCho,
    license: 'original',
    melody: parseMelody(EVENING_BEACH_MELODY),
    meta: { timeSig: '3/4', bpm: 96 },
  },
];
