// @vitest-environment jsdom
// P4-3 재생 바(PlaybackBar) 렌더·조작: 가짜 AudioContext를 넣은 실제 AccompPlayer와 함께
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { PlaybackBar } from '../../src/ui/accomp/PlaybackBar.tsx';
import { AccompPlayer, type PositionInfo } from '../../src/accomp/player.ts';
import type { PlatformLike } from '../../src/accomp/platform.ts';
import type { Song } from '../../src/store/types.ts';

class P { value = 1; setValueAtTime() { return this; } setTargetAtTime() { return this; } }
class N { connect<T>(n: T) { return n; } disconnect() {} }
class G extends N { gain = new P(); }
class B { d: Float32Array; constructor(_c: number, public length: number, public sampleRate: number) { this.d = new Float32Array(length); } get duration() { return this.length / this.sampleRate; } getChannelData() { return this.d; } }
class S extends N { buffer: B | null = null; start() {} stop() {} }
class Ctx {
  currentTime = 0; sampleRate = 48000; state = 'suspended'; destination = new N();
  ls: (() => void)[] = [];
  createBuffer(c: number, n: number, sr: number) { return new B(c, n, sr); }
  createBufferSource() { return new S(); }
  createGain() { return new G(); }
  resume() { this.state = 'running'; this.ls.forEach((f) => f()); return Promise.resolve(); }
  addEventListener(_t: string, f: () => void) { this.ls.push(f); }
  removeEventListener() {}
  close() { return Promise.resolve(); }
}

let vis: ((h: boolean) => void) | null = null;
const platform = (support: boolean): PlatformLike => ({
  hasWakeLock: support, hasAudioSession: support,
  requestWakeLock: async () => (support ? { release: async () => {} } : null),
  setAudioSessionType() {}, isHidden: () => false,
  onVisibility(cb) { vis = cb; return () => {}; },
});

const song = (melody: boolean): Song => ({
  id: 's1', title: '가짜 시험곡', origin: { kind: melody ? 'builtin' : 'import' },
  chordpro: '[C:4]가나 [Am:4]다라\n[F:4]마바 [G7:4]사아',
  meta: { timeSig: '4/4', bpm: 80, strumPatternId: 'basic44' },
  melody: melody ? [{ beat: 0, midi: 72, dur: 1 }] : undefined,
  view: { transpose: 0, easy: false }, updatedAt: 0,
});

let root: HTMLDivElement, ctx: Ctx, timerCb: (() => void) | null;
const q = (sel: string) => root.querySelector(sel) as HTMLElement | null;
const byLabel = (l: string) => root.querySelector(`[aria-label="${l}"]`) as HTMLButtonElement | null;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

async function mount(opts: { melody?: boolean; support?: boolean; onPosition?: (p: PositionInfo) => void } = {}) {
  ctx = new Ctx();
  timerCb = null;
  const player = new AccompPlayer({
    context: () => ctx as unknown as BaseAudioContext,
    timer: { start(cb) { timerCb = cb; cb(); }, stop() { timerCb = null; } },
    platform: platform(opts.support ?? true),
  });
  const s = song(opts.melody ?? true);
  await act(() => { render(h(PlaybackBar, {
    song: s, chordpro: s.chordpro, bpm: s.meta.bpm, timeSig: s.meta.timeSig, strumPatternId: s.meta.strumPatternId,
    settings: { tuning: 'standard', a4: 440, hand: 'right' }, player, onPosition: opts.onPosition,
  }), root); });
  return player;
}

beforeEach(() => { root = document.createElement('div'); document.body.appendChild(root); });
afterEach(() => { render(null, root); root.remove(); });

describe('PlaybackBar 접힘', () => {
  it('재생 버튼·현재/다음 코드·BPM·마디·처음부터·펼치기', async () => {
    await mount();
    expect(byLabel('재생')).not.toBeNull();
    expect(q('[data-testid=pb-chord]')!.textContent).toBe('C');
    expect(q('[data-testid=pb-next]')!.textContent).toContain('Am');
    expect(q('[data-testid=pb-sub]')!.textContent).toContain('80 BPM, 마디 1/4');
    expect(byLabel('처음부터')).not.toBeNull();
    expect(byLabel('펼치기')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('재생 누르면 일시정지 버튼·"재생 중" 글자·화면 켜둠 표시, 위치 콜백', async () => {
    const pos: PositionInfo[] = [];
    await mount({ onPosition: (p) => pos.push(p) });
    await act(async () => { byLabel('재생')!.click(); });
    await flush();
    expect(byLabel('일시정지')).not.toBeNull();
    expect(q('[data-testid=playback-bar]')!.getAttribute('data-status')).toBe('playing');
    expect(q('[data-testid=pb-sub]')!.textContent).toContain('재생 중');
    expect(q('[data-testid=pb-wake]')!.textContent).toBe('화면 켜둠');
    await act(async () => { ctx.currentTime = 0.6; timerCb?.(); });
    expect(pos[0]).toMatchObject({ bar: 1, beat: 1, chord: 'C', nextChord: 'Am' });
    expect(q('[data-testid=pb-sub]')!.textContent).toContain('마디 1/4');
  });

  it("화면 잠금 뒤 복귀 → '탭하여 이어서 재생' 버튼(아이콘+글자), 누르면 재생", async () => {
    await mount();
    await act(async () => { byLabel('재생')!.click(); });
    await act(async () => { ctx.currentTime = 1; timerCb?.(); vis?.(true); });
    await act(async () => { vis?.(false); });
    const btn = q('[data-testid=pb-resume]')!;
    expect(btn.textContent).toContain('탭하여 이어서 재생');
    expect(btn.querySelector('svg')).not.toBeNull();
    await act(async () => { btn.click(); });
    expect(q('[data-testid=playback-bar]')!.getAttribute('data-status')).toBe('playing');
  });
});

describe('PlaybackBar 펼침', () => {
  it('템포 스테퍼 5단위·슬라이더 40~200·패턴 선택·멜로디 스위치', async () => {
    const player = await mount();
    await act(async () => { byLabel('펼치기')!.click(); });
    expect(q('[data-testid=pb-sheet]')).not.toBeNull();
    expect(q('[data-testid=pb-tempo]')!.textContent).toBe('80');
    await act(async () => { byLabel('5 빠르게')!.click(); });
    expect(q('[data-testid=pb-tempo]')!.textContent).toBe('85');
    await act(async () => { byLabel('5 느리게')!.click(); byLabel('5 느리게')!.click(); });
    expect(player.getSnapshot().bpm).toBe(75);
    const slider = q('[data-testid=pb-slider]') as HTMLInputElement;
    expect([slider.min, slider.max, slider.type]).toEqual(['40', '200', 'range']);
    await act(async () => { slider.value = '173'; slider.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(player.getSnapshot().bpm).toBe(173);
    const radios = [...root.querySelectorAll('[data-testid=pb-patterns] [role=radio]')] as HTMLElement[];
    expect(radios.length).toBe(3); // 4/4 패턴 3종
    expect(radios.find((r) => r.getAttribute('aria-checked') === 'true')!.textContent).toContain('↓ ↓↑ ↑↓↑');
    await act(async () => { radios[0].click(); });
    expect(player.getSnapshot().patternId).toBe('down44');
    const sw = q('[data-testid=pb-melody]') as HTMLButtonElement;
    expect(sw.getAttribute('role')).toBe('switch');
    expect(sw.getAttribute('aria-checked')).toBe('true');
    await act(async () => { sw.click(); });
    expect(player.getSnapshot().melody).toBe(false);
    expect(byLabel('한 마디 앞으로')).not.toBeNull();
    expect(byLabel('한 마디 뒤로')).not.toBeNull();
    expect(q('[data-testid=pb-sheet] svg.dg')).not.toBeNull(); // 운지 그림
  });

  it('멜로디 없는 곡: 스위치 비활성 + "멜로디 정보가 없는 곡입니다"', async () => {
    await mount({ melody: false });
    await act(async () => { byLabel('펼치기')!.click(); });
    const sw = q('[data-testid=pb-melody]') as HTMLButtonElement;
    expect(sw.disabled).toBe(true);
    expect(q('[data-testid=pb-sheet]')!.textContent).toContain('멜로디 정보가 없는 곡입니다');
  });

  it('미지원 기기 안내 문구 표시', async () => {
    await mount({ support: false });
    await act(async () => { byLabel('펼치기')!.click(); });
    const notes = q('[data-testid=pb-notices]')!;
    expect(notes.textContent).toContain('화면 꺼짐 방지');
    expect(notes.textContent).toContain('무음');
  });

  it('모든 버튼에 이름(글자 또는 aria-label)이 있다', async () => {
    await mount();
    await act(async () => { byLabel('펼치기')!.click(); });
    for (const b of root.querySelectorAll('button')) {
      expect((b.getAttribute('aria-label') ?? b.textContent ?? '').trim().length, b.outerHTML).toBeGreaterThan(0);
    }
  });
});
