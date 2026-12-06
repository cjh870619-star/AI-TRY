/**
 * 코드 탭 순수 계산(개발팀 F, U5): 검색 정규화, 기초 코드 단계, 종류 이름, 잡는 순서 배지, 다른 운지 이름, 줄별 소리, 조사.
 * 문장 자체는 G의 chordHowTo가 만든다(그림과 어긋나지 않게). 여기서는 표시만 정한다.
 */
import { parseNote, normalizeChordName, pcName, QUALITIES, ROOT_NAMES_DEFAULT, toUnicodeAccidentals, parseChord, type Quality } from '../music/chordname.ts';
import type { ChordShape } from '../music/shapes.ts';
import { BASIC_CHORDS, STRING_LABELS, type ChordHowTo } from '../music/howto.ts';

/** 근음 칩 12개(앱 기본 표기 = 사전 표기) */
export const ROOT_CHIPS: readonly string[] = ROOT_NAMES_DEFAULT;

export const displayName = (name: string): string => toUnicodeAccidentals(name);

/** 한 근음의 사전 코드 16개(QUALITIES 순서) */
export function namesForRoot(root: string): string[] {
  return QUALITIES.map((q) => root + q);
}

export const QUALITY_KO: Record<Quality, string> = {
  '': '메이저', m: '마이너', '7': '세븐스', m7: '마이너 세븐스', maj7: '메이저 세븐스', '6': '식스', m6: '마이너 식스', '9': '나인스',
  sus2: '서스투', sus4: '서스포', '7sus4': '세븐 서스포', dim: '디미니시', dim7: '디미니시 세븐스', aug: '오그먼트', add9: '애드 나인', m7b5: '하프 디미니시',
};

/** 'Bb' → 'B♭ 메이저' */
export function chordKind(name: string): string {
  const c = parseChord(name);
  if (!c) return '';
  return `${displayName(c.rootName)} ${QUALITY_KO[c.quality]}`;
}

/** 기초 코드 단계: G의 BASIC_CHORDS를 앞에서부터 4개씩(소제목만 화면 상수) */
const STAGE_SUBS = ['첫 네 코드', '손가락 하나 더', '마이너와 메이저 세븐스', 'D 계열과 E7', '바레·넓은 운지'];
export const BASIC_STAGES: { title: string; sub: string; names: string[] }[] = STAGE_SUBS.map((sub, i) => ({
  title: `${i + 1}단계`, sub, names: BASIC_CHORDS.slice(i * 4, i * 4 + 4) as string[],
}));

export type SearchResult =
  | { kind: 'empty' }
  | { kind: 'none'; query: string }
  | { kind: 'list'; query: string; root: string; hit: string | null; names: string[]; label: string };

/**
 * 검색 정규화(설계서 4.1 + PM 결정): 공백 제거 → 근음 글자 대문자화(cm7 → Cm7, 뒤 성질은 대소문자 유지: CM7 = Cmaj7)
 * → 근음을 피치 클래스로 사전 표기에 맞춤(Db·C# → C#, A# → Bb) → 성질은 앱의 normalizeChordName(별칭 포함)으로 해석.
 * 정확한 코드가 있으면 그 코드를 맨 위(찾은 코드) + 같은 근음 나머지, 없으면 성질 앞부분이 맞는 코드.
 * (G의 소문자 처리는 chordcheck.ts 안 비공개 함수라 가져올 수 없어, 공개 함수 parseNote·normalizeChordName을 재사용한다.)
 */
export const SEARCH_MAX = 20;
/** 화면에 다시 보여 줄 검색어(12자 넘으면 12자+…) — 긴 붙여넣기로 가로 넘침 방지(품질검수 하8) */
export function shortQuery(q: string): string {
  const a = [...q];
  return a.length > 12 ? a.slice(0, 12).join('') + '…' : q;
}

export function searchChords(input: string): SearchResult {
  const query = shortQuery(input.trim().slice(0, 200));
  const s = input.trim().slice(0, SEARCH_MAX * 2).replace(/\s+/g, '');
  if (!s) return { kind: 'empty' };
  const m = /^([A-Ga-g])([#b♯♭]?)(.*)$/.exec(s);
  if (!m) return { kind: 'none', query };
  const note = parseNote(m[1]!.toUpperCase() + (m[2] ?? ''));
  if (!note) return { kind: 'none', query };
  const root = pcName(note.pc);
  const suffix = m[3] ?? '';
  const all = namesForRoot(root);
  const exact = normalizeChordName(root + suffix);
  const hit = exact && all.includes(exact) ? exact : null;
  let names: string[];
  if (hit) names = [hit, ...all.filter((n) => n !== hit)];
  else {
    // 앞부분: 'cm' 뒤 'aj'인 Cmaj7은 빼기(m으로 시작해도 maj는 마이너가 아님)
    names = QUALITIES.filter((q) => q.startsWith(suffix) && suffix.length > 0 && !(q.startsWith('maj') && !suffix.startsWith('ma'))).map((q) => root + q);
    if (!names.length) return { kind: 'none', query };
  }
  return { kind: 'list', query, root, hit, names, label: `‘${query}’ → ${displayName(root)} 코드 ${names.length}개` };
}

export type BadgeKind = 'finger' | 'open' | 'mute' | 'move' | 'strum';
/** G의 문장 첫머리에서 배지(그림의 점과 같은 모양)를 고른다. 배지는 장식(aria-hidden), 뜻은 문장이 전한다 */
export function stepBadge(step: string): { kind: BadgeKind; label: string } {
  const f = /^(검지|중지|약지|새끼)\((\d)\)/.exec(step);
  if (f) return { kind: 'finger', label: f[2]! };
  const mv = /(\d+)프렛 위치로 옮깁니다/.exec(step);
  if (mv) return { kind: 'move', label: `${mv[1]}fr` };
  if (step.includes('(뮤트)')) return { kind: 'mute', label: '×' };
  if (step.includes('누르지 않고 그대로 울립니다')) return { kind: 'open', label: '○' };
  if (step.includes('쳐 봅니다')) return { kind: 'strum', label: '↓' };
  return { kind: 'move', label: '·' };
}

/** 다른 운지 세그먼트 이름: 첫 운지 '기본', 나머지 '{시작 프렛}프렛 위치'(겹치면 '운지 n') */
export function shapeOptions(shapes: Pick<ChordShape, 'baseFret'>[]): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  shapes.slice(0, 3).forEach((s, i) => {
    let label = i === 0 ? '기본' : s.baseFret > 1 ? `${s.baseFret}프렛 위치` : `운지 ${i + 1}`;
    if (out.some((o) => o.label === label)) label = `운지 ${i + 1}`;
    out.push({ value: String(i), label });
  });
  return out;
}

/** 줄별 소리 칸(4번 줄 G → 1번 줄 A): 음 이름 + 역할 */
export function stringNotesView(h: ChordHowTo): { name: string; role: string; root: boolean }[] {
  return h.notes.map((n) => (n ? { name: displayName(n.name), role: n.role, root: n.isRoot } : { name: '×', role: '뮤트', root: false }));
}

/** 로우G 안내 한 줄(로우G가 아니거나 G줄이 뮤트면 없음) */
export function lowGNote(h: ChordHowTo): string | null {
  const g = h.notes[0];
  if (h.tuning !== 'lowG' || !g) return null;
  return `로우G: ${STRING_LABELS[0]} ${josa(displayName(g.name), '은/는')} 한 옥타브 낮은 소리입니다.`;
}

/** 받침 판단: 한글은 글자로, 줄 표기 'G줄(4번)'은 괄호 안 마지막 글자, 코드 이름은 읽는 소리(7 세븐·9 나인·♭ 플랫·♯ 샵 = 받침) */
export function hasBatchim(word: string): boolean {
  const w = word.replace(/[)\]]+$/, '');
  const ch = w.charAt(w.length - 1);
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  return '79♭♯b#'.includes(ch);
}

const JOSA: Record<'이/가' | '은/는' | '을/를' | '와/과', [string, string]> = {
  '이/가': ['이', '가'], '은/는': ['은', '는'], '을/를': ['을', '를'], '와/과': ['과', '와'],
};
/** 조사 붙이기: [받침 있음, 받침 없음] */
export function josa(word: string, pair: keyof typeof JOSA): string {
  const [withB, without] = JOSA[pair];
  return word + (hasBatchim(word) ? withB : without);
}

/** 문장 안 음이름의 #·b를 ♯·♭로(예: 'Bb(근음)' → 'B♭(근음)', 'G#4' → 'G♯4'). m7b5 같은 성질의 b는 그대로 */
export function unicodeNotes(text: string): string {
  return text.replace(/([A-G])([#b])(?![a-z])/g, (_a, l: string, acc: string) => l + (acc === '#' ? '♯' : '♭'));
}

const POS_TIP = /\d+프렛 (근처|위치)/;
/**
 * 화면에 보일 팁(최대 3개, 설계 6.4). 시작 프렛 안내가 잡는 순서에 이미 있으면(G의 '손을 n프렛 위치로 옮깁니다') 같은 뜻의 팁은 빼고,
 * 없으면 그 팁을 맨 앞으로 올려 3개 제한에 잘리지 않게 한다(품질검수 하9).
 */
export function visibleTips(steps: readonly string[], tips: readonly string[]): string[] {
  const inSteps = steps.some((t) => /위치로 옮깁니다/.test(t));
  const pos = tips.filter((t) => POS_TIP.test(t));
  const rest = tips.filter((t) => !POS_TIP.test(t));
  return (inSteps ? rest : [...pos, ...rest]).slice(0, 3);
}
