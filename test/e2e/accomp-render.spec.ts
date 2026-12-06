// P4-3 완료 확인: Chromium OfflineAudioContext로 실제 player 경로(스케줄러 → NoteBank → BufferSource 예약)를 렌더해
//  1) 예약 시각이 계산값과 같은지, 2) 렌더된 소리의 스트로크 온셋이 예약 시각과 1ms 안인지,
//  3) 120BPM 30초 동안 늦은 예약(예약 시각 < currentTime)이 0회인지 확인한다.
// 앱 화면과 무관하게 src/accomp를 vite로 묶어 about:blank 페이지에 넣는다(외부 요청 없음).
import { test, expect } from '@playwright/test';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';

let bundle = '';
test.beforeAll(async () => {
  const entry = fileURLToPath(new URL('../../src/accomp/index.ts', import.meta.url));
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    build: { lib: { entry, formats: ['iife'], name: 'Accomp' }, write: false, minify: false },
  });
  const res = Array.isArray(out) ? out[0] : out;
  bundle = (res as { output: { code?: string }[] }).output[0].code ?? '';
  expect(bundle.length).toBeGreaterThan(1000);
});

interface RenderResult {
  late: number; dropped: number; scheduled: number; maxLateMs: number;
  strokes: number[]; refinedErrMs: number[]; onsetErrMs: number[]; controlErrMs: number[]; renderMs: number; bankMs: number; bankCount: number; peak: number;
}

for (const sr of [48000, 44100]) {
  test(`OfflineAudioContext ${sr}Hz: 120BPM 30초 렌더 — 온셋 오차 ≤1ms, 늦은 예약 0`, async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => { if (!r.url().startsWith('about:') && !r.url().startsWith('data:')) external.push(r.url()); });
    await page.setContent('<!doctype html><meta charset="utf-8"><title>accomp render</title>');
    await page.addScriptTag({ content: bundle });
    const r: RenderResult = await page.evaluate(async (sampleRate) => {
      const A = (window as unknown as { Accomp: typeof import('../../src/accomp/index.ts') }).Accomp;
      const DUR = 30;
      const ctx = new OfflineAudioContext(1, Math.ceil((DUR + 1) * sampleRate), sampleRate);
      // 예약 기록: 실제 start(when) 인자와 버퍼
      const log: { when: number; buf: AudioBuffer; gain: number }[] = [];
      const origCreate = ctx.createBufferSource.bind(ctx);
      ctx.createBufferSource = () => {
        const s = origCreate();
        const st = s.start.bind(s);
        s.start = ((when?: number) => { log.push({ when: when ?? 0, buf: s.buffer!, gain: 0 }); st(when); }) as typeof s.start;
        return s;
      };
      const platform = {
        hasWakeLock: false, hasAudioSession: false,
        requestWakeLock: async () => null, setAudioSessionType() {}, isHidden: () => false, onVisibility: () => () => {},
      };
      const player = new A.AccompPlayer({ context: ctx, timer: { start() {}, stop() {} }, platform });
      const lines: string[] = [];
      for (let i = 0; i < 20; i++) lines.push('[C:4]가나다라 [Am:4]마바사 [F:2]아자 [G7:2]차카');
      player.load({ chordpro: lines.join('\n'), timeSig: '4/4', bpm: 120, strumPatternId: 'basic44' }, { tuning: 'standard' });
      await player.play();
      player.tick();
      // 25ms 근처(렌더 퀀텀 128샘플 단위, 9~10퀀텀 번갈아)마다 suspend → tick → resume: 실제 Worker 타이머 흉내
      const q = 128 / sampleRate;
      let k = 0;
      for (let i = 0; ; i++) {
        k += i % 2 ? 10 : 9;
        const t = k * q;
        if (t > DUR) break;
        void ctx.suspend(t).then(() => { player.tick(); void ctx.resume(); });
      }
      const t0 = performance.now();
      const out = await ctx.startRendering();
      const renderMs = performance.now() - t0;
      const y = out.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < y.length; i++) peak = Math.max(peak, Math.abs(y[i]));

      // 스트로크 첫 음 = 앞 예약과 0.1초 넘게 떨어진 예약
      log.sort((a, b) => a.when - b.when);
      const firsts = log.filter((e, i) => i === 0 || e.when - log[i - 1].when > 0.1);
      // 온셋 검출(예약 시각을 모르는 방식): 2차 차분(고역) 크기가 앞 20ms 구간 최대의 1.5배를 처음 넘는 샘플.
      // 새로 튕긴 줄의 들뜸은 광대역이라 고역이 튀고, 울리고 있던 줄은 저역 위주라 바닥이 낮다.
      const W = Math.round(0.003 * sampleRate), PRE = Math.round(0.02 * sampleRate);
      const hf = (n: number) => Math.abs((y[n] ?? 0) - 2 * (y[n - 1] ?? 0) + (y[n - 2] ?? 0));
      const detect = (center: number): number | null => {
        const s0 = center - W;
        let base = 0;
        for (let n = s0 - PRE; n < s0; n++) base = Math.max(base, hf(n));
        const th = Math.max(1.5 * base, 1e-5);
        for (let n = s0; n <= center + W; n++) if (hf(n) > th) return n;
        return null;
      };
      const onsetErrMs: number[] = [];
      const controlErrMs: number[] = [];
      const refinedErrMs: number[] = [];
      const SHIFT = Math.round(0.0005 * sampleRate); // 대조군: 탐색 중심을 ±0.5ms 옮겨도 같은 온셋을 찾아야 함
      firsts.forEach((f, idx) => {
        const c = Math.round(f.when * sampleRate);
        const n0 = detect(c);
        onsetErrMs.push(n0 === null ? 99 : ((n0 - c) / sampleRate) * 1000);
        // 정밀화: 거친 온셋 n0(예약 시각과 무관) 주변 ±0.9ms에서 그 음 버퍼 첫 256샘플과 정규 상관 최대 위치
        // (±0.9ms는 가장 짧은 주기 C5 1.9ms의 절반 미만 → 한 주기 뒤에 잘못 맞는 일 없음)
        if (n0 !== null) {
          const tpl = f.buf.getChannelData(0).subarray(0, 256);
          const R = Math.floor(0.0009 * sampleRate);
          let best = n0, bv = -Infinity;
          for (let m = n0 - R; m <= n0 + R; m++) {
            let dot = 0, en = 0, tn = 0;
            for (let i = 0; i < 256; i++) { const v = y[m + i] ?? 0; dot += v * tpl[i]; en += v * v; tn += tpl[i] * tpl[i]; }
            const ncc = dot / Math.sqrt(en * tn + 1e-30);
            if (ncc > bv) { bv = ncc; best = m; }
          }
          refinedErrMs.push(((best - c) / sampleRate) * 1000);
        } else refinedErrMs.push(99);
        if (idx < 30) for (const sh of [-SHIFT, SHIFT]) {
          const n1 = detect(c + sh);
          controlErrMs.push(n1 === null || n0 === null ? 99 : ((n1 - n0) / sampleRate) * 1000);
        }
      });
      const st = player.getSnapshot().stats;
      return {
        late: st.late, dropped: st.dropped, scheduled: st.scheduled, maxLateMs: st.maxLateMs,
        strokes: firsts.map((f) => f.when), onsetErrMs, refinedErrMs, controlErrMs, renderMs, bankMs: player.renderInfo.ms, bankCount: player.renderInfo.count, peak,
      };
    }, sr);

    // 기대 스트로크 시각: 시작 지연 0.1초, basic44(0, 1, 1.5, 2.5, 3, 3.5박), 120BPM = 0.5초/박
    const offs = [0, 1, 1.5, 2.5, 3, 3.5];
    const expected: number[] = [];
    for (let bar = 0; ; bar++) {
      const t = 0.1 + bar * 2;
      if (t > 30) break;
      for (const o of offs) if (t + o * 0.5 < 30) expected.push(t + o * 0.5);
    }
    const n = Math.min(expected.length, r.strokes.length);
    let maxSched = 0;
    for (let i = 0; i < n; i++) maxSched = Math.max(maxSched, Math.abs(r.strokes[i] - expected[i]));
    const absErr = r.onsetErrMs.map(Math.abs);
    const maxOnset = Math.max(...absErr);
    const sorted = [...absErr].sort((a, b) => a - b);
    const refined = r.refinedErrMs.map(Math.abs);
    const maxRefined = Math.max(...refined);
    console.log(`[accomp-render] sr=${sr} 스트로크 ${r.strokes.length}개(기대 ${expected.length}), 예약-계산 최대 ${(maxSched * 1e6).toFixed(3)}μs, ` +
      `온셋 오차(고역 검출) p50 ${sorted[Math.floor(sorted.length / 2)].toFixed(4)}ms / 최대 ${maxOnset.toFixed(4)}ms, 정밀화(상관) 최대 ${maxRefined.toFixed(4)}ms, 늦은 예약 ${r.late}, 버림 ${r.dropped}, ` +
      `예약 음 ${r.scheduled}, 오프라인 렌더 ${r.renderMs.toFixed(0)}ms, 음원 사전 렌더 ${r.bankCount}개 ${r.bankMs.toFixed(1)}ms, 최대 진폭 ${r.peak.toFixed(3)}`);
    // 검출기 대조군: 탐색 중심을 ±0.5ms 옮겨도 같은 샘플을 찾는다 → 검출 결과가 예약 시각에 끌려가지 않는다는 증거
    for (const c of r.controlErrMs) expect(c).toBe(0);
    console.log(`[accomp-render] 대조군(탐색 중심 ±0.5ms) ${r.controlErrMs.length}회 검출 위치 차이 최대 ${Math.max(...r.controlErrMs.map(Math.abs)).toFixed(4)}ms`);
    expect(r.strokes.length).toBeGreaterThanOrEqual(expected.length - 1);
    expect(maxSched).toBeLessThanOrEqual(1e-6);
    expect(maxOnset).toBeLessThanOrEqual(1);
    expect(maxRefined).toBeLessThanOrEqual(1);
    expect(r.late).toBe(0);
    expect(r.dropped).toBe(0);
    expect(r.peak).toBeLessThan(1);
    expect(external).toEqual([]);
  });
}
