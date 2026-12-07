// 코드 전환 연습 통합 시험(4차 U1): 합성 스트럼(Karplus-Strong) → 기존 연습 평가 엔진(createPracticeSession, 워커와 같은 옵션)
// → drillStats. 엔진 판정 규칙은 그대로 쓰고, 전환 통계가 실제 연주와 맞는지 본다. 표준·로우G.
import { describe, it, expect } from 'vitest';
import { createPracticeSession, type Judgment } from '../../src/dsp/eval/session.ts';
import { buildCalibration, defaultCalibration, measureNoiseFloor, measureStringPlucks, nominalOpenHz } from '../../src/dsp/eval/calibration.ts';
import type { EvalCalibration } from '../../src/dsp/eval/types.ts';
import { bestShape } from '../../src/music/shapes.ts';
import { DRILL_PAIRS, buildDrillPlan, drillStats, type DrillPlan } from '../../src/practice/drill.ts';
import { karplusStrong } from '../gen/index.ts';
import { strumNotes, renderNotes, augment, clickWave, addAt, type NoteEvent, type MuteKind, type Tuning } from '../gen/strum.ts';

const SR = 48000;
const LAT = 0.08; // 입력 지연(보정값과 같다고 둠)
const START = 4.0; // 박 0의 출력 시각(카운트인 4박 뒤)

const calCache = new Map<Tuning, EvalCalibration>();
/** 줄 보정만 한 값(잡음 바닥은 기본값) — '보정 없이 시작'에 가까움 */
function calibrated(tuning: Tuning): EvalCalibration {
  const hit = calCache.get(tuning);
  if (hit) return hit;
  const cal = defaultCalibration(SR, tuning);
  cal.strings = nominalOpenHz(tuning).map((f0, s) => {
    const lead = Math.round(0.3 * SR);
    const a = karplusStrong({ f0, sampleRate: SR, duration: 1.2, seed: 170 + s, pickPos: 0.2 });
    const x = new Float32Array(lead + a.length); x.set(a, lead);
    return measureStringPlucks(x, SR, f0, 1).string;
  });
  cal.latencyMs = LAT * 1000;
  cal.latencyMethod = 'loopback';
  calCache.set(tuning, cal);
  return cal;
}

interface Play { chord?: string | null; offsetMs?: number; mute?: number }
/** 계획의 박마다 다운 스트럼. over[beat]로 그 박만 바꾼다(다른 코드·안 침·늦게·한 줄 막음) */
function perform(plan: DrillPlan, tuning: Tuning, over: Record<number, Play> = {}, clicks = false, seed = 1): Float32Array {
  const beat = 60 / plan.bpm;
  const notes: NoteEvent[] = [];
  const jit = [0, 12, -10, 6, -15, 9, -4, 15, -8, 3];
  for (const e of plan.events) {
    const o = over[e.beat] ?? {};
    const chord = o.chord === undefined ? e.chord : o.chord;
    if (!chord) continue;
    const off = o.offsetMs ?? jit[(e.beat + seed) % jit.length]!;
    const mute: MuteKind[] = [0, 1, 2, 3].map((i) => (i === o.mute ? 'damped' : 'none'));
    const t = START + e.beat * beat + off / 1000 + LAT;
    notes.push(...strumNotes({ frets: [...bestShape(chord)!.frets], tuning, direction: 'down', gapMs: 14, levelsDb: [0, -1.5, 0, -1], mute }, t, 900 + seed * 1000 + e.beat));
  }
  const total = START + plan.totalBeats * beat + 1.5;
  let x = renderNotes(notes, SR, total, 50 + seed);
  x = augment(x, SR, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed: 60 + seed }, [Math.round(START * SR), x.length]);
  if (clicks) {
    const cw = clickWave(SR);
    for (let b = -4; b < plan.totalBeats + 1; b++) addAt(x, cw, Math.round((START + b * beat + LAT) * SR), 0.08);
  }
  return x;
}

/** 앱 보정과 같게: 같은 방 잡음 3초(연주 시작 전 구간)로 잡음 바닥을 재고 줄 보정과 합친다 */
function roomCalibrated(tuning: Tuning, x: Float32Array): EvalCalibration {
  const noise = measureNoiseFloor(x.subarray(Math.round(0.5 * SR), Math.round(3.5 * SR)), SR);
  return buildCalibration({ sampleRate: SR, tuning, noise, strings: calibrated(tuning).strings, latency: { latencyMs: LAT * 1000, method: 'loopback' } });
}

/** PracticeRunner가 워커에 보내는 것과 같은 옵션으로 엔진을 돌린다(earphones=false면 클릭 가림 켬) */
function evaluate(plan: DrillPlan, tuning: Tuning, x: Float32Array, earphones: boolean, cal = roomCalibrated(tuning, x)): Judgment[] {
  const beat = 60 / plan.bpm;
  const clickTimes = Array.from({ length: 4 + plan.totalBeats + 1 }, (_, i) => START + (i - 4) * beat);
  const s = createPracticeSession({
    sampleRate: SR, calibration: cal, tuning, events: plan.events, bpm: plan.bpm,
    startTime: START, clickTimes, maskClicks: !earphones,
  });
  const out: Judgment[] = [];
  for (let i = 0; i < x.length; i += 128) out.push(...s.push(x.subarray(i, Math.min(x.length, i + 128)), i / SR));
  out.push(...s.finish());
  return out.sort((a, b) => a.beat - b.beat);
}

const dbg = (tag: string, l: Judgment[]) => {
  if (process.env.DBG) console.log(tag, l.map((j) => `${j.beat}:${j.expected}:${j.chord}:${j.timing}:${j.onsetOffsetMs?.toFixed(0)}:${j.strings.map((v, i) => (v === 'muted' ? 4 - i : '')).join('')}`).join(' '));
};

for (const tuning of ['standard', 'lowG'] as const) {
  describe(`C↔Am 60 BPM 코드당 4박 30초 (${tuning})`, () => {
    const plan = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 4, seconds: 30 });
    const actual = plan.changeBeats.length; // 실제 전환 6번

    it('정상 연주(이어폰): 전환 성공 수 = 실제 전환 수 ±1, 틀림 0, 박자 정확', () => {
      const l = evaluate(plan, tuning, perform(plan, tuning, {}, false, 1), true);
      dbg(`normal ${tuning}`, l);
      const s = drillStats(l, plan);
      console.log(`[drill ${tuning}] 정상: 전환 ${s.transitions.success}/${actual}, 불확실 ${s.transitions.uncertain}, 코드 ${s.chords.map((c) => `${c.chord} ${c.match}/${c.match + c.mismatch}`).join(' ')}, 박자 ${s.timing.ok}/${l.length}`);
      expect(l.length).toBe(plan.totalBeats);
      expect(s.transitions.total).toBe(actual);
      expect(Math.abs(s.transitions.success - actual)).toBeLessThanOrEqual(1);
      expect(s.transitions.failed).toBe(0); // 제대로 바꾼 코드를 틀렸다고 세지 않음
      expect(l.filter((j) => j.chord === 'mismatch').length).toBe(0);
      expect(s.timing.rate).toBe(1);
    });

    it('스피커(클릭이 마이크에 섞임, 클릭 가림 켬)에서도 전환 성공 수 ±1, 틀림 0', () => {
      const l = evaluate(plan, tuning, perform(plan, tuning, {}, true, 2), false);
      dbg(`clicks ${tuning}`, l);
      const s = drillStats(l, plan);
      console.log(`[drill ${tuning}] 클릭: 전환 ${s.transitions.success}/${actual}, 박자 ${s.timing.ok}/${l.length}`);
      expect(Math.abs(s.transitions.success - actual)).toBeLessThanOrEqual(1);
      expect(s.transitions.failed).toBe(0);
      expect(s.timing.missed).toBe(0);
    });

    it('한 줄 뮤트(C 코드 3번 줄 C 막음 3번)·80ms 늦은 전환·안 바꾼 전환이 결과에 반영', () => {
      // 8박 = Am→C 전환(정상), 9·10·11박 C에서 3번 줄(C, 인덱스 1) 막음, 12박 C→Am 전환을 80ms 늦게, 20박 C→Am 전환에서 C를 그대로 침
      // 4박 Am 전환은 정상
      const over: Record<number, Play> = { 9: { mute: 1 }, 10: { mute: 1 }, 11: { mute: 1 }, 12: { offsetMs: 80 }, 20: { chord: 'C' } };
      const l = evaluate(plan, tuning, perform(plan, tuning, over, false, 3), true);
      dbg(`faults ${tuning}`, l);
      const s = drillStats(l, plan);
      console.log(`[drill ${tuning}] 결함: 전환 ${s.transitions.success}/${actual} 실패 ${s.transitions.failed}, 12박 ${l[12]!.timing} ${l[12]!.onsetOffsetMs?.toFixed(0)}ms, 약한 줄 ${JSON.stringify(s.weak)}`);
      // 안 바꾼 전환(20박) → 실패
      expect(s.transitions.list.find((t) => t.beat === 20)!.verdict).toBe('bad');
      expect(s.transitions.failed).toBe(1);
      expect(Math.abs(s.transitions.success - (actual - 1))).toBeLessThanOrEqual(1);
      // 80ms 늦은 전환: 코드는 맞음(성공), 박자는 늦음 → 박자 %가 내려감
      expect(l[12]!.timing).toBe('late');
      expect(Math.abs(l[12]!.onsetOffsetMs! - 80)).toBeLessThan(20);
      expect(s.timing.rate!).toBeLessThan(1);
      // 한 줄 뮤트: 3번 줄(인덱스 1)이 자주 안 울린 줄(상위 2)에, C 코드 항목에 나타남
      expect(s.weak.map((w) => w.stringIdx)).toContain(1);
      // 막은 3박 중 2박 이상에서 그 줄 '안 울림'(신뢰도 high = 안 울림, medium = 안 울림? — 기존 결과 화면과 같은 구분)
      expect([9, 10, 11].filter((b) => l[b]!.strings[1] === 'muted').length).toBeGreaterThanOrEqual(2);
      const cw = s.chords.find((c) => c.chord === 'C')!.weak.find((w) => w.stringIdx === 1);
      expect(cw!.count + cw!.medium).toBeGreaterThanOrEqual(2);
    });
  });
}

describe('보정 없이(잡음 바닥 기본값) — 전환 판정은 그대로, 박자는 앞쪽 박에 가짜 빠름이 생길 수 있음(엔진 특성, 보고)', () => {
  it('표준 C↔Am 60 BPM 4박: 전환 성공 ±1, 틀림 0', () => {
    const plan = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 4, seconds: 30 });
    const l = evaluate(plan, 'standard', perform(plan, 'standard', {}, false, 1), true, calibrated('standard'));
    const s = drillStats(l, plan);
    console.log(`[drill 기본 잡음 바닥] 전환 ${s.transitions.success}/${plan.changeBeats.length}, 박자 ${s.timing.ok}/${l.length} (빠름 ${s.timing.early}: ${l.filter((j) => j.timing === 'early').map((j) => `${j.beat}박 ${j.onsetOffsetMs!.toFixed(0)}ms`).join(', ')})`);
    expect(Math.abs(s.transitions.success - plan.changeBeats.length)).toBeLessThanOrEqual(1);
    expect(s.transitions.failed).toBe(0);
  });
});

describe('코드당 1박(매 박 전환) C↔Am 60 BPM 20초, 표준', () => {
  it('전환 19번 중 성공 ±1, 틀림 0', () => {
    const plan = buildDrillPlan({ chords: ['C', 'Am'], bpm: 60, beatsPerChord: 1, seconds: 30 });
    const p = { ...plan, events: plan.events.slice(0, 20), totalBeats: 20, changeBeats: plan.changeBeats.filter((b) => b < 20) };
    const l = evaluate(p, 'standard', perform(p, 'standard', {}, false, 4), true);
    const s = drillStats(l, p);
    console.log(`[drill 1박] 전환 ${s.transitions.success}/${p.changeBeats.length}, 불확실 ${s.transitions.uncertain}`);
    expect(Math.abs(s.transitions.success - p.changeBeats.length)).toBeLessThanOrEqual(1);
    expect(s.transitions.failed).toBe(0);
  });
});

describe('추천 짝 8개 × 표준·로우G, 정상 연주(80 BPM 코드당 2박 30초, 스피커+클릭 가림)', () => {
  it('제대로 바꾼 전환을 틀렸다고 세지 않음(실패 0), 성공 = 실제 전환 수 ±1', () => {
    const rows: string[] = [];
    for (const tuning of ['standard', 'lowG'] as const) {
      DRILL_PAIRS.forEach((pair, k) => {
        const plan = buildDrillPlan({ chords: [...pair], bpm: 80, beatsPerChord: 2, seconds: 30 });
        const l = evaluate(plan, tuning, perform(plan, tuning, {}, true, 20 + k), false);
        const s = drillStats(l, plan);
        rows.push(`${tuning} ${pair.join('↔')} ${s.transitions.success}/${plan.changeBeats.length}(불확실 ${s.transitions.uncertain}, 실패 ${s.transitions.failed}) 박자 ${s.timing.ok}/${l.length}`);
        expect(s.transitions.failed, `${tuning} ${pair}`).toBe(0);
        expect(Math.abs(s.transitions.success - plan.changeBeats.length), `${tuning} ${pair}`).toBeLessThanOrEqual(1);
      });
    }
    console.log('[drill 짝]\n' + rows.join('\n'));
  });
});
