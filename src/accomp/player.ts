/**
 * P4-3 반주 재생기 — Web Audio 직접 사용(외부 라이브러리 없음).
 *
 * 구조: 타이머(Worker 25ms) → scheduleWindow(now, 0.12초) → AudioBufferSourceNode.start(when)
 *       음원은 synth.renderPluck로 미리 만든 버퍼(NoteBank). 재생 중 합성 계산 없음.
 * 화면 연결: subscribe(스냅숏), onPosition(박마다 {bar, beat, chord, nextChord}).
 * 연습 평가 재사용: countIn({bpm, beats}) → 클릭 시각(AudioContext 시간) 배열.
 *
 * AudioContext는 첫 play()/countIn() 호출(사용자 탭 안) 때 만든다(iOS 자동 재생 제한).
 * 테스트·오프라인 렌더는 options.context로 가짜 또는 OfflineAudioContext를 넣는다.
 */
import { renderPluck, renderClick } from './synth.ts';
import { buildArrangement, nextChordAfter, slotIndexAt, type Arrangement } from './arrangement.ts';
import {
  createScheduler, loopTicks, scheduleWindow, seekTick, setLoop as schedSetLoop, setMelody as schedSetMelody, setPattern as schedSetPattern,
  setTempo as schedSetTempo, songTickAt, type AccompEvent, type BeatEvent, type SchedulerState,
} from './scheduler.ts';
import { PPQ, TEMPO_STEP, clampTempo, getPattern, type TimeSig } from './patterns.ts';
import { transition, type CtxState, type LcAction, type LcEvent, type LcState } from './lifecycle.ts';
import { browserPlatform, capabilityNotices, type PlatformLike, type WakeLockSentinelLike } from './platform.ts';
import { createWorkerTimer, type TimerLike } from './timer.ts';
import { bestShape, shapeMidi, type Tuning } from '../music/shapes.ts';

export interface AccompSong {
  /** 화면에 보이는 그대로의 ChordPro(조옮김·쉬운 코드 반영 후). `[C:4]` 박 정보 사용 */
  chordpro: string;
  timeSig: TimeSig;
  bpm: number;
  strumPatternId?: string;
  melody?: { beat: number; midi: number; dur: number }[];
}

export interface PositionInfo {
  /** 1부터. 카운트인 중 0 */
  bar: number;
  /** 1부터 */
  beat: number;
  barCount: number;
  chord: string | null;
  nextChord: string | null;
  /** Arrangement.slots 인덱스(-1 = 없음) */
  slotIndex: number;
  /** ChordPro 문서 lines 인덱스(악보 화면의 현재 줄 강조용, -1 = 없음) */
  lineIndex: number;
  countIn: boolean;
  /** 이 박의 AudioContext 시각 */
  time: number;
}

export interface PlayerStats {
  /** 예약한 음(줄·멜로디·클릭) 수 */
  scheduled: number;
  /** 예약 시각 < currentTime 인 예약 수 */
  late: number;
  /** 30ms 넘게 늦어 버린 음 수 */
  dropped: number;
  maxLateMs: number;
}

export interface PlayerSnapshot {
  status: LcState;
  bpm: number;
  patternId: string;
  melody: boolean;
  hasMelody: boolean;
  bar: number;
  beat: number;
  barCount: number;
  chord: string | null;
  nextChord: string | null;
  wakeLockActive: boolean;
  capabilities: { wakeLock: boolean; audioSession: boolean };
  notices: string[];
  stats: PlayerStats;
  /** 구간 반복 [시작 마디, 끝 마디](1부터, 끝 포함). null = 곡 전체 */
  loop: [number, number] | null;
}

export interface PlayerOptions {
  context?: BaseAudioContext | (() => BaseAudioContext);
  timer?: TimerLike;
  platform?: PlatformLike;
  /** 예약 앞당김(초), 기본 0.12 */
  lookahead?: number;
  /** 타이머 간격(ms), 기본 25 */
  interval?: number;
  /** 재생 버튼 → 첫 소리 지연(초), 기본 0.1 */
  startDelay?: number;
  /** 전체 음량, 기본 0.35 */
  masterGain?: number;
}

type Layer = 'hard' | 'soft';
const SOFT_VELOCITY = 0.55;
const LATE_DROP_S = 0.03;

/** MIDI × 세기 층별 AudioBuffer 저장소(필요한 음만 렌더) */
export class NoteBank {
  private map = new Map<string, AudioBuffer>();
  private clicks: [AudioBuffer, AudioBuffer] | null = null;
  /** 마지막 ensure()의 렌더 시간(ms)과 개수 */
  lastRender = { ms: 0, count: 0 };
  constructor(private ctx: BaseAudioContext) {}

  private make(data: Float32Array): AudioBuffer {
    const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
    b.getChannelData(0).set(data);
    return b;
  }

  ensure(midis: Iterable<number>): void {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let count = 0;
    for (const m of midis) {
      for (const layer of ['hard', 'soft'] as Layer[]) {
        const k = `${m}:${layer}`;
        if (this.map.has(k)) continue;
        this.map.set(k, this.make(renderPluck(m, this.ctx.sampleRate, { velocity: layer === 'hard' ? 1 : SOFT_VELOCITY })));
        count++;
      }
    }
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (count) this.lastRender = { ms: t1 - t0, count };
  }

  get(midi: number, layer: Layer): AudioBuffer {
    const k = `${midi}:${layer}`;
    let b = this.map.get(k);
    if (!b) { this.ensure([midi]); b = this.map.get(k)!; }
    return b;
  }

  click(accent: boolean): AudioBuffer {
    if (!this.clicks) this.clicks = [this.make(renderClick(this.ctx.sampleRate, false)), this.make(renderClick(this.ctx.sampleRate, true))];
    return this.clicks[accent ? 1 : 0];
  }
}

interface Voice { src: AudioBufferSourceNode; gain: GainNode; start: number; end: number; string: number }

export class AccompPlayer {
  private opts: Required<Omit<PlayerOptions, 'context' | 'timer' | 'platform'>>;
  private ctxFactory: () => BaseAudioContext;
  private ctx: BaseAudioContext | null = null;
  private offline = false;
  private master: GainNode | null = null;
  private bank: NoteBank | null = null;
  private timer: TimerLike;
  private platform: PlatformLike;
  private unVis: (() => void) | null = null;
  private wake: WakeLockSentinelLike | null = null;

  private song: AccompSong | null = null;
  private tuning: Tuning = 'standard';
  private arr: Arrangement | null = null;
  private sched: SchedulerState | null = null;
  private status: LcState = 'idle';
  private bpm = 100;
  private patternId = 'basic44';
  private melodyOn = false;
  private resumeTick = 0;
  /** 구간 반복(마디, 0부터, 끝 포함) */
  private loop: [number, number] | null = null;
  private voices: Voice[] = [];
  private lastByString: (Voice | null)[] = [null, null, null, null];
  private posQueue: (BeatEvent | { type: 'end'; time: number })[] = [];
  private pos: PositionInfo | null = null;
  private stats: PlayerStats = { scheduled: 0, late: 0, dropped: 0, maxLateMs: 0 };
  private subs = new Set<(s: PlayerSnapshot) => void>();
  private posSubs = new Set<(p: PositionInfo) => void>();
  private onCtxState = () => this.handleCtxState();

  constructor(o: PlayerOptions = {}) {
    this.opts = {
      lookahead: o.lookahead ?? 0.12,
      interval: o.interval ?? 25,
      startDelay: o.startDelay ?? 0.1,
      masterGain: o.masterGain ?? 0.35,
    };
    const c = o.context;
    this.ctxFactory = typeof c === 'function' ? c : c ? () => c : defaultContext;
    this.timer = o.timer ?? createWorkerTimer();
    this.platform = o.platform ?? browserPlatform();
    this.unVis = this.platform.onVisibility((hidden) => this.dispatch({ type: hidden ? 'hidden' : 'visible' }));
  }

  // ---------------- 곡 ----------------
  load(song: AccompSong, o: { tuning?: Tuning } = {}): void {
    if (this.status === 'playing') this.pause();
    this.song = song;
    this.tuning = o.tuning ?? 'standard';
    this.arr = buildArrangement(song.chordpro, { timeSig: song.timeSig, melody: song.melody });
    this.bpm = clampTempo(song.bpm);
    this.patternId = getPattern(song.strumPatternId, song.timeSig).id;
    this.melodyOn = this.arr.melody.length > 0;
    this.sched = null;
    this.resumeTick = this.loopRange()?.start ?? 0;
    this.pos = null;
    if (this.status === 'ended' || this.status === 'interrupted') this.status = 'paused';
    if (this.ctx) this.bank?.ensure(this.neededMidis());
    this.notify();
  }

  /** 이 곡에 필요한 음(코드 운지 + 멜로디) */
  private neededMidis(): Set<number> {
    const s = new Set<number>();
    if (!this.arr) return s;
    for (const sl of this.arr.slots) {
      if (!sl.chord) continue;
      const sh = bestShape(sl.chord);
      if (sh) for (const m of shapeMidi(sh, this.tuning)) if (m !== null) s.add(m);
    }
    for (const m of this.arr.melody) s.add(m.midi);
    return s;
  }

  // ---------------- 오디오 ----------------
  private ensureContext(): BaseAudioContext {
    if (!this.ctx) {
      const ctx = this.ctxFactory();
      this.ctx = ctx;
      this.offline = 'startRendering' in ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.opts.masterGain;
      this.master.connect(ctx.destination);
      this.bank = new NoteBank(ctx);
      if (!this.offline) ctx.addEventListener('statechange', this.onCtxState);
    }
    return this.ctx;
  }

  /** 테스트·진단용: 사전 렌더 시간 */
  get renderInfo() { return this.bank?.lastRender ?? { ms: 0, count: 0 }; }
  get context(): BaseAudioContext | null { return this.ctx; }

  private handleCtxState(): void {
    const s = this.ctx?.state as string | undefined;
    if (s === 'running' || s === 'suspended' || s === 'interrupted' || s === 'closed') this.dispatch({ type: 'ctx', state: s as CtxState });
  }

  // ---------------- 상태 전이 ----------------
  private resumePromise: Promise<void> | null = null;

  private dispatch(e: LcEvent): void {
    const r = transition(this.status, e);
    const changed = r.state !== this.status;
    this.status = r.state;
    for (const a of r.actions) this.run(a);
    if (changed || r.actions.length) this.notify();
  }

  private run(a: LcAction): void {
    const ctx = this.ctx;
    switch (a) {
      case 'setSessionPlayback':
        this.platform.setAudioSessionType('playback');
        break;
      case 'resumeContext':
        if (ctx && !this.offline && ctx.state !== 'running' && 'resume' in ctx) {
          const p = (ctx as AudioContext).resume();
          this.resumePromise = p.catch(() => {
            // iOS: 통화 중 등에는 resume이 거절된다 → 중단 상태 유지(다시 탭하도록)
            if (this.status === 'playing') this.dispatch({ type: 'ctx', state: 'interrupted' });
          });
        }
        break;
      case 'savePosition':
      case 'restorePosition':
        break; // stopScheduling이 항상 위치를 저장하고 startScheduling이 그 위치부터 시작
      case 'startScheduling':
        this.startScheduling();
        break;
      case 'stopScheduling':
        this.stopScheduling();
        break;
      case 'acquireWakeLock':
        if (this.platform.hasWakeLock && !this.wake) {
          void this.platform.requestWakeLock().then((w) => {
            if (!w) return;
            if (this.status === 'playing') { this.wake = w; this.notify(); } else void w.release();
          });
        }
        break;
      case 'releaseWakeLock':
        if (this.wake) { const w = this.wake; this.wake = null; void w.release().catch(() => {}); }
        break;
    }
  }

  private startScheduling(): void {
    const ctx = this.ensureContext();
    if (!this.arr) return;
    this.bank!.ensure(this.neededMidis());
    const startTime = ctx.currentTime + this.opts.startDelay;
    if (!this.sched) {
      this.sched = createScheduler({
        arrangement: this.arr, bpm: this.bpm, startTime, patternId: this.patternId, tuning: this.tuning, melody: this.melodyOn,
      });
    }
    schedSetLoop(this.sched, this.loop ? { startBar: this.loop[0], endBar: this.loop[1] } : null);
    seekTick(this.sched, this.resumeTick, startTime);
    this.posQueue = [];
    this.timer.start(() => this.tick(), this.opts.interval);
  }

  private stopScheduling(): void {
    this.timer.stop();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (this.sched) {
      // 다시 시작할 위치: 지금 들리는 박의 시작(박 단위로 내림)
      // 구간 반복이면 펼친 틱이 아니라 곡 안 위치
      const t = this.status === 'ended' ? 0 : Math.floor(Math.max(0, songTickAt(this.sched, now)) / PPQ) * PPQ;
      this.resumeTick = Math.min(t, Math.max(0, (this.arr?.totalTicks ?? 1) - 1));
      if (this.status === 'ended') this.resumeTick = 0;
      const L = this.loopRange();
      if (L && (this.resumeTick < L.start || this.resumeTick >= L.end)) this.resumeTick = L.start;
    }
    this.silence(now);
    this.posQueue = [];
  }

  /** cut 시각 이후에 시작하도록 예약한 음·위치 표시만 취소(그 앞에서 울리는 음은 그대로) */
  private cancelFrom(cut: number, now: number): void {
    const keep: Voice[] = [];
    for (const v of this.voices) {
      if (v.start >= cut - 1e-9) {
        try { v.src.stop(now); } catch { /* 이미 멈춤 */ }
        for (let i = 0; i < 4; i++) if (this.lastByString[i] === v) this.lastByString[i] = null;
      } else keep.push(v);
    }
    this.voices = keep;
    this.posQueue = this.posQueue.filter((e) => e.time < cut - 1e-9);
  }

  /** 아직 안 울린 음은 취소, 울리는 음은 10ms 안에 줄인다 */
  private silence(now: number): void {
    for (const v of this.voices) {
      try {
        if (v.start > now) v.src.stop(now);
        else if (v.end > now) { v.gain.gain.setTargetAtTime(0, now, 0.01); v.src.stop(now + 0.08); }
      } catch { /* 이미 멈춤 */ }
    }
    this.voices = [];
    this.lastByString = [null, null, null, null];
  }

  // ---------------- 예약 ----------------
  /** 타이머가 부른다. OfflineAudioContext 테스트에서는 suspend 지점마다 직접 부른다 */
  tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sched || this.status !== 'playing') return;
    const now = ctx.currentTime;
    const ev = scheduleWindow(this.sched, now, this.opts.lookahead);
    for (const e of ev) this.handle(e, now);
    // 끝난 음 정리
    if (this.voices.length > 64) this.voices = this.voices.filter((v) => v.end > now);
    this.flushPositions(now);
  }

  private play1(buf: AudioBuffer, when: number, gain: number, now: number, string: number, dur?: number): void {
    const ctx = this.ctx!;
    let t = when;
    if (t < now) {
      this.stats.late++;
      this.stats.maxLateMs = Math.max(this.stats.maxLateMs, (now - t) * 1000);
      if (now - t > LATE_DROP_S) { this.stats.dropped++; return; }
      t = now;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    src.connect(g);
    g.connect(this.master!);
    const end = t + (dur !== undefined ? Math.min(dur + 0.2, buf.duration) : buf.duration);
    if (string >= 0) {
      const prev = this.lastByString[string];
      if (prev && prev.end > t) {
        // 같은 줄을 다시 치면 이전 진동은 멈춘다(실제 악기처럼, 겹쳐 쌓이지 않게)
        try { prev.gain.gain.setTargetAtTime(0, t, 0.006); prev.src.stop(t + 0.05); } catch { /* */ }
        prev.end = Math.min(prev.end, t + 0.05);
      }
    }
    // 순서 중요: Web Audio는 start() 전에 stop()을 부르면 InvalidStateError(재작업 상1)
    src.start(t);
    if (dur !== undefined) { g.gain.setTargetAtTime(0, t + dur, 0.03); src.stop(t + dur + 0.2); }
    this.stats.scheduled++;
    const v: Voice = { src, gain: g, start: t, end, string };
    this.voices.push(v);
    if (string >= 0) this.lastByString[string] = v;
  }

  private handle(e: AccompEvent, now: number): void {
    const bank = this.bank!;
    switch (e.type) {
      case 'strum':
        for (const n of e.notes) this.play1(bank.get(n.midi, n.layer), n.time, n.gain, now, n.string);
        break;
      case 'melody':
        this.play1(bank.get(e.midi, 'hard'), e.time, e.gain, now, -1, e.duration);
        break;
      case 'click':
        this.play1(bank.click(e.accent), e.time, 1, now, -1);
        break;
      case 'beat':
        this.posQueue.push(e);
        break;
      case 'end':
        this.posQueue.push({ type: 'end', time: e.time });
        break;
    }
  }

  private flushPositions(now: number): void {
    while (this.posQueue.length && this.posQueue[0].time <= now) {
      const e = this.posQueue.shift()!;
      if (e.type === 'end') { this.dispatch({ type: 'ended' }); return; }
      this.pos = {
        bar: e.bar, beat: e.beat, barCount: this.arr?.barCount ?? 0, chord: e.chord, nextChord: e.nextChord,
        slotIndex: e.slotIndex, lineIndex: e.lineIndex, countIn: e.countIn, time: e.time,
      };
      for (const f of this.posSubs) f(this.pos);
      this.notify();
    }
  }

  // ---------------- 조작(화면에서 부름) ----------------
  /** 사용자 탭 안에서 부를 것. 재생(또는 중단 후 이어서) */
  async play(): Promise<void> {
    this.ensureContext();
    this.resumePromise = null;
    this.dispatch({ type: this.status === 'interrupted' ? 'resumeTap' : 'play' });
    if (this.resumePromise) await this.resumePromise;
  }

  /** '탭하여 이어서 재생' */
  resumeTap(): Promise<void> {
    return this.play();
  }

  pause(): void {
    this.dispatch({ type: 'pause' });
  }

  toggle(): Promise<void> {
    if (this.status === 'playing') { this.pause(); return Promise.resolve(); }
    return this.play();
  }

  /** 처음부터(재생 중이면 바로 처음부터 이어서 재생). 구간 반복 중이면 구간 첫 마디부터 */
  restart(): void {
    this.seekBar(this.loop ? this.loop[0] : 0);
  }

  /** 지금 곡에 맞춘 구간 틱(곡보다 긴 구간은 곡 안으로) */
  private loopRange(): { start: number; end: number } | null {
    if (!this.loop || !this.arr || this.arr.barCount === 0) return null;
    return loopTicks(this.arr, { startBar: this.loop[0], endBar: this.loop[1] });
  }

  /**
   * 구간 반복(4차): [시작 마디, 끝 마디](0부터, 끝 포함) 또는 null(해제).
   * 재생 중 지금 위치가 구간 안이면 끊김 없이 이어지고, 밖이면 구간 첫 마디로 옮겨 이어서 재생한다.
   */
  setLoop(bars: [number, number] | null): void {
    if (bars && bars.every((b) => Number.isFinite(b))) {
      const a = Math.max(0, Math.floor(Math.min(bars[0], bars[1]))), b = Math.max(0, Math.floor(Math.max(bars[0], bars[1])));
      this.loop = [a, b];
    } else this.loop = null;
    if (this.arr && this.loop) {
      // 곡보다 긴 구간은 곡 안으로
      const L = this.loopRange()!;
      const bt = this.arr.beatsPerBar * PPQ;
      this.loop = [L.start / bt, L.end / bt - 1];
    }
    const L = this.loopRange();
    if (this.sched && this.status === 'playing' && this.ctx) {
      // 판단 기준 = 지금 들리는 위치(품질검수 하9). 커서만 구간 끝을 넘었으면 경계 뒤 예약을 취소하고 경계에서 구간 처음으로
      const now = this.ctx.currentTime;
      const inside = schedSetLoop(this.sched, this.loop ? { startBar: this.loop[0], endBar: this.loop[1] } : null, now);
      if (!inside && this.loop) { this.seekBar(this.loop[0]); return; }
      if (this.sched.cutAt !== null) { this.cancelFrom(this.sched.cutAt, now); this.tick(); } // 경계 박을 늦지 않게 바로 다시 예약
    } else {
      if (this.sched) schedSetLoop(this.sched, this.loop ? { startBar: this.loop[0], endBar: this.loop[1] } : null);
      if (L && (this.resumeTick < L.start || this.resumeTick >= L.end)) { this.resumeTick = L.start; this.pos = null; }
      if (this.status === 'ended') this.status = 'paused';
    }
    this.notify();
  }

  /** 마디 이동(0부터). 구간 반복 중이면 구간 밖은 구간 첫 마디로 */
  seekBar(bar: number): void {
    if (!this.arr) return;
    let b = Math.max(0, Math.min(Math.floor(bar), Math.max(0, this.arr.barCount - 1)));
    if (this.loop && (b < this.loop[0] || b > this.loop[1])) b = this.loop[0];
    this.resumeTick = b * this.arr.beatsPerBar * PPQ;
    this.pos = null;
    if (this.status === 'playing' && this.ctx && this.sched) {
      const now = this.ctx.currentTime;
      this.silence(now);
      this.posQueue = [];
      seekTick(this.sched, this.resumeTick, now + this.opts.startDelay);
      this.tick();
    } else if (this.status === 'ended') {
      this.status = 'paused';
    }
    this.notify();
  }

  /** 현재 마디에서 ±n 마디 */
  moveBar(delta: number): void {
    if (!this.arr) return;
    let cur: number;
    if (this.status === 'playing' && this.ctx && this.sched) cur = Math.floor(Math.max(0, songTickAt(this.sched, this.ctx.currentTime)) / (this.arr.beatsPerBar * PPQ));
    else cur = Math.floor(this.resumeTick / (this.arr.beatsPerBar * PPQ));
    this.seekBar(cur + delta);
  }

  /** 템포(40~200). 숫자는 즉시, 소리는 다음 박부터 */
  setTempo(bpm: number): void {
    this.bpm = clampTempo(bpm);
    if (this.sched) schedSetTempo(this.sched, this.bpm);
    this.notify();
  }

  /** 스테퍼: 5 BPM 단위로 위/아래(5의 배수에 맞춤) */
  stepTempo(dir: 1 | -1): void {
    const b = this.bpm;
    this.setTempo(dir > 0 ? Math.floor(b / TEMPO_STEP) * TEMPO_STEP + TEMPO_STEP : Math.ceil(b / TEMPO_STEP) * TEMPO_STEP - TEMPO_STEP);
  }

  /** 스트로크 패턴(다음 마디부터) */
  setPattern(id: string): void {
    if (!this.song) return;
    this.patternId = getPattern(id, this.song.timeSig).id;
    if (this.sched) schedSetPattern(this.sched, this.patternId);
    this.notify();
  }

  setMelody(on: boolean): void {
    this.melodyOn = on && (this.arr?.melody.length ?? 0) > 0;
    if (this.sched) schedSetMelody(this.sched, this.melodyOn);
    this.notify();
  }

  /**
   * 카운트인 클릭(연습 평가 재사용). 사용자 탭 안에서 부를 것.
   * @returns 클릭 시각(AudioContext 시간, 초)과 컨텍스트 — 평가 쪽은 같은 시계로 박을 맞춘다.
   */
  async countIn(o: { bpm: number; beats: number; beatsPerBar?: number; startAt?: number }): Promise<{ clickTimes: number[]; context: BaseAudioContext }> {
    const ctx = this.ensureContext();
    this.platform.setAudioSessionType('playback');
    let p: Promise<void> | null = null;
    if (!this.offline && ctx.state !== 'running' && 'resume' in ctx) p = (ctx as AudioContext).resume().catch(() => {});
    const bpm = Math.max(20, Math.min(300, o.bpm));
    const start = o.startAt ?? ctx.currentTime + this.opts.startDelay;
    const per = o.beatsPerBar ?? o.beats;
    const times = Array.from({ length: Math.max(0, Math.floor(o.beats)) }, (_, i) => start + (i * 60) / bpm);
    times.forEach((t, i) => this.play1(this.bank!.click(i % per === 0), t, 1, ctx.currentTime, -1));
    if (p) await p;
    return { clickTimes: times, context: ctx };
  }

  // ---------------- 구독 ----------------
  getSnapshot(): PlayerSnapshot {
    return {
      status: this.status,
      bpm: this.bpm,
      patternId: this.patternId,
      melody: this.melodyOn,
      hasMelody: (this.arr?.melody.length ?? 0) > 0,
      bar: this.pos?.bar ?? (this.arr ? Math.floor(this.resumeTick / (this.arr.beatsPerBar * PPQ)) + 1 : 0),
      beat: this.pos?.beat ?? 1,
      barCount: this.arr?.barCount ?? 0,
      chord: this.pos ? this.pos.chord : this.slotAt(this.resumeTick).chord,
      nextChord: this.pos ? this.pos.nextChord : this.slotAt(this.resumeTick).next,
      wakeLockActive: !!this.wake,
      capabilities: { wakeLock: this.platform.hasWakeLock, audioSession: this.platform.hasAudioSession },
      notices: capabilityNotices(this.platform),
      stats: { ...this.stats },
      loop: this.loop ? [this.loop[0] + 1, this.loop[1] + 1] : null,
    };
  }

  /** 재생 전·멈춘 상태에서 보여 줄 현재·다음 코드 */
  private slotAt(tick: number): { chord: string | null; next: string | null } {
    if (!this.arr) return { chord: null, next: null };
    const i = slotIndexAt(this.arr, tick);
    return i < 0 ? { chord: null, next: null } : { chord: this.arr.slots[i].chord, next: nextChordAfter(this.arr, i) };
  }

  subscribe(fn: (s: PlayerSnapshot) => void): () => void {
    this.subs.add(fn);
    fn(this.getSnapshot());
    return () => this.subs.delete(fn);
  }

  onPosition(fn: (p: PositionInfo) => void): () => void {
    this.posSubs.add(fn);
    return () => this.posSubs.delete(fn);
  }

  private notify(): void {
    if (!this.subs.size) return;
    const s = this.getSnapshot();
    for (const f of this.subs) f(s);
  }

  dispose(): void {
    if (this.status === 'playing') this.pause();
    this.timer.stop();
    this.unVis?.();
    this.ctx?.removeEventListener('statechange', this.onCtxState);
    this.subs.clear();
    this.posSubs.clear();
    if (this.ctx && 'close' in this.ctx) void (this.ctx as AudioContext).close().catch(() => {});
    this.ctx = null;
  }
}

function defaultContext(): BaseAudioContext {
  const W = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const C = W.AudioContext ?? W.webkitAudioContext;
  if (!C) throw new Error('이 브라우저는 Web Audio를 지원하지 않습니다.');
  return new C({ latencyHint: 'interactive' });
}
