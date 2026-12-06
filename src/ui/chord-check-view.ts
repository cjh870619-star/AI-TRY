/**
 * 코드 확인 결과(G의 ChordCheckResult) → 화면 문구(개발팀 F, U5). 순수 함수(test/unit/ui-chords-check-view.test.ts).
 * PM 결정(설계서보다 우선):
 *  ① 줄 표기는 G의 howto.ts 형식 'G줄(4번)'.
 *  ② 결과에 안 울린 줄(muted, 신뢰도 high·medium)이 있으면 줄 안내를 먼저. verdict가 mismatch여도 '다른 코드 같음'보다
 *     '○줄이 안 울렸습니다'를 먼저(엔진 시험상 줄 하나 뮤트 클립의 16%가 mismatch).
 *  ③ uncertain은 '다시 쳐 주세요'. 줄 번호 안내는 신뢰도 high·medium 줄만. unknown 줄은 '구분 불가'(점선 원).
 *  ④ '다른 코드 같음'의 그림과 다른 곳 안내는 '짐작' 표시, 다른 줄이 3개 이상이면 생략.
 */
import { STRING_LABELS, FINGER_NAMES } from '../music/howto.ts';
import { getShapes, type ChordShape } from '../music/shapes.ts';
import type { ChordCheckResult } from '../dsp/eval/chordcheck.ts';
import { displayName, josa } from './chords-model.ts';

export type CheckInput = Pick<ChordCheckResult, 'verdict' | 'likely' | 'strings' | 'stringConfidence' | 'frets' | 'chord'>;
export interface Look { cls: string; icon: string; text: string }
export interface CellView extends Look { state: 'rang' | 'muted' | 'unknown' }

export interface CheckView {
  /** match-muted는 kind 'match'로 두고 fixes로 구분 */
  kind: 'match' | 'mismatch' | 'uncertain' | 'muted-first';
  head: Look;
  say: string;
  sub: string | null;
  /** 줄 4칸(인덱스 0 = G줄(4번)). 왼손잡이 반전은 화면에서 */
  cells: CellView[];
  /** 안 울린 줄 안내(최대 2개) — 다른 안내보다 먼저 보인다 */
  fixes: { string: number; title: string; body: string }[];
  /** 비교 그림에 보일 비슷한 코드(다른 코드 같음일 때만) */
  similar: string | null;
  guess: { title: string; lines: string[]; detail: string } | null;
  compareNote: string | null;
  unsureTips: boolean;
  recent: Look;
  /** 화면 읽기용 한 줄 */
  aria: string;
}

const OK: Look = { cls: 'ok', icon: 'i-ok', text: '맞음' };
const BAD: Look = { cls: 'bad', icon: 'i-bad', text: '다른 코드 같음' };
const UNSURE: Look = { cls: 'unsure', icon: 'i-unsure', text: '불확실' };

const fingerOf = (shape: Pick<ChordShape, 'fingers'>, i: number) => {
  const n = shape.fingers[i] ?? 0;
  return { n, name: FINGER_NAMES[n] || '손가락' };
};
const inBarre = (shape: Pick<ChordShape, 'frets' | 'barre'>, i: number) =>
  !!shape.barre && i >= shape.barre.from && i <= shape.barre.to && shape.frets[i] === shape.barre.fret;
const labels = (idx: number[]) => idx.map((i) => STRING_LABELS[i]).join('·');

function fixFor(i: number, shape: Pick<ChordShape, 'frets' | 'fingers' | 'barre'>): { string: number; title: string; body: string } {
  const label = STRING_LABELS[i]!;
  const title = `${josa(label, '이/가')} 안 울렸습니다`;
  const fret = shape.frets[i]!;
  if (fret > 0 && inBarre(shape, i)) {
    const f = fingerOf(shape, shape.barre!.from);
    return { string: i, title, body: `${f.name} 바레가 ${josa(label, '을/를')} 덜 누르고 있습니다. ${josa(f.name, '을/를')} 살짝 바깥으로 굴려 눌러 보세요.` };
  }
  if (fret > 0) {
    const f = fingerOf(shape, i);
    return { string: i, title, body: `${f.name}(${f.n})로 누른 ${fret}프렛을 프렛 쇠 바로 뒤에서 더 꾹 누르세요.` };
  }
  // 개방현: 바로 옆 누르는 줄의 손가락이 닿았을 수 있음(둘 다면 더 높은 프렛 쪽)
  const nb = [i - 1, i + 1].filter((j) => j >= 0 && j <= 3 && shape.frets[j]! > 0).sort((a, b) => shape.frets[b]! - shape.frets[a]! || a - b)[0];
  if (nb === undefined) return { string: i, title, body: '누르지 않는 줄입니다. 네 줄을 끝까지 쓸어내렸는지, 손바닥이나 다른 손가락이 그 줄에 닿지 않았는지 확인하세요.' };
  const f = inBarre(shape, nb) ? fingerOf(shape, shape.barre!.from) : fingerOf(shape, nb);
  const fl = `${f.name}(${f.n})`;
  return { string: i, title, body: `누르지 않는 줄입니다. 옆 ${josa(STRING_LABELS[nb]!, '을/를')} 누르는 ${josa(fl, '이/가')} 닿았을 수 있습니다. ${josa(f.name, '을/를')} 세워 손끝으로 누르세요.` };
}

/** 비슷한 코드의 가장 가까운 운지(프렛 차이 합 최소)와 줄별 비교 → 다른 줄 1~2개면 짐작 안내 */
export function nearestShape(likely: string, frets: readonly number[]): ChordShape | undefined {
  const shapes = getShapes(likely);
  if (!shapes.length) return undefined;
  const cost = (s: ChordShape) => s.frets.reduce((a, f, i) => a + Math.abs(f - frets[i]!), 0);
  return shapes.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

function guessFor(likely: string, shape: Pick<ChordShape, 'frets' | 'fingers'>): { title: string; lines: string[]; detail: string } | null {
  const near = nearestShape(likely, shape.frets);
  if (!near) return null;
  const diff = [0, 1, 2, 3].filter((i) => near.frets[i] !== shape.frets[i]);
  if (diff.length === 0 || diff.length >= 3) return null;
  const lines = diff.map((i) => {
    const t = shape.frets[i]!;
    if (t <= 0) return `${josa(STRING_LABELS[i]!, '은/는')} 누르지 않아야 합니다.`;
    const f = fingerOf(shape, i);
    return `${f.name}(${f.n})로 ${STRING_LABELS[i]} ${t}프렛을 눌렀는지 확인하세요.`;
  });
  return { title: `그림과 다른 곳(짐작): ${labels(diff)}`, lines, detail: '들린 소리로 짐작한 것입니다. 그림과 손 모양을 비교해 보세요.' };
}

export function checkView(r: CheckInput, shape: Pick<ChordShape, 'frets' | 'fingers' | 'barre'>): CheckView {
  const name = displayName(r.chord);
  const sure = (i: number) => r.stringConfidence[i] === 'high' || r.stringConfidence[i] === 'medium';
  const cells: CellView[] = [0, 1, 2, 3].map((i) => {
    const s = r.strings[i];
    if (s === 'rang') return { state: 'rang', cls: 'ok', icon: 'i-ok', text: '울림' };
    if (s === 'muted' && sure(i)) return { state: 'muted', cls: 'bad', icon: 'i-bad', text: '안 울림' };
    return { state: 'unknown', cls: 'na', icon: 'i-na', text: '구분 불가' };
  });
  const muted = cells.map((c, i) => (c.state === 'muted' ? i : -1)).filter((i) => i >= 0);
  const unknown = cells.map((c, i) => (c.state === 'unknown' && r.frets[i]! >= 0 ? i : -1)).filter((i) => i >= 0);
  const fixes = muted.slice(0, 2).map((i) => fixFor(i, shape));
  const mutedText = muted.length ? `${labels(muted)} 안 울림.` : '';

  const base = { cells, fixes, similar: null, guess: null, compareNote: null, unsureTips: false } as const;
  let v: CheckView;
  if (r.verdict === 'match') {
    const sub = muted.length
      ? `다만 ${josa(labels(muted), '이/가')} 안 울렸습니다.`
      : unknown.length
        ? `안 울린 줄은 찾지 못했습니다. ${josa(labels(unknown), '은/는')} 소리로 구분하지 못했습니다.`
        : '네 줄이 모두 울렸습니다.';
    v = { ...base, kind: 'match', head: OK, say: `${name} 소리가 납니다.`, sub, recent: OK, aria: '' };
  } else if (r.verdict === 'mismatch' && muted.length) {
    v = {
      ...base, kind: 'muted-first', head: { cls: 'bad', icon: 'i-bad', text: '안 울린 줄' }, say: `${josa(labels(muted), '이/가')} 안 울렸습니다.`,
      sub: '그 줄을 울린 뒤 다시 쳐 보세요. 줄이 빠지면 다른 코드처럼 들릴 수 있습니다.', recent: { cls: 'bad', icon: 'i-bad', text: '안 울림' }, aria: '',
    };
  } else if (r.verdict === 'mismatch') {
    const likely = r.likely ?? null;
    const guess = likely ? guessFor(likely, shape) : null;
    v = {
      ...base, kind: 'mismatch', head: BAD, say: likely ? `${name}보다 ${displayName(likely)}에 가깝게 들립니다.` : `${josa(name, '와/과')} 다르게 들립니다.`,
      sub: null, similar: likely, guess, compareNote: guess ? null : '그림과 손 모양을 비교해 보세요.', recent: { cls: 'bad', icon: 'i-bad', text: '다름' }, aria: '',
    };
  } else {
    v = muted.length
      ? { ...base, kind: 'uncertain', head: UNSURE, say: `${josa(labels(muted), '이/가')} 안 울린 것 같습니다.`, sub: '그 줄을 울린 뒤 다시 쳐 주세요.', unsureTips: true, recent: UNSURE, aria: '' }
      : { ...base, kind: 'uncertain', head: UNSURE, say: '다시 쳐 주세요.', sub: '소리가 작거나 다른 소리와 섞여 판정하지 않았습니다.', unsureTips: true, recent: UNSURE, aria: '' };
  }
  v.aria = [`${v.head.text}.`, v.say, mutedText].filter(Boolean).join(' ');
  return v;
}
