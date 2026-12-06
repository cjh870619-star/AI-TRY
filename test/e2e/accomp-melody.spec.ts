// 재작업(90_review_qa 상1) 회귀 시험: 멜로디 켬 상태에서 멜로디 음이 실제 소리로 나오는지
// Chromium OfflineAudioContext로 실제 player 경로를 렌더하고, 렌더된 소리에서 음마다 f0·온셋을 검출한다. 페이지 오류 0.
import { test, expect } from '@playwright/test';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { estimateF0Fft } from '../gen/analysis.ts';

let bundle = '';
test.beforeAll(async () => {
  const entry = fileURLToPath(new URL('../../src/accomp/index.ts', import.meta.url));
  const out = await build({ configFile: false, logLevel: 'silent', build: { lib: { entry, formats: ['iife'], name: 'Accomp' }, write: false, minify: false } });
  const res = Array.isArray(out) ? out[0] : out;
  bundle = (res as { output: { code?: string }[] }).output[0].code ?? '';
});

// 반주 코드 없이(N.C.) 멜로디만: 120BPM, 2박마다 1박 길이 음 → 음 사이 1박 쉼(앞 음이 사라진 뒤 다음 온셋)
const NOTES = [72, 76, 79, 84, 74, 77];
const SR = 48000, BPM = 120, START = 0.1;
const expectedTime = (i: number) => START + (i * 2 * 60) / BPM;

for (const withStrum of [false, true]) {
  test(`멜로디 켬: 멜로디 ${NOTES.length}음이 소리로 나온다(f0 ±5센트, 온셋 ≤1ms), 페이지 오류 0${withStrum ? ' — 반주와 함께' : ''}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setContent('<!doctype html><meta charset="utf-8"><title>melody</title>');
    await page.addScriptTag({ content: bundle });
    const r = await page.evaluate(async ({ notes, sr, bpm, withStrum }) => {
      const A = (window as unknown as { Accomp: typeof import('../../src/accomp/index.ts') }).Accomp;
      const DUR = 7;
      const ctx = new OfflineAudioContext(1, Math.ceil(DUR * sr), sr);
      const platform = { hasWakeLock: false, hasAudioSession: false, requestWakeLock: async () => null, setAudioSessionType() {}, isHidden: () => false, onVisibility: () => () => {} };
      const player = new A.AccompPlayer({ context: ctx, timer: { start() {}, stop() {} }, platform });
      const bars = Math.ceil((notes.length * 2) / 4);
      const chord = withStrum ? 'C' : 'N.C.';
      const cho = Array.from({ length: bars }, () => `[${chord}:4]가나`).join('\n');
      player.load({ chordpro: cho, timeSig: '4/4', bpm, strumPatternId: 'down44', melody: notes.map((midi, i) => ({ beat: i * 2, midi, dur: 1 })) }, { tuning: 'standard' });
      const snap0 = player.getSnapshot();
      const tickErrors: string[] = [];
      const safeTick = () => { try { player.tick(); } catch (e) { tickErrors.push(String(e)); } };
      await player.play();
      safeTick();
      const q = 128 / sr;
      for (let k = 10; k * q < DUR - 0.2; k += 10) void ctx.suspend(k * q).then(() => { safeTick(); void ctx.resume(); });
      const out = await ctx.startRendering();
      return { y: Array.from(out.getChannelData(0)), melodyOn: snap0.melody, hasMelody: snap0.hasMelody, tickErrors, stats: player.getSnapshot().stats };
    }, { notes: NOTES, sr: SR, bpm: BPM, withStrum });

    expect(r.hasMelody).toBe(true);
    expect(r.melodyOn).toBe(true);
    const y = Float32Array.from(r.y);
    const rows: string[] = [];
    NOTES.forEach((midi, i) => {
      const t = expectedTime(i);
      const f = 440 * 2 ** ((midi - 69) / 12);
      const c = Math.round(t * SR);
      // 소리 크기: 음 구간 RMS가 음 직전(쉼) 구간보다 확실히 크다(반주와 함께면 그 비교 대신 f0만)
      const rms = (a: number, b: number) => { let s = 0; for (let n = a; n < b; n++) s += y[n] * y[n]; return Math.sqrt(s / (b - a)); };
      const on = rms(c + 480, c + 480 + 9600);
      // f0: 멜로디 음만 있을 때는 그 구간 전체, 반주와 함께면 같은 구간에서 기대 f0 근처 최대 봉우리(±60센트 탐색)
      const seg = y.subarray(c + 960, c + 960 + 19200);
      const f0 = estimateF0Fft(seg, SR, f);
      const cents = 1200 * Math.log2(f0 / f);
      let onsetMs = NaN;
      if (!withStrum) {
        const pre = rms(c - 2400, c - 240);
        let n = c - 480;
        while (n < c + 480 && Math.abs(y[n]) < Math.max(1e-4, 20 * pre)) n++;
        onsetMs = ((n - c) / SR) * 1000;
        expect(on, `음 ${i} 소리 없음`).toBeGreaterThan(Math.max(1e-3, 30 * pre));
        expect(Math.abs(onsetMs), `음 ${i} 온셋`).toBeLessThanOrEqual(1);
      }
      expect(Math.abs(cents), `음 ${i} f0`).toBeLessThanOrEqual(5);
      rows.push(`${midi}: RMS ${on.toFixed(4)}, f0 오차 ${cents.toFixed(3)}센트${withStrum ? '' : `, 온셋 ${onsetMs.toFixed(3)}ms`}`);
    });
    console.log(`[accomp-melody] ${withStrum ? '반주+멜로디' : '멜로디만'}: ${rows.join(' / ')}; 페이지 오류 ${errors.length + r.tickErrors.length}, 늦은 예약 ${r.stats.late}`);
    expect(r.tickErrors).toEqual([]);
    expect(errors).toEqual([]);
    expect(r.stats.late).toBe(0);
  });
}
