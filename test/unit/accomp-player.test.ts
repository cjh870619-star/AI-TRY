// P4-3·P4-4 재생기: 가짜 AudioContext·가짜 타이머·가짜 플랫폼으로 실제 player 경로 확인
import { describe, it, expect, beforeEach } from 'vitest';
import { AccompPlayer, type AccompSong } from '../../src/accomp/player.ts';
import type { PlatformLike } from '../../src/accomp/platform.ts';
import type { TimerLike } from '../../src/accomp/timer.ts';
import { strokeSpreadMs } from '../../src/accomp/patterns.ts';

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

const SONG: AccompSong = {
  chordpro: '{title: 가짜 시험곡}\n[C:4]가나 [Am:4]다라\n[F:4]마바 [G7:4]사아\n'.repeat(20),
  timeSig: '4/4', bpm: 120, strumPatternId: 'basic44',
  melody: [{ beat: 0, midi: 72, dur: 1 }, { beat: 1, midi: 74, dur: 1 }],
};

let ctx: FakeCtx, timer: ManualTimer, plat: ReturnType<typeof fakePlatform>, player: AccompPlayer;
function advance(sec: number, step = 0.025) {
  const end = ctx.currentTime + sec;
  while (ctx.currentTime < end - 1e-9) { ctx.currentTime += step; if (timer.running) timer.cb?.(); }
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  ctx = new FakeCtx();
  timer = new ManualTimer();
  plat = fakePlatform();
  player = new AccompPlayer({ context: () => ctx as unknown as BaseAudioContext, timer, platform: plat });
  player.load(SONG, { tuning: 'standard' });
});

describe('P4-3 재생기', () => {
  it('재생: audioSession=playback → resume → 예약 시작 → Wake Lock, 30초 늦은 예약 0', async () => {
    await player.play();
    await flush();
    expect(plat.log.slice(0, 2)).toEqual(['session:playback', 'wake:req']);
    expect(ctx.resumes).toBe(1);
    expect(player.getSnapshot().status).toBe('playing');
    advance(30);
    const late = ctx.starts.filter((s) => s.when < s.at);
    expect(late.length).toBe(0);
    expect(player.getSnapshot().stats.late).toBe(0);
    // 첫 스트로크 = 시작 지연 0.1초, island 패턴 박 위치, 줄 간격
    const t0 = ctx.starts[0].when;
    expect(t0).toBeCloseTo(0.1, 9);
    const sp = strokeSpreadMs(120) / 1000;
    expect(ctx.starts.slice(0, 4).map((s) => +(s.when - t0).toFixed(9))).toEqual([0, sp, 2 * sp, 3 * sp].map((x) => +x.toFixed(9)));
    // 모든 예약은 now + 0.12 + 줄 간격 이내(너무 일찍 몰아서 예약하지 않음)
    for (const s of ctx.starts) expect(s.when - s.at).toBeLessThanOrEqual(0.12 + 3 * sp + 1e-9);
    console.log(`[accomp-player] 가짜 시계 30초: 음 예약 ${ctx.starts.length}개, 늦은 예약 ${late.length}`);
  });

  it('위치 콜백: 박마다 {bar, beat, chord, nextChord}, 시각이 된 뒤에 호출', async () => {
    const got: string[] = [];
    player.onPosition((p) => { got.push(`${p.bar}.${p.beat} ${p.chord}>${p.nextChord}`); expect(ctx.currentTime).toBeGreaterThanOrEqual(p.time - 1e-9); });
    await player.play();
    advance(4.2); // 120BPM: 0.1 + 8박 = 4.1초
    expect(got.slice(0, 9)).toEqual(['1.1 C>Am', '1.2 C>Am', '1.3 C>Am', '1.4 C>Am', '2.1 Am>F', '2.2 Am>F', '2.3 Am>F', '2.4 Am>F', '3.1 F>G7']);
  });

  it('일시정지 → 아직 안 울린 음 취소, 다시 재생은 멈춘 박부터', async () => {
    await player.play();
    advance(1.0); // 0.1 + 1.8박
    const before = ctx.starts.length;
    player.pause();
    expect(player.getSnapshot().status).toBe('paused');
    expect(timer.running).toBe(false);
    const future = ctx.starts.filter((s) => s.when > ctx.currentTime);
    for (const s of future) expect(s.src.stopAt).not.toBeNull();
    expect(plat.log).toContain('wake:rel');
    advance(2);
    expect(ctx.starts.length).toBe(before);
    const positions: number[] = [];
    player.onPosition((p) => positions.push(p.beat));
    await player.play();
    advance(0.3);
    expect(positions[0]).toBe(2); // 1.8박에서 멈춤 → 2번째 박(인덱스 1)부터
  });

  it('템포 변경: 표시 숫자는 즉시, 소리는 다음 박부터', async () => {
    await player.play();
    advance(1.0);
    player.setTempo(60);
    expect(player.getSnapshot().bpm).toBe(60);
    const beats: { b: number; t: number }[] = [];
    player.onPosition((p) => beats.push({ b: (p.bar - 1) * 4 + p.beat - 1, t: p.time }));
    advance(6);
    // 1.0초에 이미 1.12초(2.04박)까지 예약됨 → 아직 예약 안 된 첫 박 = 3박. 3박까지 120BPM(0.1+0.5n), 그 뒤 60BPM
    const at = (n: number) => beats.find((x) => x.b === n)!.t;
    expect(at(2)).toBeCloseTo(1.1, 9);
    expect(at(3)).toBeCloseTo(1.6, 9);
    expect(at(4)).toBeCloseTo(2.6, 9);
    expect(at(5)).toBeCloseTo(3.6, 9);
  });

  it('5BPM 스테퍼·40~200 제한, 패턴·멜로디 설정, 마디 이동', async () => {
    player.setTempo(198);
    expect(player.getSnapshot().bpm).toBe(198);
    player.stepTempo(+1);
    expect(player.getSnapshot().bpm).toBe(200);
    player.stepTempo(-1);
    expect(player.getSnapshot().bpm).toBe(195);
    player.setTempo(10);
    expect(player.getSnapshot().bpm).toBe(40);
    player.setPattern('du44');
    expect(player.getSnapshot().patternId).toBe('du44');
    expect(player.getSnapshot().hasMelody).toBe(true);
    player.setMelody(true);
    player.setTempo(120);
    const pos: string[] = [];
    player.onPosition((p) => pos.push(`${p.bar}.${p.beat}`));
    player.seekBar(4);
    await player.play();
    advance(0.15);
    expect(pos[0]).toBe('5.1');
    player.moveBar(+1);
    advance(0.15);
    expect(pos[pos.length - 1]).toBe('6.1');
    player.restart();
    advance(0.15);
    expect(pos[pos.length - 1]).toBe('1.1');
  });

  it('멜로디 켬: 곡 melody 음이 예약됨(0.1초에 스트로크 첫 줄 + 멜로디 = 2개), 끔이면 스트로크만', async () => {
    expect(player.getSnapshot().melody).toBe(true); // melody 있는 곡은 기본 켬
    await player.play();
    advance(1);
    expect(ctx.starts.filter((s) => Math.abs(s.when - 0.1) < 1e-9).length).toBe(2);
    // 멜로디 음은 길이(1박 = 0.5초) 뒤에 멈추도록 stop이 예약돼 있어야 한다(start 뒤에)
    const mel = ctx.starts.filter((s) => Math.abs(s.when - 0.1) < 1e-9 && s.src.stopAt !== null && Math.abs(s.src.stopAt - 0.8) < 1e-9);
    expect(mel.length).toBe(1);
    expect(ctx.starts.filter((s) => Math.abs(s.when - 0.6) < 1e-9).length).toBe(2);
    player.pause();
    ctx.starts = [];
    player.restart();
    player.setMelody(false);
    await player.play();
    advance(1);
    const t0 = ctx.starts[0].when;
    expect(ctx.starts.filter((s) => Math.abs(s.when - t0) < 1e-9).length).toBe(1);
  });

  it('카운트인 클릭 API: AudioContext 시각을 돌려주고 그 시각에 클릭 예약', async () => {
    ctx.currentTime = 3;
    const r = await player.countIn({ bpm: 90, beats: 4 });
    expect(r.clickTimes.length).toBe(4);
    r.clickTimes.forEach((t, i) => expect(t).toBeCloseTo(3.1 + (i * 60) / 90, 12));
    expect(ctx.starts.map((s) => s.when)).toEqual(r.clickTimes);
    const r2 = await player.countIn({ bpm: 60, beats: 3, startAt: 10 });
    expect(r2.clickTimes).toEqual([10, 11, 12]);
  });

  it('곡 끝 → ended, 처음부터 다시 재생 가능', async () => {
    player.load({ ...SONG, chordpro: '[C:4]가' }, { tuning: 'standard' });
    await player.play();
    advance(2.5);
    expect(player.getSnapshot().status).toBe('ended');
    expect(timer.running).toBe(false);
    await player.play();
    expect(player.getSnapshot().status).toBe('playing');
  });
});

describe('재작업: 패턴 id가 비었거나 박자와 안 맞으면 박자 기본 패턴', () => {
  const cases: [string, '4/4' | '3/4' | '6/8', string | undefined, string][] = [
    ['빈 문자열 4/4', '4/4', '', 'basic44'],
    ['없음 3/4', '3/4', undefined, 'waltz34'],
    ['빈 문자열 6/8', '6/8', '', 'six8'],
    ['6/8 곡에 4/4 패턴 id(C팀 builtinToSong이 6/8에 basic44를 넣는 경우)', '6/8', 'basic44', 'six8'],
    ['3/4 곡에 모르는 id', '3/4', 'zzz', 'waltz34'],
  ];
  for (const [name, ts, id, want] of cases) {
    it(name, async () => {
      player.load({ chordpro: '[C:12]가', timeSig: ts, bpm: 120, strumPatternId: id }, { tuning: 'standard' });
      expect(player.getSnapshot().patternId).toBe(want);
      await player.play();
      advance(0.5);
      expect(ctx.starts.length).toBeGreaterThan(0); // 스트로크가 실제로 예약됨
    });
  }
});

describe('P4-4 중단·복귀(가짜 AudioContext)', () => {
  it('화면 숨김 → interrupted(탭하여 이어서 재생), 돌아와도 자동 재생 안 함, 탭하면 그 박부터', async () => {
    await player.play();
    advance(2.0); // 0.1 + 3.8박
    plat.fireVisibility(true);
    expect(player.getSnapshot().status).toBe('interrupted');
    expect(timer.running).toBe(false);
    for (const s of ctx.starts.filter((x) => x.when > ctx.currentTime)) expect(s.src.stopAt).not.toBeNull();
    plat.fireVisibility(false);
    expect(player.getSnapshot().status).toBe('interrupted');
    const pos: string[] = [];
    player.onPosition((p) => pos.push(`${p.bar}.${p.beat}`));
    await player.resumeTap();
    advance(0.2);
    expect(player.getSnapshot().status).toBe('playing');
    expect(pos[0]).toBe('1.4');
  });

  it("AudioContext 'interrupted'(전화) → 중단, resume 실패하면 중단 유지", async () => {
    await player.play();
    advance(1);
    ctx.setState('interrupted');
    expect(player.getSnapshot().status).toBe('interrupted');
    ctx.resume = () => Promise.reject(new Error('interrupted'));
    ctx.state = 'interrupted';
    await player.resumeTap();
    await flush();
    expect(player.getSnapshot().status).toBe('interrupted');
  });

  it('미지원 기기: 안내 문구 2개, Wake Lock 요청 안 함', async () => {
    const p2 = fakePlatform(false);
    const pl = new AccompPlayer({ context: () => ctx as unknown as BaseAudioContext, timer, platform: p2 });
    pl.load(SONG, { tuning: 'standard' });
    const snap = pl.getSnapshot();
    expect(snap.capabilities).toEqual({ wakeLock: false, audioSession: false });
    expect(snap.notices.length).toBe(2);
    await pl.play();
    expect(p2.log).not.toContain('wake:req');
  });

  it('상태 알림 구독: 상태가 바뀔 때마다 스냅숏', async () => {
    const seen: string[] = [];
    player.subscribe((s) => { if (seen[seen.length - 1] !== s.status) seen.push(s.status); });
    await player.play();
    advance(0.5);
    player.pause();
    expect(seen).toEqual(['idle', 'playing', 'paused']);
  });
});
