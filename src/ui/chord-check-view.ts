/**
 * 코드 확인 결과(G의 ChordCheckResult) → 화면 문구(개발팀 F, U5). 순수 함수(test/unit/ui-chords-check-view.test.ts).
 * PM 결정 + 품질검수 재작업(설계서보다 우선):
 *  ① 줄 표기는 G의 howto.ts 형식 'G줄(4번)'.
 *  ② 안 울린 줄이 있으면 줄 안내를 먼저. mismatch여도 '다른 코드 같음'보다 '○줄이 안 울렸습니다'를 먼저.
 *  ③ uncertain은 '다시 쳐 주세요'. 신뢰도 low·unknown 줄은 '구분 불가'(점선 원).
 *  ④ '다른 코드 같음'의 그림과 다른 곳 안내는 '짐작' 표시, 다른 줄이 3개 이상이면 생략.
 *  ⑤ (중2) 빨간 고칠 점 배너는 신뢰도 high이거나 같은 줄이 연속 2번 안 울렸을 때만. 그 밖의 muted는 '안 울림?'(주의 톤) +
 *     '한 번 더 쳐서 확인' 안내 — 정상 줄을 잘못 고치게 하지 않으려고.
 *  ⑥ (중3) 한 화면에 같은 문장 두 번 금지: 배너 제목은 행동 문구('○줄 이렇게 고쳐 보세요'), 불확실이면 '안 울렸을 수 있습니다'.
 *  ⑦ (중4) tuningSuspect가 있으면 G줄 고칠 점 대신 튜닝 설정 확인 안내.
 */
import { STRING_LABELS, FINGER_NAMES } from '../music/howto.ts';
import { getShapes, type ChordShape } from '../music/shapes.ts';
import type { ChordCheckResult } from '../dsp/eval/chordcheck.ts';
import { displayName, josa } from './chords-model.ts';

export type TuningSuspect = 'lowG' | 'standard';
export type CheckInput = Pick<ChordCheckResult, 'verdict' | 'likely' | 'strings' | 'stringConfidence' | 'frets' | 'chord'> & {
  /** 엔진이 '설정과 다른 튜닝(G줄 옥타브)으로 들림'이라고 볼 때(개발팀 G 재작업). 값 = 들린 튜닝 */
  tuningSuspect?: TuningSuspect;
};
export interface Look { cls: string; icon: string; text: string }
export interface CellView extends Look { state: 'rang' | 'muted' | 'maybe' | 'unknown' | 'tuning' }
export interface BannerView { kind: 'bad' | 'unsure'; string: number | null; title: string; body: string }

export interface CheckView {
  kind: 'match' | 'mismatch' | 'uncertain' | 'muted-first';
  head: Look;
  say: string;
  sub: string | null;
  /** 줄 4칸(인덱스 0 = G줄(4번)). 왼손잡이 반전은 화면에서 */
  cells: CellView[];
  /** 줄 안내 배너(고칠 점 bad / 약한 안내 unsure) — 다른 안내보다 먼저 보인다 */
  banners: BannerView[];
  /** 튜닝 설정 의심 안내 */
  tuning: { suspect: TuningSuspect; title: string; body: string } | null;
  similar: string | null;
  guess: { title: string; lines: string[]; detail: string } | null;
  compareNote: string | null;
  unsureTips: boolean;
  recent: Look;
  /** 화면 읽기용(머리·큰 문장·작은 문장, 중복 없음) */
  aria: string;
  /** 이번 결과에서 안 울린 줄(신뢰도 high·medium만) — 다음 결과의 '연속 2번' 판단용 */
  muted: number[];
}

const OK: Look = { cls: 'ok', icon: 'i-ok', text: '맞음' };
const BAD: Look = { cls: 'bad', icon: 'i-bad', text: '다른 코드 같음' };
const UNSURE: Look = { cls: 'unsure', icon: 'i-unsure', text: '불확실' };
const WEAK_BODY = '같은 줄이 또 안 울리면 고치는 법을 알려 드립니다. 손가락 끝을 세워 옆 줄에 닿지 않게 누르세요.';

const fingerOf = (shape: Pick<ChordShape, 'fingers'>, i: number) => {
  const n = shape.fingers[i] ?? 0;
  return { n, name: FINGER_NAMES[n] || '손가락' };
};
const inBarre = (shape: Pick<ChordShape, 'frets' | 'barre'>, i: number) =>
  !!shape.barre && i >= shape.barre.from && i <= shape.barre.to && shape.frets[i] === shape.barre.fret;
const labels = (idx: number[]) => idx.map((i) => STRING_LABELS[i]).join('·');

/** 고칠 점 본문(운지 데이터로: 누르는 줄 / 바레 줄 / 개방현이면 이웃 누르는 손가락) */
function fixBody(i: number, shape: Pick<ChordShape, 'frets' | 'fingers' | 'barre'>): string {
  const label = STRING_LABELS[i]!;
  const fret = shape.frets[i]!;
  if (fret > 0 && inBarre(shape, i)) {
    const f = fingerOf(shape, shape.barre!.from);
    return `${f.name} 바레가 ${josa(label, '을/를')} 덜 누르고 있습니다. ${josa(f.name, '을/를')} 살짝 바깥으로 굴려 눌러 보세요.`;
  }
  if (fret > 0) {
    const f = fingerOf(shape, i);
    return `${f.name}(${f.n})로 누른 ${fret}프렛을 프렛 쇠 바로 뒤에서 더 꾹 누르세요.`;
  }
  const nb = [i - 1, i + 1].filter((j) => j >= 0 && j <= 3 && shape.frets[j]! > 0).sort((a, b) => shape.frets[b]! - shape.frets[a]! || a - b)[0];
  if (nb === undefined) return `${josa(label, '은/는')} 누르지 않는 줄입니다. 네 줄을 끝까지 쓸어내렸는지, 손바닥이나 다른 손가락이 그 줄에 닿지 않았는지 확인하세요.`;
  const f = inBarre(shape, nb) ? fingerOf(shape, shape.barre!.from) : fingerOf(shape, nb);
  const fl = `${f.name}(${f.n})`;
  return `${josa(label, '은/는')} 누르지 않는 줄입니다. 옆 ${josa(STRING_LABELS[nb]!, '을/를')} 누르는 ${josa(fl, '이/가')} 닿았을 수 있습니다. ${josa(f.name, '을/를')} 세워 손끝으로 누르세요.`;
}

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

/** 앞 배너에 이미 나온 문장은 뒤 배너 본문에서 뺀다(같은 이웃 손가락 문장 등) */
function dedupeBodies(banners: BannerView[]): BannerView[] {
  const seen = new Set<string>();
  return banners.map((b) => {
    const parts = b.body.split(/(?<=\.)\s+/).filter((p) => { const k = p.trim(); if (seen.has(k)) return false; seen.add(k); return true; });
    return { ...b, body: parts.join(' ') };
  });
}

export function checkView(r: CheckInput, shape: Pick<ChordShape, 'frets' | 'fingers' | 'barre'>, opts: { prevMuted?: readonly number[] } = {}): CheckView {
  const name = displayName(r.chord);
  const prev = new Set(opts.prevMuted ?? []);
  const conf = (i: number) => r.stringConfidence[i] ?? 'low';
  // 엔진은 튜닝 의심이면 G줄을 'unknown'으로 둔다(⑨). muted여도 같은 안내
  const tuningG = !!r.tuningSuspect && r.strings[0] !== 'rang';
  // muted는 신뢰도와 관계없이 줄 칸에 표시(low = 엔진 ⑩ '잡음에 가까워 약한 안 울림'). unknown은 구분 불가
  const isMuted = (i: number) => r.strings[i] === 'muted' && !(i === 0 && tuningG);
  // 빨간 고칠 점: high, 또는 medium이 같은 줄에서 연속 2번
  const strong = (i: number) => conf(i) === 'high' || (conf(i) === 'medium' && prev.has(i));
  const cells: CellView[] = [0, 1, 2, 3].map((i) => {
    if (i === 0 && tuningG) return { state: 'tuning', cls: 'unsure', icon: 'i-unsure', text: '튜닝 확인' };
    const s = r.strings[i];
    if (s === 'rang') return { state: 'rang', cls: 'ok', icon: 'i-ok', text: '울림' };
    if (isMuted(i)) return strong(i) ? { state: 'muted', cls: 'bad', icon: 'i-bad', text: '안 울림' } : { state: 'maybe', cls: 'unsure', icon: 'i-unsure', text: '안 울림?' };
    return { state: 'unknown', cls: 'na', icon: 'i-na', text: '구분 불가' };
  });
  const mutedAll = [0, 1, 2, 3].filter(isMuted);
  const muted = mutedAll.filter((i) => conf(i) !== 'low');
  const hard = mutedAll.filter(strong);
  const soft = mutedAll.filter((i) => !strong(i));
  const unknown = cells.map((c, i) => (c.state === 'unknown' && r.frets[i]! >= 0 ? i : -1)).filter((i) => i >= 0);
  const tuning = r.tuningSuspect
    ? { suspect: r.tuningSuspect, title: `악기가 ${r.tuningSuspect === 'lowG' ? '로우 G' : '표준 G'}로 들립니다`, body: '튜닝 설정을 확인하세요.' }
    : null;

  // 줄 안내 배너: 확실(high 또는 연속 2번)이면 고칠 점, 아니면 '한 번 더 확인' 한 개. 불확실 판정이면 모두 '안 울렸을 수 있습니다'
  let banners: BannerView[];
  if (r.verdict === 'uncertain') {
    banners = mutedAll.slice(0, 2).map((i) => ({ kind: 'unsure', string: i, title: `${josa(STRING_LABELS[i]!, '이/가')} 안 울렸을 수 있습니다`, body: strong(i) ? fixBody(i, shape) : WEAK_BODY }));
  } else {
    banners = hard.slice(0, 2).map((i) => ({ kind: 'bad', string: i, title: `${STRING_LABELS[i]} 이렇게 고쳐 보세요`, body: fixBody(i, shape) }));
    if (soft.length) banners.push({ kind: 'unsure', string: null, title: '한 번 더 쳐서 확인해 보세요', body: WEAK_BODY });
  }
  banners = dedupeBodies(banners);

  const mutedSentence = () => [
    hard.length ? `${josa(labels(hard), '이/가')} 안 울렸습니다.` : '',
    soft.length ? `${josa(labels(soft), hard.length ? '은/는' : '이/가')} 안 울렸을 수 있습니다.` : '',
  ].filter(Boolean).join(' ');

  const base = { cells, banners, tuning, similar: null, guess: null, compareNote: null, unsureTips: false, muted } as const;
  let v: Omit<CheckView, 'aria'>;
  if (r.verdict === 'match') {
    const sub = mutedAll.length
      ? `다만 ${mutedSentence()}`
      : unknown.length
        ? `안 울린 줄은 찾지 못했습니다. ${josa(labels(unknown), '은/는')} 소리로 구분하지 못했습니다.`
        : tuningG ? `네 줄 중 ${josa(STRING_LABELS[0]!, '은/는')} 튜닝 설정을 확인해야 판정할 수 있습니다.` : '네 줄이 모두 울렸습니다.';
    v = { ...base, kind: 'match', head: OK, say: `${name} 소리가 납니다.`, sub, recent: OK };
  } else if (r.verdict === 'mismatch' && mutedAll.length) {
    v = {
      ...base, kind: 'muted-first', head: hard.length ? { cls: 'bad', icon: 'i-bad', text: '안 울린 줄' } : { cls: 'unsure', icon: 'i-unsure', text: '안 울렸을 수 있음' }, say: mutedSentence(),
      sub: '그 줄을 울린 뒤 다시 쳐 보세요. 줄이 빠지면 다른 코드처럼 들릴 수 있습니다.', recent: { cls: 'bad', icon: 'i-bad', text: '안 울림' },
    };
  } else if (r.verdict === 'mismatch') {
    const likely = r.likely ?? null;
    const guess = likely ? guessFor(likely, shape) : null;
    v = {
      ...base, kind: 'mismatch', head: BAD, say: likely ? `${name}보다 ${displayName(likely)}에 가깝게 들립니다.` : `${josa(name, '와/과')} 다르게 들립니다.`,
      sub: null, similar: likely, guess, compareNote: guess ? null : '그림과 손 모양을 비교해 보세요.', recent: { cls: 'bad', icon: 'i-bad', text: '다름' },
    };
  } else {
    v = {
      ...base, kind: 'uncertain', head: UNSURE, say: '다시 쳐 주세요.',
      sub: mutedAll.length ? '안 울렸을 수 있는 줄이 있습니다. 아래 안내를 확인하세요.' : '소리가 작거나 다른 소리와 섞여 판정하지 않았습니다.',
      unsureTips: true, recent: UNSURE,
    };
  }
  return { ...v, aria: [`${v.head.text}.`, v.say, v.sub].filter(Boolean).join(' ') };
}
