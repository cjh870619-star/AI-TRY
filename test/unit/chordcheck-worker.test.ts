// eval.worker의 코드 확인 모드(chordcheckStart / chordcheckTarget / chordcheckStop → chordcheck 결과) 메시지 경로 시험.
import { describe, it, expect, beforeAll } from 'vitest';
import { bestShape } from '../../src/music/shapes.ts';
import { strumNotes, renderNotes, augment } from '../gen/strum.ts';
import type { EvalIn, EvalOut } from '../../src/audio/eval.worker.ts';

const SR = 48000;
const posted: EvalOut[] = [];
let send: (m: EvalIn) => void;

beforeAll(async () => {
  (globalThis as unknown as { self: unknown }).self = { postMessage: (m: EvalOut) => posted.push(m) };
  await import('../../src/audio/eval.worker.ts');
  const w = (globalThis as unknown as { self: { onmessage: (e: { data: EvalIn }) => void } }).self;
  send = (m) => w.onmessage({ data: m });
});

function strum(chord: string, at: number, total: number): Float32Array {
  const x = renderNotes(strumNotes({ frets: [...bestShape(chord)!.frets], tuning: 'standard', direction: 'down', gapMs: 15 }, at, 5), SR, total, 6);
  return augment(x, SR, { snrDb: 30, noiseKind: 'pink', rt60: null, mic: false, seed: 7 }, [Math.round(at * SR), x.length]);
}

const until = async (pred: () => boolean, ms = 5000) => {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > ms) throw new Error('시간 초과');
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe('eval.worker 코드 확인 모드', () => {
  it('시작 → 준비 응답, 마이크 PCM → 스트럼마다 chordcheck 결과, 기대 코드 바꾸기, 멈춤', async () => {
    const ch = new MessageChannel();
    send({ type: 'init', mode: 'chordcheck', sampleRate: SR, port: ch.port2 as unknown as MessagePort, tuning: 'standard', a4: 440 });
    send({ type: 'chordcheckStart', chord: 'C', tuning: 'standard', a4: 440, calibration: null });
    expect(posted).toContainEqual({ type: 'chordcheckReady', calibrated: false, chord: 'C' });

    const x = strum('C', 0.4, 1.6);
    for (let i = 0; i < x.length; i += 128) ch.port1.postMessage({ type: 'pcm', data: x.slice(i, i + 128), t: i / SR });
    await until(() => posted.some((m) => m.type === 'chordcheck'));
    const r1 = posted.filter((m): m is Extract<EvalOut, { type: 'chordcheck' }> => m.type === 'chordcheck');
    expect(r1.length).toBe(1);
    expect(r1[0]!.result.chord).toBe('C');
    expect(r1[0]!.result.verdict).toBe('match');
    // '듣는 중' 신호: 결과 앞에 active:true, 결과 뒤에 active:false (PM API)
    await until(() => posted.filter((m) => m.type === 'chordcheckStrum').length >= 2);
    const seq = posted.filter((m) => m.type === 'chordcheckStrum' || m.type === 'chordcheck').map((m) => (m.type === 'chordcheck' ? 'result' : `strum:${(m as { active: boolean }).active}`));
    expect(seq.slice(0, 3)).toEqual(['strum:true', 'result', 'strum:false']);

    send({ type: 'chordcheckTarget', chord: 'am' });
    const y = strum('Am', 0.4, 1.6);
    for (let i = 0; i < y.length; i += 128) ch.port1.postMessage({ type: 'pcm', data: y.slice(i, i + 128), t: 1.6 + i / SR });
    await until(() => posted.filter((m) => m.type === 'chordcheck').length >= 2);
    const r2 = posted.filter((m): m is Extract<EvalOut, { type: 'chordcheck' }> => m.type === 'chordcheck');
    if (process.env.DBG) console.log("ZZ", JSON.stringify(r2.map((m) => [m.result.chord, m.result.verdict, m.result.onsetSample / SR, m.result.onsetRiseDb])));
    expect(r2[1]!.result.chord).toBe("Am");
    expect(r2[1]!.result.verdict).toBe('match');

    send({ type: 'chordcheckStop' });
    const before = posted.filter((m) => m.type === 'chordcheck').length;
    for (let i = 0; i < x.length; i += 128) ch.port1.postMessage({ type: 'pcm', data: x.slice(i, i + 128), t: 3.2 + i / SR });
    await new Promise((r) => setTimeout(r, 300));
    expect(posted.filter((m) => m.type === 'chordcheck').length).toBe(before);

    send({ type: 'chordcheckStart', chord: 'Hmaj13', tuning: 'standard', a4: 440 });
    expect(posted.some((m) => m.type === 'chordcheckError')).toBe(true);
    ch.port1.close();
    ch.port2.close();
  });
});
