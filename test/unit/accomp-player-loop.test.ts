// 4차 U4 구간 반복: 재생기(가짜 AudioContext·타이머) — 구간 지정·일시정지 위치·처음부터·해제
import { describe, it, expect, beforeEach } from 'vitest';
import { AccompPlayer, type AccompSong } from '../../src/accomp/player.ts';
import type { PlatformLike } from '../../src/accomp/platform.ts';
import type { TimerLike } from '../../src/accomp/timer.ts';


// ---------- 가짜들 ----------
class FakeParam {
  value = 1;
  calls: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) { this.calls.push(['set', v, t]); return this; }
  setTargetAtTime(v: number, t: number) { this.calls.push(['target', v, t]); return this; }
  linearRampToValueAtTime(v: number, t: number) { this.calls.push(['ramp', v, t]); return this; }
  cancelScheduledValues(t: number) { this.calls.push(['cancel', 0, t]); return this; }
}
class FakeNode { connect<T>(n: T) { return n; } disconnect() {} }
class FakeGain extends FakeNode { gain = new FakeParam(); }
class FakeBuffer {
  data: Float32Array;
  constructor(public numberOfChannels: number, public length: number, public sampleRate: number) { this.data = new Float32Array(length); }
  get duration() { return this.length / this.sampleRate; }
  getChannelData() { return this.data; }
  copyToChannel(d: Float32Array) { this.data.set(d); }
}
interface StartRec { when: number; at: number; src: FakeSource }
class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  stopAt: number | null = null;
  out: FakeGain | null = null;
  onended: (() => void) | null = null;
  constructor(private ctx: FakeCtx) { super(); }
  override connect<T>(n: T) { if (n instanceof FakeGain) this.out = n; return n; }
  started = false;
  // 실제 Web Audio 규칙 흉내: start 전 stop, start 두 번은 InvalidStateError (재작업: 이 검사가 없어 멜로디 버그를 놓쳤음)
  start(when = 0) {
    if (this.started) throw new DOMException('start twice', 'InvalidStateError');
    this.started = true;
    this.ctx.starts.push({ when, at: this.ctx.currentTime, src: this });
  }
  stop(when = 0) {
    if (!this.started) throw new DOMException('stop before start', 'InvalidStateError');
    if (when < 0 || !Number.isFinite(when)) throw new RangeError('bad when');
    this.stopAt = when;
  }
}
class FakeCtx {
  currentTime = 0;
  sampleRate = 48000;
  state: string = 'suspended';
  destination = new FakeNode();
  starts: StartRec[] = [];
  resumes = 0;
  private ls: (() => void)[] = [];
  createBuffer(c: number, n: number, sr: number) { return new FakeBuffer(c, n, sr); }
  createBufferSource() { return new FakeSource(this); }
  createGain() { return new FakeGain(); }
  resume() { this.resumes++; this.setState('running'); return Promise.resolve(); }
  addEventListener(_t: string, fn: () => void) { this.ls.push(fn); }
  removeEventListener() {}
  setState(s: string) { this.state = s; for (const f of this.ls) f(); }
}
class ManualTimer implements TimerLike {
  cb: (() => void) | null = null;
  running = false;
  start(cb: () => void) { this.cb = cb; this.running = true; cb(); }
  stop() { this.running = false; }
}
function fakePlatform(support = true) {
  const log: string[] = [];
  let vis: ((h: boolean) => void) | null = null;
  const p: PlatformLike & { log: string[]; fireVisibility(h: boolean): void } = {
    hasWakeLock: support,
    hasAudioSession: support,
    log,
    async requestWakeLock() { log.push('wake:req'); return support ? { release: async () => { log.push('wake:rel'); } } : null; },
    setAudioSessionType(t) { log.push(`session:${t}`); },
    isHidden: () => false,
    onVisibility(cb) { vis = cb; return () => { vis = null; }; },
    fireVisibility(h) { vis?.(h); },
  };
  return p;
}
// 마디: 1 C, 2 Am, 3 F, 4 G7, 5 C, 6 Dm (120 BPM, 한 박 0.5초)
const SONG: AccompSong = { chordpro: '{title: 가짜 구간곡}\n[C:4]가 [Am:4]나\n[F:4]다 [G7:4]라\n[C:4]마 [Dm:4]바\n', timeSig: '4/4', bpm: 120, strumPatternId: 'basic44' };

let ctx: FakeCtx, timer: ManualTimer, player: AccompPlayer;
function advance(sec: number, step = 0.025) {
  const end = ctx.currentTime + sec;
  while (ctx.currentTime < end - 1e-9) { ctx.currentTime += step; if (timer.running) timer.cb?.(); }
}
beforeEach(() => {
  ctx = new FakeCtx();
  timer = new ManualTimer();
  player = new AccompPlayer({ context: () => ctx as unknown as BaseAudioContext, timer, platform: fakePlatform() });
  player.load(SONG, { tuning: 'standard' });
});

describe('U4 재생기 구간 반복', () => {
  it('구간 지정 후 재생: 구간 첫 마디부터 끝없이 반복, 스냅숏에 구간 표시, 늦은 예약 0', async () => {
    player.setLoop([2, 3]); // 0부터: 3~4마디
    expect(player.getSnapshot().loop).toEqual([3, 4]);
    expect(player.getSnapshot().bar).toBe(3);
    const got: string[] = [];
    player.onPosition((p) => got.push(`${p.bar}.${p.beat}`));
    await player.play();
    advance(20); // 40박 = 구간 8박 × 5
    expect(player.getSnapshot().status).toBe('playing');
    expect(got.filter((g) => g === '3.1').length).toBeGreaterThanOrEqual(5);
    expect(new Set(got.map((g) => g.split('.')[0]))).toEqual(new Set(['3', '4']));
    expect(player.getSnapshot().stats.late).toBe(0);
    // 스트로크 시작 시각이 0.25초(8분음) 격자 위(구간 경계 포함)
    const t0 = 0.1;
    // (줄 간격: 120 BPM 14ms × 최대 3 = 42ms 안)
    for (const s of ctx.starts) { const off = (s.when - t0) - Math.floor((s.when - t0) / 0.25 + 1e-9) * 0.25; expect(off).toBeLessThan(0.042 + 1e-6); }
  });

  it('일시정지 → 다시 재생은 구간 안의 멈춘 박부터(펼친 누적 위치가 아님)', async () => {
    player.setLoop([2, 3]);
    await player.play();
    advance(0.1 + 8 * 0.5 + 5 * 0.5 + 0.01); // 두 번째 바퀴 6번째 박(4마디 2박)
    player.pause();
    const s = player.getSnapshot();
    expect(s.bar).toBe(4);
    const got: string[] = [];
    player.onPosition((p) => got.push(`${p.bar}.${p.beat}`));
    await player.play();
    advance(1.2);
    expect(got[0]).toBe('4.2');
  });

  it('처음부터 = 구간 첫 마디, 마디 이동은 구간 안에서만', async () => {
    player.setLoop([1, 2]);
    player.moveBar(5);
    expect(player.getSnapshot().bar).toBe(2); // 구간 밖 → 구간 첫 마디
    player.seekBar(2);
    expect(player.getSnapshot().bar).toBe(3);
    player.restart();
    expect(player.getSnapshot().bar).toBe(2);
  });

  it('재생 중 구간 밖 구간 지정 → 그 구간 첫 마디로 옮겨 이어서 재생, 해제하면 곡 끝까지', async () => {
    await player.play();
    advance(1);
    const got: string[] = [];
    player.onPosition((p) => got.push(`${p.bar}.${p.beat}`));
    player.setLoop([4, 5]);
    advance(9);
    expect(got[0]).toBe('5.1');
    expect(got.filter((g) => g === '5.1').length).toBe(3);
    player.setLoop(null);
    expect(player.getSnapshot().loop).toBeNull();
    advance(10);
    expect(player.getSnapshot().status).toBe('ended');
  });

  it('곡을 다시 불러와도(조옮김) 구간 유지', async () => {
    player.setLoop([1, 1]);
    player.load({ ...SONG, chordpro: SONG.chordpro.replace('[Am:4]', '[Bm:4]') }, { tuning: 'standard' });
    expect(player.getSnapshot().loop).toEqual([2, 2]);
    const got: (string | null)[] = [];
    player.onPosition((p) => got.push(p.chord));
    await player.play();
    advance(6);
    expect(new Set(got)).toEqual(new Set(['Bm']));
  });

  it('품질검수 하9: 구간 끝 박이 들리는 중 구간 지정 → 그 박은 끝까지, 경계 뒤 이미 예약한 음은 취소, 다음 박은 구간 첫 마디', async () => {
    // 120 BPM, 첫 박 0.1초: 2마디 4박 = 3.6~4.1초
    await player.play();
    advance(4.08);
    const got: string[] = [];
    player.onPosition((p) => got.push(`${p.bar}.${p.beat}@${p.time.toFixed(3)}`));
    const cut = 4.1;
    const stopBefore = new Map(ctx.starts.map((s) => [s, s.src.stopAt]));
    player.setLoop([0, 1]);
    // 경계(4.1초) 이후로 예약됐던 음은 모두 멈춤 지정(시작 전 취소)
    for (const s of ctx.starts) if (s.when >= cut - 1e-9 && s.at < 4.081) expect(s.src.stopAt).not.toBeNull();
    // 듣던 박(3.6초 시작)의 음은 취소하지 않음
    for (const s of ctx.starts) if (s.when < cut - 1e-6) expect(s.src.stopAt).toBe(stopBefore.get(s));
    advance(1.2);
    expect(got[0]).toBe('1.1@4.100');
    expect(player.getSnapshot().stats.late).toBe(0);
  });
});

