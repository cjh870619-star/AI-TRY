/**
 * 우쿨렐레 운지 사전(표준 GCEA / 로우G).
 *
 * 데이터 출처: 외부 데이터(chords-db 등)를 쓰지 않고 이 파일 안에서 만든다.
 *  1) CANONICAL: 널리 쓰이는 기본 운지(사실 정보) — 해당 코드의 첫 운지로 고정
 *  2) 생성기: 0~12프렛 전 조합을 훑어 '구성음 부분집합 + 필수음 포함 + 폭 3프렛 이내'인 운지를 찾고,
 *     손가락 배정(바레 포함)과 난이도를 계산해 쉬운 순서로 최대 3개를 고른다.
 * 줄 순서: 인덱스 0 = 4번 줄(G) → 3 = 1번 줄(A). 프렛 -1 = 뮤트(생성기는 쓰지 않음), 0 = 개방현.
 */
import { chordTones, parseChord, formatChord, QUALITY_INTERVALS, type ChordName, type Quality } from './chordname';

export type Tuning = 'standard' | 'lowG';
export type Frets = [number, number, number, number];

/** 줄별 개방현 MIDI 번호 [4번 G, 3번 C, 2번 E, 1번 A] */
export const TUNINGS: Readonly<Record<Tuning, readonly [number, number, number, number]>> = {
  standard: [67, 60, 64, 69], // G4 C4 E4 A4
  lowG: [55, 60, 64, 69], // G3 C4 E4 A4
};

export interface Barre {
  fret: number;
  /** 줄 인덱스(0 = 4번 줄 G) */
  from: number;
  to: number;
}

export interface ChordShape {
  name: string;
  frets: Frets;
  /** 0 = 개방/뮤트, 1~4 = 검지~새끼 */
  fingers: [number, number, number, number];
  barre?: Barre;
  /** 운지 그림의 시작 프렛(최고 프렛 ≤ 4면 1) */
  baseFret: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
}

/** 널리 쓰는 기본 운지(근음 pc + 성질 → 프렛). 생성기보다 우선하는 첫 운지 */
const CANONICAL: Record<string, string> = {
  C: '0003', Cm: '0333', C7: '0001', Cmaj7: '0002', Cm7: '3333', C6: '0000',
  D: '2220', Dm: '2210', D7: '2223', Dm7: '2213',
  E: '4442', Em: '0432', E7: '1202', Em7: '0202',
  F: '2010', Fm: '1013', F7: '2313',
  G: '0232', Gm: '0231', G7: '0212',
  A: '2100', Am: '2000', A7: '0100', Am7: '0000',
  Bb: '3211', Bm: '4222', B7: '2322',
};

/**
 * 기본 운지 손가락 예외(교재 운지). 자동 배정이 초보자에게 덜 쉬운 경우만(검수 하10):
 * Em 0432 — 자동 배정은 중지·약지·새끼(2·3·4), 교재는 검지·중지·약지(1·2·3).
 */
const CANONICAL_FINGERS: Record<string, [number, number, number, number]> = {
  Em: [0, 3, 2, 1],
};

const MAX_FRET = 12;
const MAX_SPAN = 3;
const STD_PC = TUNINGS.standard.map((m) => m % 12);

interface Fingering {
  fingers: [number, number, number, number];
  barre?: Barre;
  cost: number;
}

/** 손가락 배정: 가능한 배정을 모두 훑어 '손 위치 대비 어긋남 + 바레 비용'이 가장 작은 것 */
export function assignFingers(frets: Frets): Fingering | null {
  const fretted = [0, 1, 2, 3].filter((i) => frets[i]! > 0);
  if (fretted.length === 0) return { fingers: [0, 0, 0, 0], cost: 0 };
  const fs = fretted.map((i) => frets[i]!);
  const min = Math.min(...fs);
  const max = Math.max(...fs);
  if (max - min > MAX_SPAN) return null;
  const positions: number[] = [];
  for (let p = Math.max(1, max - 3); p <= min; p++) positions.push(p);

  const costOf = (fingers: number[]): number => {
    let best = Infinity;
    for (const p of positions) {
      // 같은 어긋남이면: 1~4프렛 안의 코드는 1포지션(예: C 0003은 약지), 높은 코드는 검지가 최저 프렛에 오는 위치 우선
      let c = max <= 4 ? 0.1 * (p - 1) : 0.1 * (min - p);
      for (const i of fretted) c += Math.abs(fingers[i]! - (frets[i]! - p + 1));
      best = Math.min(best, c);
    }
    return best;
  };

  let best: Fingering | null = null;
  const consider = (fingers: number[], barre?: Barre) => {
    let cost = costOf(fingers);
    if (barre) cost += 1.5 + (barre.to === 3 ? 0 : 1);
    if (!best || cost < best.cost - 1e-9) {
      const f = [0, 1, 2, 3].map((i) => (frets[i]! > 0 ? fingers[i]! : 0)) as [number, number, number, number];
      best = barre ? { fingers: f, barre, cost } : { fingers: f, cost };
    }
  };

  // 바레 없는 배정: 같은 손가락 중복 금지, 프렛이 높을수록 손가락 번호도 커야 함
  const n = fretted.length;
  const assign = new Array<number>(4).fill(0);
  const rec = (k: number) => {
    if (k === n) {
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++) {
          const ia = fretted[a]!, ib = fretted[b]!;
          if (a !== b && assign[ia] === assign[ib]) return;
          if (frets[ia]! < frets[ib]! && assign[ia]! >= assign[ib]!) return;
        }
      consider(assign.slice());
      return;
    }
    for (let f = 1; f <= 4; f++) {
      assign[fretted[k]!] = f;
      rec(k + 1);
    }
  };
  rec(0);

  // 바레: 최저 프렛 줄이 2개 이상, 그 사이 줄이 모두 최저 프렛 이상
  const atMin = fretted.filter((i) => frets[i] === min);
  if (atMin.length >= 2) {
    const from = Math.min(...atMin);
    const to = Math.max(...atMin);
    let ok = true;
    for (let i = from; i <= to; i++) if (frets[i]! < min || frets[i]! <= 0) ok = false;
    if (ok) {
      const others = fretted.filter((i) => !(i >= from && i <= to && frets[i] === min));
      const fingers = [0, 0, 0, 0];
      for (let i = from; i <= to; i++) if (frets[i] === min) fingers[i] = 1;
      const m = others.length;
      const rec2 = (k: number) => {
        if (k === m) {
          for (let a = 0; a < m; a++)
            for (let b = 0; b < m; b++) {
              const ia = others[a]!, ib = others[b]!;
              if (a !== b && fingers[ia] === fingers[ib]) return;
              if (frets[ia]! < frets[ib]! && fingers[ia]! >= fingers[ib]!) return;
            }
          consider(fingers.slice(), { fret: min, from, to });
          return;
        }
        for (let f = 2; f <= 4; f++) {
          fingers[others[k]!] = f;
          rec2(k + 1);
        }
      };
      rec2(0);
    }
  }
  return best;
}

/** 난이도 원점수(작을수록 쉬움) */
function rawDifficulty(frets: Frets, fg: Fingering): number {
  const fretted = frets.filter((f) => f > 0);
  if (fretted.length === 0) return 0;
  const min = Math.min(...fretted);
  const span = Math.max(...fretted) - min;
  const used = new Set(fg.fingers.filter((f) => f > 0)).size;
  let sameFretPlain = 0;
  if (!fg.barre) {
    const counts = new Map<number, number>();
    for (const f of fretted) counts.set(f, (counts.get(f) ?? 0) + 1);
    sameFretPlain = Math.max(...counts.values());
  }
  const hasOpen = frets.some((f) => f === 0);
  return (
    used +
    (fg.barre ? 1 : 0) +
    (span >= 3 ? 3 : span === 2 ? 1 : 0) + // 4프렛 폭 벌리기는 크게 감점
    (sameFretPlain >= 3 ? 1 : 0) +
    (min >= 5 ? 1 : 0) +
    (min >= 7 ? 1 : 0) +
    (min >= 10 ? 1 : 0) +
    (hasOpen && min >= 5 ? 1 : 0) + // 높은 포지션 + 개방현 섞기
    (fg.cost > 2 ? 1 : 0)
  );
}

function toLevel(raw: number): 1 | 2 | 3 | 4 | 5 {
  if (raw <= 1) return 1;
  if (raw <= 3) return 2;
  if (raw <= 4) return 3;
  if (raw <= 6) return 4;
  return 5;
}

interface Candidate {
  frets: Frets;
  fg: Fingering;
  raw: number;
  distinct: number;
  pos: number;
}

function makeCandidate(frets: Frets): Candidate | null {
  const fg = assignFingers(frets);
  if (!fg) return null;
  const fretted = frets.filter((f) => f > 0);
  return {
    frets,
    fg,
    raw: rawDifficulty(frets, fg),
    distinct: new Set(frets.map((f, i) => (STD_PC[i]! + f) % 12)).size,
    pos: fretted.length ? Math.min(...fretted) : 0,
  };
}

function requiredTones(c: ChordName): number[] {
  const ivs = QUALITY_INTERVALS[c.quality];
  // 4음 이상 코드는 완전5도를 생략할 수 있다
  const drop5 = ivs.length >= 4;
  return ivs.filter((iv) => !(drop5 && iv === 7)).map((iv) => (c.root + iv) % 12);
}

function candidateFrom(c: ChordName): Candidate[] {
  const tones = new Set(chordTones(c));
  const req = requiredTones(c);
  const out: Candidate[] = [];
  const f: Frets = [0, 0, 0, 0];
  for (f[0] = 0; f[0] <= MAX_FRET; f[0]++) {
    if (!tones.has((STD_PC[0]! + f[0]) % 12)) continue;
    for (f[1] = 0; f[1] <= MAX_FRET; f[1]++) {
      if (!tones.has((STD_PC[1]! + f[1]) % 12)) continue;
      for (f[2] = 0; f[2] <= MAX_FRET; f[2]++) {
        if (!tones.has((STD_PC[2]! + f[2]) % 12)) continue;
        for (f[3] = 0; f[3] <= MAX_FRET; f[3]++) {
          if (!tones.has((STD_PC[3]! + f[3]) % 12)) continue;
          const fretted = f.filter((x) => x > 0);
          if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > MAX_SPAN) continue;
          const pcs = new Set(f.map((x, i) => (STD_PC[i]! + x) % 12));
          if (!req.every((t) => pcs.has(t))) continue;
          const cand = makeCandidate([f[0], f[1], f[2], f[3]]);
          if (cand) out.push(cand);
        }
      }
    }
  }
  out.sort(
    (a, b) =>
      a.raw - b.raw ||
      a.fg.cost - b.fg.cost ||
      b.distinct - a.distinct ||
      a.pos - b.pos ||
      a.frets.join(',').localeCompare(b.frets.join(',')),
  );
  return out;
}

function toShape(name: string, c: Candidate): ChordShape {
  const fretted = c.frets.filter((f) => f > 0);
  const max = fretted.length ? Math.max(...fretted) : 0;
  const shape: ChordShape = {
    name,
    frets: [...c.frets] as Frets,
    fingers: [...c.fg.fingers] as [number, number, number, number],
    baseFret: max <= 4 ? 1 : Math.min(...fretted),
    difficulty: toLevel(c.raw),
  };
  if (c.fg.barre) shape.barre = { ...c.fg.barre };
  return shape;
}

const cache = new Map<string, Candidate[]>();

function shapesFor(root: number, quality: Quality): Candidate[] {
  const key = `${root}:${quality}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c: ChordName = { root, rootName: 'C', quality };
  const all = candidateFrom(c);
  const picked: Candidate[] = [];
  const canonName = formatChord(c, { spelling: 'default' });
  const canon = CANONICAL[canonName];
  if (canon) {
    const frets = canon.split('').map(Number) as Frets;
    let cand = all.find((x) => x.frets.join('') === canon) ?? makeCandidate(frets);
    const fx = CANONICAL_FINGERS[canonName];
    if (cand && fx) cand = { ...cand, fg: { ...cand.fg, fingers: [...fx] } };
    if (cand) picked.push(cand);
  }
  // 위치가 2프렛 이상 다른 운지를 우선 고르고, 모자라면 남은 것 중 쉬운 순
  for (const cand of all) {
    if (picked.length >= 3) break;
    if (picked.some((p) => p.frets.join() === cand.frets.join())) continue;
    if (picked.every((p) => Math.abs(p.pos - cand.pos) >= 2)) picked.push(cand);
  }
  for (const cand of all) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.frets.join() === cand.frets.join())) picked.push(cand);
  }
  cache.set(key, picked);
  return picked;
}

/** 코드 이름 → 운지 1~3개(쉬운 순). 분수 코드는 베이스를 무시한 기본 코드 운지. 모르는 코드는 [] */
export function getShapes(name: string): ChordShape[] {
  const c = parseChord(name);
  if (!c) return [];
  const display = formatChord(c);
  return shapesFor(c.root, c.quality).map((cand) => toShape(display, cand));
}

export function bestShape(name: string): ChordShape | undefined {
  return getShapes(name)[0];
}

/** 운지의 줄별 MIDI 번호(뮤트는 null) */
export function shapeMidi(shape: Pick<ChordShape, 'frets'>, tuning: Tuning): (number | null)[] {
  const open = TUNINGS[tuning];
  return shape.frets.map((f, i) => (f < 0 ? null : open[i]! + f));
}

/** 줄별 기대 주파수(Hz, A4 = a4) */
export function shapeFrequencies(shape: Pick<ChordShape, 'frets'>, tuning: Tuning, a4 = 440): (number | null)[] {
  return shapeMidi(shape, tuning).map((m) => (m === null ? null : a4 * 2 ** ((m - 69) / 12)));
}

/** 자동 검증: 실제 음 ⊂ 구성음, 근음 또는 3음 포함 */
export function validateShape(shape: Pick<ChordShape, 'frets'>, name: string, tuning: Tuning): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const c = parseChord(name);
  if (!c) return { ok: false, reasons: ['코드 이름 해석 불가'] };
  const tones = new Set(chordTones(c));
  const pcs = shapeMidi(shape, tuning).filter((m): m is number => m !== null).map((m) => m % 12);
  if (pcs.length === 0) reasons.push('울리는 줄 없음');
  for (const pc of pcs) if (!tones.has(pc)) reasons.push(`구성음 밖의 음(pc ${pc})`);
  const ivs = QUALITY_INTERVALS[c.quality];
  const thirdIv = ivs.find((iv) => iv === 3 || iv === 4);
  const third = thirdIv === undefined ? undefined : (c.root + thirdIv) % 12;
  if (!pcs.includes(c.root) && (third === undefined || !pcs.includes(third))) reasons.push('근음·3음 모두 없음');
  return { ok: reasons.length === 0, reasons };
}

export type OverlapKind = 'unison' | 'octave' | 'harmonic3';
export interface OverlapPair {
  /** 줄 인덱스(a < b, 0 = 4번 줄 G) */
  a: number;
  b: number;
  kind: OverlapKind;
  /** 두 줄 음정 차이(센트, 절댓값 반올림) */
  cents: number;
}
export interface OverlapResult {
  pairs: OverlapPair[];
  /** 가장 심한 겹침: unison > octave > harmonic3 > none */
  category: OverlapKind | 'none';
}

/**
 * 겹침 지도(11_plan 3.1): 두 줄의 기본음이 유니즌, 2배음(옥타브), 3배음(옥타브+완전5도) 관계로 ±tol센트 안에 겹치는지.
 * 평균율 음높이 기준.
 */
export function overlapMap(shape: Pick<ChordShape, 'frets'>, tuning: Tuning, tolCents = 15): OverlapResult {
  const midi = shapeMidi(shape, tuning);
  const pairs: OverlapPair[] = [];
  const targets: [OverlapKind, number][] = [
    ['unison', 0],
    ['octave', 1200],
    ['harmonic3', 1200 * Math.log2(3)],
  ];
  for (let a = 0; a < 4; a++)
    for (let b = a + 1; b < 4; b++) {
      const ma = midi[a], mb = midi[b];
      if (ma == null || mb == null) continue;
      const cents = Math.abs(mb - ma) * 100;
      for (const [kind, target] of targets) {
        if (Math.abs(cents - target) <= tolCents) {
          pairs.push({ a, b, kind, cents: Math.round(cents) });
          break;
        }
      }
    }
  const order: (OverlapKind | 'none')[] = ['unison', 'octave', 'harmonic3'];
  const category = order.find((k) => pairs.some((p) => p.kind === k)) ?? 'none';
  return { pairs, category };
}

/**
 * svguitar(MIT) Chord 객체로 변환. svguitar 줄 번호는 1 = 가장 높은 줄(우쿨렐레 A), 4 = G.
 * UI에서 `new SVGuitarChord(el).configure({strings: 4, frets: 5, tuning: ['G','C','E','A']}).chord(toSvguitar(shape))`
 */
export function toSvguitar(shape: ChordShape): {
  fingers: [number, number | 'x', string?][];
  barres: { fromString: number; toString: number; fret: number }[];
  position?: number;
} {
  const pos = shape.baseFret;
  const rel = (f: number) => (pos > 1 ? f - pos + 1 : f);
  const fingers: [number, number | 'x', string?][] = [];
  shape.frets.forEach((f, i) => {
    const str = 4 - i;
    if (f < 0) fingers.push([str, 'x']);
    else if (f === 0) fingers.push([str, 0]);
    else if (!(shape.barre && i >= shape.barre.from && i <= shape.barre.to && f === shape.barre.fret))
      fingers.push([str, rel(f), String(shape.fingers[i])]);
  });
  const barres = shape.barre
    ? [{ fromString: 4 - shape.barre.from, toString: 4 - shape.barre.to, fret: rel(shape.barre.fret) }]
    : [];
  return pos > 1 ? { fingers, barres, position: pos } : { fingers, barres };
}
