// 보정 녹음 진행(CalibRecorder)과 e2e용 합성 시퀀스 확인: 보정 시퀀스 → 보정값, 연습 시퀀스 → 판정이 라벨과 일치.
import { describe, it, expect } from 'vitest';
import { CalibRecorder } from '../../src/practice/calib-recorder.ts';
import { createPracticeSession, type Judgment } from '../../src/dsp/eval/index.ts';
import { calibSequence, practiceSequence, practiceLabels, PRACTICE } from '../gen/eval-fixtures.ts';
import { karplusStrong } from '../gen/index.ts';
import { loopbackRecording } from '../gen/strum.ts';

const SR = 48000;

function feed(r: CalibRecorder, x: Float32Array, t0 = 10, sr = SR) {
  for (let i = 0; i < x.length; i += 1024) {
    r.push(x.subarray(i, Math.min(x.length, i + 1024)), t0 + i / sr);
    if ((i / 1024) % 12 === 0) { r.stepQuiet(); r.stepStrings(); }
  }
  r.stepQuiet(); r.stepStrings();
}

export function calibrationFromFixture(sr = SR) {
  const r = new CalibRecorder(sr, 'standard');
  feed(r, calibSequence(sr), 10, sr);
  return { r, cal: r.build({ latencyMs: 0, method: 'tap' }) };
}

describe('CalibRecorder', () => {
  it.each([48000, 44100])('보정 시퀀스(%i Hz): 조용한 2초 → 4줄 각 2회 → 보정값', (sr) => {
    const { r, cal } = calibrationFromFixture(sr);
    const st = r.status();
    expect(st.quietDone).toBe(true);
    expect(st.quietNoisy).toBe(false);
    expect(st.strings.map((s) => s.done)).toEqual([true, true, true, true]);
    expect(cal).not.toBeNull();
    const want = [392, 261.63, 329.63, 440];
    cal!.strings.forEach((s, i) => expect(Math.abs(1200 * Math.log2(s.f0 / want[i]!))).toBeLessThan(3));
    expect(cal!.noiseRmsDb).toBeLessThan(-40);
  });

  it('다른 줄·크게 어긋난 줄은 세지 않고, 50센트 넘게 어긋나면 튜너 안내', () => {
    const r = new CalibRecorder(SR, 'standard');
    const lead = new Float32Array(Math.round(2.5 * SR));
    for (let i = 0; i < lead.length; i++) lead[i] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 1e-4;
    const off = karplusStrong({ f0: 392 * Math.pow(2, 70 / 1200), sampleRate: SR, duration: 1.5, seed: 3, peak: 0.5 });
    const x = new Float32Array(lead.length + off.length * 2);
    x.set(lead); x.set(off, lead.length); x.set(off, lead.length + off.length);
    feed(r, x);
    const st = r.status();
    expect(st.strings[0]!.needsTuning).toBe(true);
    expect(st.strings[0]!.done).toBe(false);
    r.resetString(0);
    expect(r.status().strings[0]!.cents).toBeNull();
  });

  it('루프백 지연(120ms)을 찾는다', () => {
    const r = new CalibRecorder(SR, 'standard');
    const clicks = [0.5, 1.1, 1.7, 2.3, 2.9, 3.5, 4.1, 4.7];
    const { input, template } = loopbackRecording(SR, clicks, 0.12, 5.5, 9, 25);
    feed(r, input, 3);
    const lat = r.loopback(template, clicks.map((c) => c + 3));
    expect(lat.ok).toBe(true);
    expect(Math.abs(lat.latencyMs - 120)).toBeLessThan(5);
  });
});

describe('연습 시퀀스 → 판정이 라벨과 일치(e2e와 같은 소리)', () => {
  it.each([48000, 44100])('누락·빠름·틀린 코드·2번 줄 막음 (%i Hz)', (SR) => {
    const { cal } = calibrationFromFixture(SR);
    const labels = practiceLabels();
    const x = practiceSequence(SR);
    const t0 = 0;
    const s = createPracticeSession({
      sampleRate: SR, calibration: cal!, tuning: 'standard', bpm: PRACTICE.bpm, startTime: t0 + PRACTICE.beat0,
      events: labels.map((l) => ({ beat: l.beat, chord: l.expected, bar: Math.floor(l.beat / 4) })),
    });
    const out: Judgment[] = [];
    for (let i = 0; i < x.length; i += 1024) out.push(...s.push(x.subarray(i, Math.min(x.length, i + 1024)), t0 + i / SR));
    out.push(...s.finish());
    out.sort((a, b) => a.index - b.index);
    if (process.env.DBG) console.log(out.map((j) => `${j.index}:${j.timing}:${j.chord}:${j.strings.join(',')}:${j.stringConf.join(',')}:${j.onsetOffsetMs?.toFixed(0)}`).join('\n'));
    let falseMuted = 0;
    for (const l of labels) {
      const j = out[l.beat]!;
      expect(j.timing, `beat ${l.beat}`).toBe(l.want.timing);
      if (l.want.chord) expect(j.chord, `beat ${l.beat}`).toBe(l.want.chord);
      // 신뢰도 high인 '안 울림'만 라벨과 비교(medium = 옥타브 겹침 줄은 D 보고 6.4 오표시 22%라 화면에서도 약하게 표시)
      const muted = j.strings.map((v, i) => (v === 'muted' && j.stringConf[i] === 'high' ? i : -1)).filter((i) => i >= 0);
      if (l.want.chord === 'mismatch') continue; // 다른 코드를 쳤으면 줄 판정은 의미 없음(화면에서도 생략)
      // 막은 줄은 반드시 찾고(재현), 멀쩡한 줄의 '안 울림'(오표시)은 판정한 줄의 10%(6건)까지 허용: D 엔진 평가용 오표시율 6.2%(16_dev_D 4.2)
      if (l.want.muted !== null) expect(muted, `beat ${l.beat}`).toContain(l.want.muted);
      falseMuted += muted.filter((m) => m !== l.want.muted).length;
    }
    if (process.env.DBG) console.log('false muted', falseMuted);
    expect(falseMuted).toBeLessThanOrEqual(6); // 판정한 줄 약 56개의 10%(D 평가용 6.2%에 여유)
  });
});

describe('CalibRecorder: 지시한 줄 기준 ±250센트(QA r2 신3)', () => {
  it.each([-150, 120])('G줄이 %i센트 어긋나면 "튜너로 맞추세요"(인식은 됨)', (c) => {
    const r = new CalibRecorder(SR, 'standard');
    const lead = new Float32Array(Math.round(2.5 * SR));
    for (let i = 0; i < lead.length; i++) lead[i] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 1e-4;
    const g = karplusStrong({ f0: 392 * Math.pow(2, c / 1200), sampleRate: SR, duration: 1.5, seed: 5, peak: 0.5 });
    const x = new Float32Array(lead.length + g.length); x.set(lead); x.set(g, lead.length);
    feed(r, x);
    const st = r.status();
    expect(st.strings[0]!.needsTuning).toBe(true);
    expect(st.strings[0]!.cents!).toBeCloseTo(c, 0);
  });
});
