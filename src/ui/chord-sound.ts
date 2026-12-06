/**
 * 코드 상세의 소리 듣기(한 줄씩·스트럼): 반주 합성(accomp/synth.ts renderPluck, 나일론 줄 Karplus-Strong)을 그대로 쓴다.
 * 튜닝(표준/로우G)·기준음 a4를 따르고, 확인 화면이 열리기 전에 stopChordSound()로 반드시 멈춘다(재생음이 판정에 섞이지 않게).
 */
import { renderPluck } from '../accomp/synth.ts';
import { TUNINGS, type Tuning } from '../music/shapes.ts';
import { newAudioContext } from '../practice/eval-mic.ts';

/** 한 줄씩 간격(초)·스트럼 줄 간격(초) */
export const STRING_GAP_S = 0.6;
export const STRUM_GAP_S = 0.025;

let current: { ctx: AudioContext; timers: number[]; done: () => void } | null = null;

/** 재생할 줄과 시각(4번 줄 → 1번 줄, 뮤트 줄 건너뜀) */
export function playPlan(frets: readonly number[], mode: 'strings' | 'strum'): { string: number; at: number }[] {
  const idx = [0, 1, 2, 3].filter((i) => frets[i]! >= 0);
  const gap = mode === 'strum' ? STRUM_GAP_S : STRING_GAP_S;
  return idx.map((string, k) => ({ string, at: k * gap }));
}

export function stopChordSound(): void {
  const c = current;
  current = null;
  if (!c) return;
  for (const t of c.timers) clearTimeout(t);
  void c.ctx.close().catch(() => undefined);
  c.done();
}

export function isChordSoundPlaying(): boolean { return current !== null; }

/**
 * 재생(사용자 누름 안에서 부를 것: iOS 오디오 시작 조건). onString(i)은 한 줄씩 재생 때 그 줄 시각에, onEnd는 끝나거나 멈출 때.
 */
export function playChordSound(o: { frets: readonly number[]; tuning: Tuning; a4: number; mode: 'strings' | 'strum'; onString?: (i: number | null) => void; onEnd?: () => void }): void {
  stopChordSound();
  const ctx = newAudioContext();
  void ctx.resume().catch(() => undefined);
  const plan = playPlan(o.frets, o.mode);
  const open = TUNINGS[o.tuning];
  const t0 = ctx.currentTime + 0.05;
  const timers: number[] = [];
  let finished = false;
  const done = () => { if (finished) return; finished = true; o.onString?.(null); o.onEnd?.(); };
  for (const p of plan) {
    const pcm = renderPluck(open[p.string]! + o.frets[p.string]!, ctx.sampleRate, { a4: o.a4, velocity: o.mode === 'strum' ? 0.8 : 0.9 });
    const buf = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
    buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(t0 + p.at);
    if (o.mode === 'strings' && o.onString) timers.push(window.setTimeout(() => o.onString!(p.string), p.at * 1000));
  }
  const endMs = ((plan.at(-1)?.at ?? 0) + (o.mode === 'strings' ? STRING_GAP_S : 1.2)) * 1000;
  timers.push(window.setTimeout(() => { if (current?.ctx === ctx) stopChordSound(); }, endMs));
  current = { ctx, timers, done };
}
