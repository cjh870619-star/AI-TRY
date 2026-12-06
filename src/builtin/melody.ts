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
