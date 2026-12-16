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
    artist: 'Wassup Ukulele 창작곡',
    chordpro: morningWalkCho,
    license: 'original',
    melody: parseMelody(MORNING_WALK_MELODY),
    meta: { timeSig: '4/4', bpm: 80 },
  },
  {
    id: 'original-evening-beach',
    title: '저녁 바닷가',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: eveningBeachCho,
    license: 'original',
    melody: parseMelody(EVENING_BEACH_MELODY),
    meta: { timeSig: '3/4', bpm: 96 },
  },
];

// ════════ 5차 콘텐츠팀 A(2026. 12. 8.): 창작곡 17 + 코드 진행 연습곡 10 ════════
// 기존 builtinSongs 항목은 건드리지 않고 이 블록에서 끝에 덧붙인다(콘텐츠팀 B도 같은 방식으로 이어 붙임).
// category: BuiltinSong.category(개발팀 K, 6eafdf0) 값 — 이 블록은 'original'·'progression'만 쓰고 필수로 채운다.
// 코드 진행 연습곡은 가사·멜로디 없음(melody 생략). meta.strumPatternId는 권장 스트로크(src/accomp/patterns.ts id).
import umbrellaThreeCho from './songs/umbrella-three.cho?raw';
import catNapCho from './songs/cat-nap.cho?raw';
import helloUkuleleCho from './songs/hello-ukulele.cho?raw';
import swingRideCho from './songs/swing-ride.cho?raw';
import springPicnicCho from './songs/spring-picnic.cho?raw';
import summerWatermelonCho from './songs/summer-watermelon.cho?raw';
import autumnLetterCho from './songs/autumn-letter.cho?raw';
import snowmanFriendCho from './songs/snowman-friend.cho?raw';
import gardenGrandmaCho from './songs/garden-grandma.cho?raw';
import paperBoatCho from './songs/paper-boat.cho?raw';
import trainTripCho from './songs/train-trip.cho?raw';
import cheerUpCho from './songs/cheer-up.cho?raw';
import moonLullabyCho from './songs/moon-lullaby.cho?raw';
import busHomeCho from './songs/bus-home.cho?raw';
import sleepyTownCho from './songs/sleepy-town.cho?raw';
import seasideVacationCho from './songs/seaside-vacation.cho?raw';
import neighborhoodDogCho from './songs/neighborhood-dog.cho?raw';
import progFourChordPopCho from './songs/prog-four-chord-pop.cho?raw';
import progFiftiesCho from './songs/prog-fifties.cho?raw';
import progTwelveBarBluesCho from './songs/prog-twelve-bar-blues.cho?raw';
import progWaltzCho from './songs/prog-waltz.cho?raw';
import progMinorCho from './songs/prog-minor.cho?raw';
import progReggaeCho from './songs/prog-reggae.cho?raw';
import progTwoFiveOneCho from './songs/prog-two-five-one.cho?raw';
import progCanonCho from './songs/prog-canon.cho?raw';
import progArpeggio68Cho from './songs/prog-arpeggio-68.cho?raw';
import progBarreBbCho from './songs/prog-barre-bb.cho?raw';
import {
  UMBRELLA_MELODY,
  CAT_NAP_MELODY,
  HELLO_UKULELE_MELODY,
  SWING_RIDE_MELODY,
  SPRING_PICNIC_MELODY,
  WATERMELON_MELODY,
  AUTUMN_LETTER_MELODY,
  SNOWMAN_MELODY,
  GRANDMA_GARDEN_MELODY,
  PAPER_BOAT_MELODY,
  TRAIN_TRIP_MELODY,
  CHEER_UP_MELODY,
  MOON_LULLABY_MELODY,
  BUS_HOME_MELODY,
  SLEEPY_TOWN_MELODY,
  SEASIDE_VACATION_MELODY,
  NEIGHBOR_DOG_MELODY,
  parseMelody as parseMelodyA,
} from './melody';

type ContentACategory = 'original' | 'progression';
const CONTENT_A_SONGS: (BuiltinSong & { category: ContentACategory })[] = [
  {
    id: 'original-umbrella-three',
    title: '우산 셋',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: umbrellaThreeCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(UMBRELLA_MELODY),
    meta: { timeSig: '4/4', bpm: 84, strumPatternId: 'basic44' },
  },
  {
    id: 'original-cat-nap',
    title: '고양이 낮잠',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: catNapCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(CAT_NAP_MELODY),
    meta: { timeSig: '3/4', bpm: 100, strumPatternId: 'waltz34' },
  },
  {
    id: 'original-hello-ukulele',
    title: 'Hello, Ukulele',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: helloUkuleleCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(HELLO_UKULELE_MELODY),
    meta: { timeSig: '4/4', bpm: 90, strumPatternId: 'basic44' },
  },
  {
    id: 'original-swing-ride',
    title: '그네 타기',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: swingRideCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(SWING_RIDE_MELODY),
    meta: { timeSig: '6/8', bpm: 120, strumPatternId: 'six8' },
  },
  {
    id: 'original-spring-picnic',
    title: '봄 소풍',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: springPicnicCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(SPRING_PICNIC_MELODY),
    meta: { timeSig: '4/4', bpm: 96, strumPatternId: 'basic44' },
  },
  {
    id: 'original-summer-watermelon',
    title: '여름 수박',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: summerWatermelonCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(WATERMELON_MELODY),
    meta: { timeSig: '4/4', bpm: 104, strumPatternId: 'basic44' },
  },
  {
    id: 'original-autumn-letter',
    title: '가을 편지',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: autumnLetterCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(AUTUMN_LETTER_MELODY),
    meta: { timeSig: '3/4', bpm: 90, strumPatternId: 'waltz34' },
  },
  {
    id: 'original-snowman-friend',
    title: '눈사람 친구',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: snowmanFriendCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(SNOWMAN_MELODY),
    meta: { timeSig: '4/4', bpm: 92, strumPatternId: 'basic44' },
  },
  {
    id: 'original-garden-grandma',
    title: '할머니 텃밭',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: gardenGrandmaCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(GRANDMA_GARDEN_MELODY),
    meta: { timeSig: '3/4', bpm: 104, strumPatternId: 'waltz34' },
  },
  {
    id: 'original-paper-boat',
    title: 'Little Paper Boat',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: paperBoatCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(PAPER_BOAT_MELODY),
    meta: { timeSig: '6/8', bpm: 126, strumPatternId: 'six8' },
  },
  {
    id: 'original-train-trip',
    title: '기차 여행',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: trainTripCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(TRAIN_TRIP_MELODY),
    meta: { timeSig: '4/4', bpm: 112, strumPatternId: 'du44' },
  },
  {
    id: 'original-cheer-up',
    title: '힘내요 오늘도',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: cheerUpCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(CHEER_UP_MELODY),
    meta: { timeSig: '4/4', bpm: 120, strumPatternId: 'basic44' },
  },
  {
    id: 'original-moon-lullaby',
    title: '자장자장 달님',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: moonLullabyCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(MOON_LULLABY_MELODY),
    meta: { timeSig: '6/8', bpm: 96, strumPatternId: 'six8' },
  },
  {
    id: 'original-bus-home',
    title: '퇴근길 버스',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: busHomeCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(BUS_HOME_MELODY),
    meta: { timeSig: '4/4', bpm: 88, strumPatternId: 'basic44' },
  },
  {
    id: 'original-sleepy-town',
    title: 'Wake Up, Sleepy Town',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: sleepyTownCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(SLEEPY_TOWN_MELODY),
    meta: { timeSig: '3/4', bpm: 108, strumPatternId: 'waltz34' },
  },
  {
    id: 'original-seaside-vacation',
    title: '바닷마을 여름방학',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: seasideVacationCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(SEASIDE_VACATION_MELODY),
    meta: { timeSig: '4/4', bpm: 100, strumPatternId: 'basic44' },
  },
  {
    id: 'original-neighborhood-dog',
    title: '우리 동네 강아지',
    artist: 'Wassup Ukulele 창작곡',
    chordpro: neighborhoodDogCho,
    license: 'original',
    category: 'original',
    melody: parseMelodyA(NEIGHBOR_DOG_MELODY),
    meta: { timeSig: '4/4', bpm: 116, strumPatternId: 'basic44' },
  },
  {
    id: 'progression-four-chord-pop',
    title: '코드 진행 1: 4코드 팝 (I–V–vi–IV)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progFourChordPopCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 100, strumPatternId: 'basic44' },
  },
  {
    id: 'progression-fifties',
    title: '코드 진행 2: 50년대 진행 (I–vi–IV–V)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progFiftiesCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 88, strumPatternId: 'basic44' },
  },
  {
    id: 'progression-twelve-bar-blues',
    title: '코드 진행 3: 12마디 블루스 (A7)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progTwelveBarBluesCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 96, strumPatternId: 'du44' },
  },
  {
    id: 'progression-waltz',
    title: '코드 진행 4: 왈츠 3/4 (C–F–G7)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progWaltzCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '3/4', bpm: 120, strumPatternId: 'waltz34' },
  },
  {
    id: 'progression-minor',
    title: '코드 진행 5: 단조 진행 (i–iv–V7)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progMinorCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 84, strumPatternId: 'basic44' },
  },
  {
    id: 'progression-reggae',
    title: '코드 진행 6: 레게 업스트럼 (C–F–G7)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progReggaeCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 80, strumPatternId: 'du44' },
  },
  {
    id: 'progression-two-five-one',
    title: '코드 진행 7: 재즈 입문 ii–V–I (G조)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progTwoFiveOneCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 92, strumPatternId: 'basic44' },
  },
  {
    id: 'progression-canon',
    title: '코드 진행 8: 캐논 진행 (C–G–Am–Em–F–C–F–G)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progCanonCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 76, strumPatternId: 'basic44' },
  },
  {
    id: 'progression-arpeggio-68',
    title: '코드 진행 9: 6/8 아르페지오풍',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progArpeggio68Cho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '6/8', bpm: 120, strumPatternId: 'six8' },
  },
  {
    id: 'progression-barre-bb',
    title: '코드 진행 10: 바레 연습 (Bb)',
    artist: 'Wassup Ukulele 코드 진행 연습곡',
    chordpro: progBarreBbCho,
    license: 'original',
    category: 'progression',
    meta: { timeSig: '4/4', bpm: 72, strumPatternId: 'down44' },
  },
];
builtinSongs.push(...CONTENT_A_SONGS);

// ════════════════════════════════════════════════════════════════════
// 5차 콘텐츠팀 B: 저작권 만료·전래곡(외국 민요·옛 노래 원어 가사) 편곡·채보. 근거: LICENSES.md 5장
// ════════════════════════════════════════════════════════════════════
import ohSusannaCho from './songs/oh-susanna.cho?raw';
import amazingGraceCho from './songs/amazing-grace.cho?raw';
import homeOnTheRangeCho from './songs/home-on-the-range.cho?raw';
import dannyBoyCho from './songs/danny-boy.cho?raw';
import auldLangSyneCho from './songs/auld-lang-syne.cho?raw';
import rowRowRowCho from './songs/row-row-row.cho?raw';
import greensleevesCho from './songs/greensleeves.cho?raw';
import alohaOeCho from './songs/aloha-oe.cho?raw';
import stilleNachtCho from './songs/stille-nacht.cho?raw';
import frereJacquesCho from './songs/frere-jacques.cho?raw';
import {
  OH_SUSANNA_MELODY,
  AMAZING_GRACE_MELODY,
  HOME_ON_THE_RANGE_MELODY,
  DANNY_BOY_MELODY,
  AULD_LANG_SYNE_MELODY,
  ROW_YOUR_BOAT_MELODY,
  GREENSLEEVES_MELODY,
  ALOHA_OE_MELODY,
  STILLE_NACHT_MELODY,
  FRERE_JACQUES_MELODY,
  parseMelody as parseMelodyB,
} from './melody';

const CONTENT_B_SONGS: (BuiltinSong & { category: 'traditional' })[] = [
  {
    id: 'pd-frere-jacques',
    title: 'Frère Jacques',
    artist: '프랑스 전래 돌림노래',
    chordpro: frereJacquesCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(FRERE_JACQUES_MELODY),
    meta: { timeSig: '4/4', bpm: 100, strumPatternId: 'down44' },
  },
  {
    id: 'pd-row-row-row',
    title: 'Row, Row, Row Your Boat',
    artist: '미국 전래 동요',
    chordpro: rowRowRowCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(ROW_YOUR_BOAT_MELODY),
    meta: { timeSig: '6/8', bpm: 150, strumPatternId: 'six8' },
  },
  {
    id: 'pd-oh-susanna',
    title: 'Oh! Susanna',
    artist: 'Stephen Foster',
    chordpro: ohSusannaCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(OH_SUSANNA_MELODY),
    meta: { timeSig: '4/4', bpm: 120, strumPatternId: 'basic44' },
  },
  {
    id: 'pd-auld-lang-syne',
    title: 'Auld Lang Syne',
    artist: 'Robert Burns / 스코틀랜드 전래 선율',
    chordpro: auldLangSyneCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(AULD_LANG_SYNE_MELODY),
    meta: { timeSig: '4/4', bpm: 84, strumPatternId: 'down44' },
  },
  {
    id: 'pd-stille-nacht',
    title: 'Stille Nacht',
    artist: 'Joseph Mohr / Franz Xaver Gruber',
    chordpro: stilleNachtCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(STILLE_NACHT_MELODY),
    meta: { timeSig: '6/8', bpm: 132, strumPatternId: 'six8' },
  },
  {
    id: 'pd-amazing-grace',
    title: 'Amazing Grace',
    artist: 'John Newton / 미국 찬송 선율 NEW BRITAIN',
    chordpro: amazingGraceCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(AMAZING_GRACE_MELODY),
    meta: { timeSig: '3/4', bpm: 80, strumPatternId: 'waltz34' },
  },
  {
    id: 'pd-home-on-the-range',
    title: 'Home on the Range',
    artist: 'Brewster M. Higley / Daniel E. Kelley',
    chordpro: homeOnTheRangeCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(HOME_ON_THE_RANGE_MELODY),
    meta: { timeSig: '3/4', bpm: 92, strumPatternId: 'waltz34' },
  },
  {
    id: 'pd-aloha-oe',
    title: 'Aloha ʻOe',
    artist: 'Liliʻuokalani',
    chordpro: alohaOeCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(ALOHA_OE_MELODY),
    meta: { timeSig: '4/4', bpm: 76, strumPatternId: 'basic44' },
  },
  {
    id: 'pd-greensleeves',
    title: 'Greensleeves',
    artist: '16세기 영국 전래',
    chordpro: greensleevesCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(GREENSLEEVES_MELODY),
    meta: { timeSig: '6/8', bpm: 144, strumPatternId: 'six8' },
  },
  {
    id: 'pd-danny-boy',
    title: 'Danny Boy',
    artist: 'Frederic Weatherly / 아일랜드 전래 선율',
    chordpro: dannyBoyCho,
    license: 'public-domain',
    category: 'traditional',
    melody: parseMelodyB(DANNY_BOY_MELODY),
    meta: { timeSig: '4/4', bpm: 66, strumPatternId: 'down44' },
  },
];
builtinSongs.push(...CONTENT_B_SONGS);
