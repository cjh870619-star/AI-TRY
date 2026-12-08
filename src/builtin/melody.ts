/**
 * 기본곡 멜로디(단음) 표기와 변환.
 *
 * 표기: 공백으로 구분한 `음이름옥타브:박` 토큰. `|`는 마디 구분(읽기용, 변환 시 무시).
 *   예) `G4:1.5 A4:0.5 | C5:3`   쉼표는 `r:1`.
 * 변환 결과: Song.melody 형식 { beat, midi, dur }[]
 *   - beat: 곡 시작(첫 마디 첫 박)부터 센 박 위치, 0부터. 박 단위는 박자표 분모(4/4·3/4 → 4분음표)
 *   - midi: MIDI 번호(C4 = 60)
 *   - dur: 길이(박)
 *
 * 모든 선율은 콘텐츠팀이 직접 채보·작곡했다(출판 악보 복사 아님). 근거는 LICENSES.md.
 */

export interface MelodyNote {
  beat: number;
  midi: number;
  dur: number;
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`멜로디 음이름 오류: ${name}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + PC[m[1]!]! + acc;
}

/** 표기 문자열 → 멜로디 배열(쉼표는 빠지고 박 위치만 진행) */
export function parseMelody(spec: string): MelodyNote[] {
  const out: MelodyNote[] = [];
  let beat = 0;
  for (const tok of spec.split(/\s+/)) {
    if (tok === '' || tok === '|') continue;
    const i = tok.lastIndexOf(':');
    if (i <= 0) throw new Error(`멜로디 토큰 오류: ${tok}`);
    const dur = Number(tok.slice(i + 1));
    if (!(dur > 0)) throw new Error(`멜로디 길이 오류: ${tok}`);
    const name = tok.slice(0, i);
    if (name !== 'r') out.push({ beat, midi: noteToMidi(name), dur });
    beat += dur;
  }
  return out;
}

// ── 아리랑(본조) C조 3/4, 16마디. 3·11마디 셋잇단 꾸밈은 초보용으로 4분음표로 줄임 ──
const ARIRANG_A = 'G4:1.5 A4:0.5 G4:0.5 A4:0.5 | C5:1.5 D5:0.5 C5:0.5 D5:0.5 | E5:1 D5:1 C5:0.5 A4:0.5 |';
const ARIRANG_B = 'G4:1.5 A4:0.5 G4:0.5 A4:0.5 | C5:1.5 D5:0.5 C5:0.5 D5:0.5 | E5:0.5 D5:0.5 C5:0.5 A4:0.5 G4:0.5 A4:0.5 | C5:1.5 D5:0.5 C5:1 | C5:3 |';
const ARIRANG_C = 'G5:2 G5:1 | G5:1 E5:1 D5:1 | E5:1 D5:1 C5:0.5 A4:0.5 |';
// 1~3마디(A) · 4~8마디(B) · 9~11마디(C) · 12~16마디(B 반복)
export const ARIRANG_MELODY = [ARIRANG_A, ARIRANG_B, ARIRANG_C, ARIRANG_B].join(' ');

// ── Twinkle, Twinkle, Little Star C조 4/4, 12마디 × 2절 ──
const TW_A = 'C4:1 C4:1 G4:1 G4:1 | A4:1 A4:1 G4:2 | F4:1 F4:1 E4:1 E4:1 | D4:1 D4:1 C4:2 |';
const TW_B = 'G4:1 G4:1 F4:1 F4:1 | E4:1 E4:1 D4:2 |';
const TWINKLE_VERSE = [TW_A, TW_B, TW_B, TW_A].join(' ');
export const TWINKLE_MELODY = [TWINKLE_VERSE, TWINKLE_VERSE].join(' ');

// ── Mary Had a Little Lamb C조 4/4, 8마디 × 3절 ──
const MARY_VERSE =
  'E4:1 D4:1 C4:1 D4:1 | E4:1 E4:1 E4:2 | D4:1 D4:1 D4:2 | E4:1 G4:1 G4:2 | ' +
  'E4:1 D4:1 C4:1 D4:1 | E4:1 E4:1 E4:1 E4:1 | D4:1 D4:1 E4:1 D4:1 | C4:4 |';
export const MARY_MELODY = [MARY_VERSE, MARY_VERSE, MARY_VERSE].join(' ');

// ── 창작1 아침 산책 C조 4/4, 절 8마디 + 후렴 8마디 ──
const MW_VERSE =
  'E4:1 E4:0.5 G4:0.5 G4:1 E4:1 | A4:1 C5:0.5 B4:0.5 A4:1 G4:0.5 E4:0.5 | ' +
  'F4:1 F4:0.5 A4:0.5 C5:1 A4:1 | B4:0.5 B4:0.5 D5:1 B4:0.5 A4:0.5 G4:1 | ' +
  'G4:0.5 G4:0.5 E4:1 G4:0.5 G4:0.5 C5:1 | E5:0.5 D5:0.5 C5:1 A4:1 A4:1 | ' +
  'A4:0.5 A4:0.5 A4:1 C5:0.5 A4:0.5 F4:1 | G4:0.5 A4:0.5 B4:1 D5:1 B4:1 |';
const MW_CHORUS =
  'C5:1 A4:1 F4:1 A4:0.5 C5:0.5 | D5:1 B4:0.5 A4:0.5 G4:1 G4:1 | ' +
  'E5:0.5 E5:0.5 E5:1 C5:0.5 D5:0.5 E5:1 | C5:1 B4:0.5 A4:0.5 E5:1 C5:1 | ' +
  'A4:1 A4:1 C5:1 A4:1 | B4:1 D5:1 D5:1 B4:1 | ' +
  'G4:0.5 A4:0.5 G4:1 E5:1 D5:0.5 D5:0.5 | E5:0.5 D5:0.5 C5:1 C5:2 |';
export const MORNING_WALK_MELODY = [MW_VERSE, MW_CHORUS, MW_VERSE, MW_CHORUS].join(' ');

// ── 창작2 저녁 바닷가 G조 3/4 왈츠, 절 8 + 후렴 8 + 절 8 + 후렴 8 + 브리지 8 + 후렴 8 ──
const EB_VERSE =
  'D5:1 B4:1 G4:1 | E5:1 D5:1 B4:1 | C5:1 E5:1 D5:1 | A4:3 | ' +
  'B4:1 B4:1 D5:1 | E5:1 D5:1 B4:1 | G4:2 A4:1 | F#4:2 A4:1 |';
const EB_CHORUS =
  'G4:1 A4:1 B4:1 | C5:1 E5:1 D5:1 | D5:1 C5:1 A4:1 | B4:2 G4:1 | ' +
  'G4:1 B4:1 E5:1 | E5:1 D5:1 C5:1 | A4:2 C5:1 | B4:2 G4:1 |';
const EB_BRIDGE =
  'B4:1 B4:1 E5:1 | D5:1 B4:1 A4:1 | G4:2 A4:1 | B4:3 | ' +
  'E5:1 E5:1 D5:1 | D5:1 B4:1 D5:1 | C#5:2 E5:1 | D5:3 |';
export const EVENING_BEACH_MELODY = [EB_VERSE, EB_CHORUS, EB_VERSE, EB_CHORUS, EB_BRIDGE, EB_CHORUS].join(' ');

// ════════ 5차 콘텐츠팀 A 창작곡 멜로디(2026. 12. 8.) ════════

// ── 창작 우산 셋 C조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const UMBRELLA_A =
  'E4:1 E4:0.5 G4:0.5 C5:1 G4:1 | E5:0.5 E5:0.5 D5:0.5 C5:0.5 G4:2 | ' +
  'D5:1 B4:0.5 B4:0.5 G4:0.5 A4:0.5 B4:1 | C5:0.5 C5:0.5 E4:0.5 G4:0.5 C5:2 | ' +
  'G4:1 G4:0.5 E4:0.5 G4:1 C5:1 | E5:1 D5:1 C5:1 G4:1 | ' +
  'F4:1 F4:0.5 G4:0.5 B4:1 D5:1 | E4:0.5 E4:0.5 G4:0.5 E4:0.5 C4:2 |';
const UMBRELLA_B =
  'C5:1 C5:1 G4:1 E4:1 | D5:1 D5:1 B4:1 G4:1 | ' +
  'E4:0.5 G4:0.5 C5:0.5 C5:0.5 E5:1 D5:1 | C5:1 G4:0.5 A4:0.5 G4:1 E4:1 | ' +
  'F4:0.5 F4:0.5 G4:0.5 G4:0.5 B4:0.5 B4:0.5 D5:1 | C5:2 G4:1 E4:1 | ' +
  'D5:1 B4:0.5 A4:0.5 G4:1 F4:1 | E4:1 G4:0.5 D4:0.5 C4:2 |';
export const UMBRELLA_MELODY = [UMBRELLA_A, UMBRELLA_B].join(' ');

// ── 창작 고양이 낮잠 C조 3/4, 16마디 (5차 콘텐츠팀 A) ──
const CAT_NAP_A =
  'E5:1 C5:0.5 G4:0.5 C5:1 | E5:1 D5:1 C5:1 | ' +
  'B4:1 D5:0.5 B4:0.5 G4:1 | F4:1 G4:0.5 A4:0.5 B4:1 | ' +
  'D5:1 D5:0.5 B4:0.5 G4:1 | F4:1 A4:0.5 G4:0.5 B4:1 | ' +
  'C5:1 E5:0.5 D5:0.5 C5:1 | G4:1 E4:0.5 D4:0.5 C4:1 |';
export const CAT_NAP_MELODY = [CAT_NAP_A, CAT_NAP_A].join(' ');

// ── 창작 Hello, Ukulele C조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const HELLO_UKULELE_A =
  'E4:1 G4:0.5 C5:0.5 E5:2 | E5:1 D5:0.5 C5:0.5 G4:2 | ' +
  'F4:1 G4:0.5 B4:0.5 D5:2 | C5:1 G4:1 C5:2 | ' +
  'E4:1 G4:0.5 C5:0.5 E5:2 | E5:1 E5:0.5 D5:0.5 C5:1 G4:1 | ' +
  'D5:1 B4:0.5 G4:0.5 F4:1 G4:1 | E4:2 C4:2 |';
const HELLO_UKULELE_B =
  'G4:0.5 G4:0.5 B4:0.5 B4:0.5 D5:1 B4:1 | C5:2 E5:2 | ' +
  'F4:1 F4:0.5 A4:0.5 B4:1 G4:1 | G4:2 E4:2 | ' +
  'G4:0.5 G4:0.5 B4:0.5 B4:0.5 D5:1 B4:1 | E5:2 C5:2 | ' +
  'D5:1 B4:1 G4:1 B4:1 | C5:4 |';
export const HELLO_UKULELE_MELODY = [HELLO_UKULELE_A, HELLO_UKULELE_B].join(' ');

// ── 창작 그네 타기 F조 6/8, 16마디 (5차 콘텐츠팀 A) ──
const SWING_RIDE_A =
  'C5:2 A4:1 F4:2 A4:1 | A4:2 Bb4:1 C5:2 F4:1 | ' +
  'G4:2 Bb4:1 C5:1 Bb4:1 G4:1 | A4:2 G4:1 F4:3 | ' +
  'A4:2 C5:1 A4:2 F4:1 | F4:2 A4:1 C5:2 A4:1 | ' +
  'E4:2 G4:1 Bb4:1 A4:1 G4:1 | F4:2 G4:1 F4:3 |';
const SWING_RIDE_B =
  'C5:2 A4:1 F4:3 | Bb4:2 G4:1 E4:3 | ' +
  'A4:2 G4:1 A4:3 | G4:2 Bb4:1 C5:2 Bb4:1 | ' +
  'C5:2 D5:1 C5:3 | Bb4:2 A4:1 G4:1 A4:1 Bb4:1 | ' +
  'A4:2 G4:1 A4:2 C5:1 | A4:2 G4:1 F4:3 |';
export const SWING_RIDE_MELODY = [SWING_RIDE_A, SWING_RIDE_B].join(' ');

// ── 창작 봄 소풍 C조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const SPRING_PICNIC_A =
  'G4:1 C5:0.5 B4:0.5 C5:1 G4:1 | A4:1 F4:1 A4:1 C5:1 | ' +
  'E4:1 G4:1 C4:1 E4:1 | D4:1 F4:1 G4:1 B4:1 | ' +
  'C5:1 B4:0.5 C5:0.5 E5:1 C5:1 | A4:1 C5:1 F4:2 | ' +
  'B4:1 A4:0.5 G4:0.5 F4:1 D4:1 | E4:2 C4:2 |';
const SPRING_PICNIC_B =
  'A4:1 A4:0.5 A4:0.5 C5:1 F4:1 | G4:1 E4:1 C4:2 | ' +
  'C5:1 C5:0.5 D5:0.5 C5:1 A4:1 | B4:0.5 B4:0.5 D5:0.5 B4:0.5 G4:1 G4:1 | ' +
  'A4:1 G4:0.5 F4:0.5 A4:1 C5:1 | E5:1 D5:0.5 C5:0.5 G4:1 E4:1 | ' +
  'D5:0.5 D5:0.5 B4:0.5 G4:0.5 F4:1 G4:1 | E4:1 C4:3 |';
export const SPRING_PICNIC_MELODY = [SPRING_PICNIC_A, SPRING_PICNIC_B].join(' ');

// ── 창작 여름 수박 C조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const WATERMELON_A =
  'C5:1 C5:0.5 G4:0.5 E4:1 G4:1 | A4:1 C5:1 E5:1 C5:1 | ' +
  'F4:0.5 F4:0.5 A4:0.5 A4:0.5 C5:1 A4:1 | B4:1 D5:1 B4:1 G4:1 | ' +
  'E5:1 D5:0.5 C5:0.5 G4:1 E4:1 | A4:1 B4:1 C5:1 A4:1 | ' +
  'C5:1 A4:0.5 G4:0.5 F4:1 A4:1 | G4:1 B4:0.5 A4:0.5 G4:1 F4:1 |';
const WATERMELON_B =
  'A4:1 A4:1 C5:1 C5:1 | D5:1 B4:1 G4:1 B4:1 | ' +
  'E5:1 C5:0.5 C5:0.5 G4:1 G4:1 | A4:1 C5:1 E5:1 A4:1 | ' +
  'F4:0.5 A4:0.5 C5:0.5 A4:0.5 F4:0.5 A4:0.5 C5:1 | B4:1 D5:1 G4:2 | ' +
  'G4:1 E4:0.5 G4:0.5 C5:1 E5:1 | E5:2 C5:2 |';
export const WATERMELON_MELODY = [WATERMELON_A, WATERMELON_B].join(' ');

// ── 창작 가을 편지 Am조 3/4, 16마디 (5차 콘텐츠팀 A) ──
const AUTUMN_LETTER_A =
  'E4:1 A4:1 C5:1 | C5:1 B4:1 A4:1 | ' +
  'D4:1 F4:0.5 A4:0.5 A4:1 | F4:1 E4:0.5 D4:0.5 F4:1 | ' +
  'G4:1 B4:0.5 D5:0.5 D5:1 | F4:1 G4:0.5 A4:0.5 B4:1 | ' +
  'C5:1 B4:1 G4:1 | E4:1 C4:2 |';
const AUTUMN_LETTER_B =
  'D5:1 C5:1 A4:1 | B4:1 A4:1 G4:1 | ' +
  'G4:1 E4:0.5 G4:0.5 C5:1 | A4:2 E4:1 | ' +
  'F4:1 A4:0.5 D5:0.5 D5:1 | B4:1 A4:0.5 G4:0.5 F4:1 | ' +
  'E4:1 A4:1 B4:1 | C5:1 B4:0.5 A4:1.5 |';
export const AUTUMN_LETTER_MELODY = [AUTUMN_LETTER_A, AUTUMN_LETTER_B].join(' ');

// ── 창작 눈사람 친구 G조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const SNOWMAN_A =
  'G4:1 D5:1 B4:0.5 C5:0.5 D5:1 | B4:1 D5:1 B4:1 G4:1 | ' +
  'C5:1 E5:1 C5:1 G4:1 | B4:1 A4:0.5 G4:0.5 D4:2 | ' +
  'G4:1 B4:1 D5:1 B4:1 | C5:1 C5:0.5 E5:0.5 E5:1 C5:1 | ' +
  'A4:1 F#4:0.5 A4:0.5 C5:1 A4:1 | G4:4 |';
const SNOWMAN_B =
  'E5:1 C5:1 E5:1 C5:1 | D5:1 B4:0.5 G4:0.5 B4:1 D5:1 | ' +
  'C5:1 A4:1 F#4:1 D4:1 | G4:1 B4:1 G4:2 | ' +
  'E4:1 G4:0.5 G4:0.5 C5:1 E5:1 | D5:1 B4:1 G4:1 B4:1 | ' +
  'A4:1 C#5:1 A4:1 F#4:1 | G4:1 D4:1 G4:2 |';
export const SNOWMAN_MELODY = [SNOWMAN_A, SNOWMAN_B].join(' ');

// ── 창작 할머니 텃밭 C조 3/4, 16마디 (5차 콘텐츠팀 A) ──
const GRANDMA_GARDEN_A =
  'C5:1 E5:1 D5:1 | C5:1 G4:1 E4:1 | ' +
  'C5:1 A4:1 F4:1 | E4:1 G4:1 C5:1 | ' +
  'E5:1 C5:1 A4:1 | F4:1 A4:1 C5:1 | ' +
  'B4:1 D5:1 B4:1 | C5:3 |';
const GRANDMA_GARDEN_B =
  'A4:1 A4:0.5 G4:0.5 F4:1 | E4:1 G4:1 C5:1 | ' +
  'D5:1 B4:1 G4:1 | E5:1 D5:1 C5:1 | ' +
  'C5:1 C5:0.5 A4:0.5 F4:1 | G4:1 E4:0.5 G4:0.5 C5:1 | ' +
  'B4:1 A4:0.5 G4:0.5 D4:1 | E4:1 D4:1 C4:1 |';
export const GRANDMA_GARDEN_MELODY = [GRANDMA_GARDEN_A, GRANDMA_GARDEN_B].join(' ');

// ── 창작 Little Paper Boat C조 6/8, 16마디 (5차 콘텐츠팀 A) ──
const PAPER_BOAT_A =
  'G4:2 E4:1 G4:2 C5:1 | C5:2 E5:1 G4:3 | ' +
  'A4:2 A4:1 C5:2 A4:1 | G4:6 | ' +
  'A4:2 C5:1 E5:2 C5:1 | A4:6 | ' +
  'G4:2 B4:1 D5:2 B4:1 | C5:6 |';
const PAPER_BOAT_B =
  'C5:3 A4:1 C5:1 F4:1 | E5:2 D5:1 C5:2 G4:1 | ' +
  'D5:2 B4:1 G4:1 A4:1 B4:1 | C5:2 E4:1 G4:3 | ' +
  'C5:3 A4:1 C5:1 F4:1 | E5:2 D5:1 C5:2 G4:1 | ' +
  'D5:1 D5:1 B4:1 G4:1 F4:1 G4:1 | E4:2 D4:1 C4:3 |';
export const PAPER_BOAT_MELODY = [PAPER_BOAT_A, PAPER_BOAT_B].join(' ');

// ── 창작 기차 여행 G조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const TRAIN_TRIP_A =
  'D5:0.5 D5:0.5 B4:1 G4:0.5 G4:0.5 B4:1 | E5:1 D5:0.5 B4:0.5 G4:1 E4:1 | ' +
  'E5:1 C#5:1 A4:1 G4:1 | D5:1 C5:1 A4:1 F#4:1 | ' +
  'B4:1 G4:1 D5:1 B4:1 | G4:1 E4:1 B4:1 G4:1 | ' +
  'E4:1 G4:1 C5:1 E5:1 | D5:1 A4:1 F#4:1 A4:1 |';
const TRAIN_TRIP_B =
  'E5:0.5 E5:0.5 E5:0.5 D5:0.5 C5:1 G4:1 | A4:1 A4:0.5 C5:0.5 D5:1 A4:1 | ' +
  'B4:1 A4:1 G4:1 B4:1 | G4:1 F#4:0.5 E4:0.5 B4:2 | ' +
  'C5:1 C5:0.5 D5:0.5 E5:1 C5:1 | D5:1 C5:0.5 A4:0.5 F#4:1 A4:1 | ' +
  'B4:1 D5:1 B4:1 A4:1 | G4:1 B4:1 G4:2 |';
export const TRAIN_TRIP_MELODY = [TRAIN_TRIP_A, TRAIN_TRIP_B].join(' ');

// ── 창작 힘내요 오늘도 C조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const CHEER_UP_A =
  'E5:1 C5:0.5 C5:0.5 G4:1 E4:1 | D5:1 B4:1 G#4:2 | ' +
  'A4:1 C5:1 E5:1 C5:1 | E5:1 C#5:1 A4:2 | ' +
  'D5:1 A4:1 F4:1 A4:1 | G4:1 B4:0.5 D5:0.5 B4:1 G4:1 | ' +
  'C5:1 E5:0.5 D5:0.5 C5:1 G4:1 | C5:4 |';
const CHEER_UP_B =
  'F4:1 A4:1 C5:2 | D5:1 B4:1 G4:2 | ' +
  'E4:1 G#4:0.5 B4:0.5 D5:1 B4:1 | C5:2 A4:2 | ' +
  'F4:1 F4:0.5 A4:0.5 D5:1 A4:1 | B4:1 G4:1 F4:2 | ' +
  'E4:1 G4:0.5 C5:0.5 E5:1 D5:1 | C5:4 |';
export const CHEER_UP_MELODY = [CHEER_UP_A, CHEER_UP_B].join(' ');

// ── 창작 자장자장 달님 C조 6/8, 16마디 (5차 콘텐츠팀 A) ──
const MOON_LULLABY_A =
  'G4:2 E4:1 B4:2 A4:1 | G4:2 E4:1 C5:2 A4:1 | ' +
  'F4:2 A4:1 D5:3 | B4:2 A4:1 G4:1 F4:1 G4:1 | ' +
  'E4:2 G4:1 B4:2 G4:1 | A4:2 G4:1 E4:2 C4:1 | ' +
  'D4:2 F4:1 A4:2 F4:1 | G4:2 F4:1 E4:3 |';
export const MOON_LULLABY_MELODY = [MOON_LULLABY_A, MOON_LULLABY_A].join(' ');

// ── 창작 퇴근길 버스 G조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const BUS_HOME_A =
  'F#4:1 G4:1 B4:1 D5:1 | G4:1 B4:0.5 D5:0.5 E5:1 D5:1 | ' +
  'A4:1 C5:1 E5:1 C5:1 | D5:1 C5:1 A4:2 | ' +
  'B4:1 A4:1 G4:1 F#4:1 | G#4:1 B4:1 D5:2 | ' +
  'C5:1 B4:1 A4:1 G4:1 | F#4:1 A4:1 D5:1 C5:1 |';
const BUS_HOME_B =
  'D5:1 B4:1 D5:1 B4:1 | G4:1 G4:0.5 B4:0.5 E5:1 D5:1 | ' +
  'E5:1 C5:1 A4:1 G4:1 | F#4:1 A4:1 C5:1 A4:1 | ' +
  'C5:1 C5:0.5 B4:0.5 A4:1 E4:1 | D4:1 F#4:1 A4:2 | ' +
  'B4:1 A4:1 G4:1 B4:1 | B4:2 G4:2 |';
export const BUS_HOME_MELODY = [BUS_HOME_A, BUS_HOME_B].join(' ');

// ── 창작 Wake Up, Sleepy Town C조 3/4, 16마디 (5차 콘텐츠팀 A) ──
const SLEEPY_TOWN_A =
  'E4:1 G4:1 C5:1 | Bb4:1 G4:0.5 E4:0.5 G4:1 | ' +
  'A4:1 A4:0.5 C5:0.5 A4:1 | F4:3 | ' +
  'C#5:1 C#5:0.5 A4:0.5 G4:0.5 E4:0.5 | F4:3 | ' +
  'D5:1 B4:0.5 G4:0.5 F4:1 | E4:3 |';
const SLEEPY_TOWN_B =
  'G4:1 C5:0.5 C5:0.5 E5:0.5 D5:0.5 | Bb4:3 | ' +
  'A4:1 A4:0.5 G4:0.5 F4:0.5 A4:0.5 | C5:3 | ' +
  'D5:1 C5:0.5 A4:0.5 F4:0.5 A4:0.5 | B4:1 A4:1 G4:1 | ' +
  'E4:1 G4:2 | C5:3 |';
export const SLEEPY_TOWN_MELODY = [SLEEPY_TOWN_A, SLEEPY_TOWN_B].join(' ');

// ── 창작 바닷마을 여름방학 F조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const SEASIDE_VACATION_A =
  'C5:1.5 A4:0.5 F4:1 A4:1 | D5:1 D5:0.5 C5:0.5 A4:1 F4:1 | ' +
  'Bb4:1 D5:1 F4:1 Bb4:1 | C5:1 Bb4:1 G4:1 E4:1 | ' +
  'A4:1 C5:1 A4:1 F4:1 | F4:1 A4:1 D5:1 A4:1 | ' +
  'D5:1 Bb4:1 F4:1 Bb4:1 | G4:1 Bb4:1 C5:1 E4:1 |';
const SEASIDE_VACATION_B =
  'F4:1 Bb4:0.5 Bb4:0.5 D5:1 Bb4:1 | E5:1 C5:1 Bb4:1 G4:1 | ' +
  'A4:1 G4:1 F4:2 | D4:1 F4:1 A4:1 F4:1 | ' +
  'D5:1 C5:1 Bb4:1 F4:1 | G4:1 C5:1 E5:1 C5:1 | ' +
  'C5:1 A4:1 C5:2 | A4:2 F4:2 |';
export const SEASIDE_VACATION_MELODY = [SEASIDE_VACATION_A, SEASIDE_VACATION_B].join(' ');

// ── 창작 우리 동네 강아지 G조 4/4, 16마디 (5차 콘텐츠팀 A) ──
const NEIGHBOR_DOG_A =
  'B4:1 G4:1 D5:2 | D5:1 B4:1 F#4:1 B4:1 | ' +
  'C5:1 G4:1 E4:1 G4:1 | F#4:1 A4:1 D5:1 C5:1 | ' +
  'G4:1 B4:1 D5:1 B4:1 | B4:1 B4:0.5 A4:0.5 F#4:1 B4:1 | ' +
  'E5:1 C5:1 G4:1 C5:1 | D5:1 C5:1 A4:1 F#4:1 |';
const NEIGHBOR_DOG_B =
  'E5:2 C#5:2 | D5:2 A4:2 | ' +
  'B4:1 D5:1 B4:1 F#4:1 | G4:1 E4:1 B4:2 | ' +
  'G4:0.5 G4:0.5 C5:0.5 C5:0.5 E5:0.5 E5:0.5 D5:1 | C5:1 A4:0.5 A4:0.5 F#4:1 D4:1 | ' +
  'B4:1 B4:0.5 A4:0.5 G4:1 B4:1 | D5:2 G4:2 |';
export const NEIGHBOR_DOG_MELODY = [NEIGHBOR_DOG_A, NEIGHBOR_DOG_B].join(' ');

// ════════════════════════════════════════════════════════════════════
// 5차 콘텐츠팀 B: 저작권 만료·전래곡 편곡 채보(2026. 12. 8.)
// 모든 선율은 공개 저작물 선율을 콘텐츠팀 B가 우쿨렐레용 조로 옮겨 직접 다시 적었다(출판 편곡 악보 복사 아님).
// 못갖춘마디(여린내기)는 첫 마디를 쉼표로 채워 온마디로 만들었다. 대조 출처는 LICENSES.md 5장.
// ════════════════════════════════════════════════════════════════════

// ── Oh! Susanna C조 4/4(원곡 2/4의 8분음표를 4분음표로 늘려 적음), 여린내기 1 + 절 8마디 × 2 + 후렴 8마디 ──
// 대조: 1848 Foster 원곡 계열, Gumbo Chaff 『Complete Preceptor for the Banjo』(1851) 선율(D조 → C조)
const SUS_VERSE =
  'E4:1 G4:1 G4:1 A4:1 | G4:1 E4:1 C4:1.5 D4:0.5 | E4:1 E4:1 D4:1 C4:1 | D4:3 C4:0.5 D4:0.5 | ' +
  'E4:1 G4:1 G4:1 A4:1 | G4:1 E4:1 C4:1 D4:1 | E4:1 E4:1 D4:1 D4:1 |';
const SUS_CHORUS =
  'F4:2 F4:2 | A4:1 A4:2 A4:1 | G4:1 G4:1 E4:1 C4:1 | D4:3 C4:0.5 D4:0.5 | ' +
  'E4:1 G4:1 G4:1 A4:1 | G4:1 E4:1 C4:1 D4:1 | E4:1 E4:1 D4:1 D4:1 | C4:4 |';
export const OH_SUSANNA_MELODY = [
  'r:3 C4:0.5 D4:0.5 |',
  SUS_VERSE, 'C4:3 C4:0.5 D4:0.5 |',
  SUS_VERSE, 'C4:3 r:1 |',
  SUS_CHORUS,
].join(' ');

// ── Amazing Grace(NEW BRITAIN) C조 3/4, 여린내기 1 + 16마디 × 4연(마지막 연은 15마디에서 끝). 붙임줄로 이어지는 긴 음은 쉼표로 적음 ──
const AG_BODY =
  'C5:2 E5:0.5 C5:0.5 | E5:2 D5:1 | C5:2 A4:1 | G4:2 G4:1 | ' +
  'C5:2 E5:0.5 C5:0.5 | E5:2 D5:1 | G5:3 | r:2 E5:1 | ' +
  'G5:1.5 E5:0.5 G5:0.5 E5:0.5 | C5:2 G4:1 | A4:1.5 C5:0.5 C5:0.5 A4:0.5 | G4:2 G4:1 | ' +
  'C5:2 E5:0.5 C5:0.5 | E5:2 D5:1 | C5:3 |';
export const AMAZING_GRACE_MELODY = [
  'r:2 G4:1 |',
  AG_BODY, 'r:2 G4:1 |',
  AG_BODY, 'r:2 G4:1 |',
  AG_BODY, 'r:2 G4:1 |',
  AG_BODY,
].join(' ');

// ── Home on the Range C조 3/4. 대조: Lomax 『Cowboy Songs』(1910) 계열 선율, G조 → C조 ──
const HR_VERSE =
  'G4:1 C5:1 D5:1 | E5:2 C5:0.5 B4:0.5 | A4:1 F5:1 F5:1 | F5:2 E5:0.5 F5:0.5 | ' +
  'G5:1.5 C5:0.5 C5:1 | C5:1 B4:1 C5:1 | D5:3 | r:2 G4:0.5 G4:0.5 | ' +
  'G4:1 C5:1 D5:1 | E5:2 C5:0.5 B4:0.5 | A4:1 F5:1 F5:1 | F5:2 F5:0.5 F5:0.5 | ' +
  'E5:1.5 D5:0.5 C5:1 | B4:1 C5:1 D5:1 | C5:3 | r:3 |';
// 후렴 첫 음(G5 3박)은 Lomax 판 가사 'A home,'에 맞춰 1박 + 2박으로 나눔
const HR_CHORUS =
  'G5:1 G5:2 | F5:1 E5:1.5 D5:0.5 | E5:3 | r:2 G4:0.5 G4:0.5 | ' +
  'C5:1.5 C5:0.5 C5:1 | C5:1 B4:1 C5:1 | D5:3 | r:2 G4:0.5 G4:0.5 | ' +
  'G4:1 C5:1 D5:1 | E5:2 C5:0.5 B4:0.5 | A4:1 F5:1 F5:1 | F5:2 F5:0.5 F5:0.5 | ' +
  'E5:1.5 D5:0.5 C5:1 | B4:1 C5:1 D5:1 | C5:3 |';
export const HOME_ON_THE_RANGE_MELODY = [
  'r:2 G4:1 |', HR_VERSE, HR_CHORUS, 'r:2 G4:1 |', HR_VERSE, HR_CHORUS,
].join(' ');

// ── Danny Boy(Londonderry Air) C조 4/4, 여린내기 + 16마디 × 2연. 낮은 음역(A3~E5, 로우G 악기 기준) ──
const DB_BODY =
  'E4:1.5 D4:0.5 E4:0.5 A4:0.5 G4:0.5 E4:0.5 | D4:0.5 C4:0.5 A3:1 r:0.5 C4:0.5 E4:0.5 F4:0.5 | ' +
  'G4:1.5 A4:0.5 G4:0.5 E4:0.5 C4:0.5 E4:0.5 | D4:2 r:0.5 B3:0.5 C4:0.5 D4:0.5 | ' +
  'E4:1.5 D4:0.5 E4:0.5 A4:0.5 G4:0.5 E4:0.5 | D4:0.5 C4:0.5 A3:1 r:0.5 B3:0.5 C4:0.5 D4:0.5 | ' +
  'E4:1.5 F4:0.5 E4:0.5 D4:0.5 C4:0.5 D4:0.5 | C4:2 r:0.5 G4:0.5 A4:0.5 B4:0.5 | ' +
  'C5:1.5 B4:0.5 B4:0.5 A4:0.5 G4:0.5 A4:0.5 | G4:0.5 E4:0.5 C4:1 r:0.5 G4:0.5 A4:0.5 B4:0.5 | ' +
  'C5:1.5 B4:0.5 B4:0.5 A4:0.5 G4:0.5 E4:0.5 | D4:2 r:0.5 G4:0.5 G4:0.5 G4:0.5 | ' +
  'E5:1.5 D5:0.5 D5:0.5 C5:0.5 A4:0.5 C5:0.5 | G4:0.5 E4:0.5 C4:1 r:0.5 B3:0.5 C4:0.5 D4:0.5 | ' +
  'E4:0.5 A4:0.5 G4:0.5 E4:0.5 D4:0.5 C4:0.5 A3:0.5 B3:0.5 |';
export const DANNY_BOY_MELODY = [
  'r:2.5 B3:0.5 C4:0.5 D4:0.5 |',
  DB_BODY, 'C4:2 r:0.5 B3:0.5 C4:0.5 D4:0.5 |',
  DB_BODY, 'C4:4 |',
].join(' ');

// ── Auld Lang Syne C조 4/4, 여린내기 + 16마디(1연 8 + 후렴 8). 낮은 음역(G3~C5) ──
// 대조: Thomson(1799) 이후 표준 5음 선율(Paul Hardy's Session Tunebook ABC, D조 → C조)
export const AULD_LANG_SYNE_MELODY =
  'r:3 G3:1 | ' +
  'C4:1.5 C4:0.5 C4:1 E4:1 | D4:1.5 C4:0.5 D4:1 E4:1 | C4:1.5 C4:0.5 E4:1 G4:1 | A4:3 A4:1 | ' +
  'G4:1.5 E4:0.5 E4:1 C4:1 | D4:1.5 C4:0.5 D4:1 E4:1 | C4:1.5 A3:0.5 A3:1 G3:1 | C4:3 A4:1 | ' +
  'G4:1.5 E4:0.5 E4:1 C4:1 | D4:1.5 C4:0.5 D4:1 A4:1 | G4:1.5 E4:0.5 E4:1 G4:1 | A4:3 C5:1 | ' +
  'G4:1.5 E4:0.5 E4:1 C4:1 | D4:1.5 C4:0.5 D4:1 E4:0.5 D4:0.5 | C4:1.5 A3:0.5 A3:1 G3:1 | C4:4 |';

// ── Row, Row, Row Your Boat C조 6/8(박 = 8분음표, 한 마디 6박), 8마디 × 2회 ──
const ROW_ONCE =
  'C4:3 C4:3 | C4:2 D4:1 E4:3 | E4:2 D4:1 E4:2 F4:1 | G4:6 | ' +
  'C5:1 C5:1 C5:1 G4:1 G4:1 G4:1 | E4:1 E4:1 E4:1 C4:1 C4:1 C4:1 | G4:2 F4:1 E4:2 D4:1 | C4:6 |';
export const ROW_YOUR_BOAT_MELODY = [ROW_ONCE, ROW_ONCE].join(' ');

// ── Greensleeves Am조 6/8(박 = 8분음표), 여린내기 + 절 8마디 + 후렴 8마디 ──
export const GREENSLEEVES_MELODY =
  'r:5 A4:1 | ' +
  'C5:2 D5:1 E5:1.5 F#5:0.5 E5:1 | D5:2 B4:1 G4:1.5 A4:0.5 B4:1 | C5:2 A4:1 A4:1.5 G#4:0.5 A4:1 | B4:2 G#4:1 E4:2 A4:1 | ' +
  'C5:2 D5:1 E5:1.5 F#5:0.5 E5:1 | D5:2 B4:1 G4:1.5 A4:0.5 B4:1 | C5:1.5 B4:0.5 A4:1 G#4:1.5 F#4:0.5 G#4:1 | A4:6 | ' +
  'G5:3 G5:1.5 F#5:0.5 E5:1 | D5:2 B4:1 G4:1.5 A4:0.5 B4:1 | C5:2 A4:1 A4:1.5 G#4:0.5 A4:1 | B4:2 G#4:1 E4:3 | ' +
  'G5:3 G5:1.5 F#5:0.5 E5:1 | D5:2 B4:1 G4:1.5 A4:0.5 B4:1 | C5:1.5 B4:0.5 A4:1 G#4:1.5 F#4:0.5 G#4:1 | A4:6 |';

// ── Aloha ʻOe C조 4/4, 여린내기 + 절 8마디 + 후렴 8마디 ──
// 대조: 1890년대 출판본(IMSLP #26121)의 CC0 전사본(OpenScore Lieder) 선율, A♭조 → C조
export const ALOHA_OE_MELODY =
  'r:3 G4:0.5 C5:0.5 | ' +
  'E5:1.5 D5:0.5 C5:0.75 B4:0.25 C5:0.5 A4:0.5 | G4:2 G4:1 E5:1 | ' +
  'D5:1.5 C#5:0.5 D5:0.5 D5:0.5 F5:0.5 E5:0.5 | D5:2 D5:1 G4:0.5 C5:0.5 | ' +
  'E5:1.5 D5:0.5 C5:0.75 B4:0.25 C5:0.5 A4:0.5 | G4:2 G4:1 C5:0.5 B4:0.5 | ' +
  'A4:1 D5:0.5 C5:0.5 B4:0.5 B4:0.5 E5:0.5 D5:0.5 | C5:2 C5:1 r:0.5 G4:0.5 | ' +
  'A4:1 C5:1 F5:1.5 A4:0.5 | G4:1 C5:1 E5:1.5 C5:0.25 C5:0.25 | ' +
  'B4:0.75 A4:0.25 B4:0.5 C5:0.5 D5:0.5 D5:0.5 F5:0.5 F5:0.5 | E5:2 C5:1.5 G4:0.5 | ' +
  'A4:1 C5:1 F5:1.5 A4:0.5 | G4:0.5 G4:0.5 C5:0.5 C5:0.5 E5:1.5 C5:0.5 | ' +
  'B4:1.5 C5:0.5 E5:0.5 D5:1 B4:0.5 | C5:4 |';

// ── Stille Nacht C조 6/8(박 = 8분음표), 23마디(마지막 긴 음은 한 마디로 줄임) ──
export const STILLE_NACHT_MELODY =
  'G4:3 A4:1 G4:2 | E4:6 | G4:3 A4:1 G4:2 | E4:6 | ' +
  'D5:4 D5:2 | B4:6 | C5:4 C5:2 | G4:6 | ' +
  'A4:4 A4:2 | C5:3 B4:1 A4:2 | G4:3 A4:1 G4:2 | E4:6 | ' +
  'A4:4 A4:2 | C5:3 B4:1 A4:2 | G4:3 A4:1 G4:2 | E4:6 | ' +
  'D5:4 D5:2 | F5:3 D5:1 B4:2 | C5:6 | E5:6 | ' +
  'C5:2 G4:2 E4:2 | G4:3 F4:1 D4:2 | C4:6 |';

// ── Frère Jacques C조 4/4, 8마디(코드 C 하나, 입문용) ──
export const FRERE_JACQUES_MELODY =
  'C4:1 D4:1 E4:1 C4:1 | C4:1 D4:1 E4:1 C4:1 | E4:1 F4:1 G4:2 | E4:1 F4:1 G4:2 | ' +
  'G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4:1 C4:1 | G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4:1 C4:1 | C4:1 G3:1 C4:2 | C4:1 G3:1 C4:2 |';
