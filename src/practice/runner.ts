/**
 * 연습 평가 실행기(브라우저): 공유 AudioContext 하나로 마이크(eval.worker)와 카운트인·메트로놈 클릭(개발팀 E AccompPlayer)을
 * 같은 시계에 둔다. 반주는 쓰지 않고 클릭만(스피커 소리가 판정에 섞이지 않게, 11_plan 0장).
 * 박마다 다운 스트로크 1회를 기대(SongEvent = 박). 판정은 워커의 D 엔진.
 */
import { AccompPlayer } from '../accomp/player.ts';
import type { EvalCalibration, Judgment, SessionRecording, SongEvent, Tuning } from '../dsp/eval/index.ts';
import type { SourceState } from '../audio/source.ts';
import { EvalMic, e2eBeat0, newAudioContext } from './eval-mic.ts';

export interface RunnerOptions {
  /** 보정값 또는 실제 sampleRate를 받아 보정값을 돌려주는 함수(기기 sampleRate와 다른 보정은 쓸 수 없음) */
  calibration: EvalCalibration | ((sampleRate: number) => EvalCalibration);
  tuning: Tuning;
  a4: number;
  bpm: number;
  beatsPerBar: number;
  events: SongEvent[];
  /** 이어폰이면 클릭이 마이크로 안 들어오므로 클릭 가림을 끈다 */
  earphones: boolean;
  record?: boolean;
}

export interface RunnerEvents {
  onMicState?(s: SourceState, d?: string): void;
  onJudgments?(list: Judgment[]): void;
  onNoisy?(on: boolean): void;
  onLevel?(db: number): void;
}

export type RunnerPhase = 'idle' | 'starting' | 'running' | 'finishing' | 'done' | 'error';

export class PracticeRunner {
  ctx: AudioContext | null = null;
  private mic: EvalMic | null = null;
  private player: AccompPlayer | null = null;
  startTime = 0;
  beatSec: number;
  endTime = Infinity;
  phase: RunnerPhase = 'idle';
  private finishing: Promise<{ list: Judgment[]; recording: SessionRecording | null }> | null = null;

  constructor(readonly o: RunnerOptions, private readonly ev: RunnerEvents = {}) {
    this.beatSec = 60 / o.bpm;
  }

  /**
   * 사용자 탭 안에서 부를 것(iOS 오디오 시작 조건). 탭 뒤 3초 준비(대표 요청 12. 18.)를 거칠 때는
   * 탭 안에서 만든 AudioContext를 넘긴다(만든 때가 탭 안이면 iOS에서도 소리가 난다).
   */
  async start(given?: AudioContext): Promise<void> {
    this.phase = 'starting';
    const ctx = given ?? newAudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    this.ctx = ctx;
    const mic = new EvalMic(ctx, (s, d) => this.ev.onMicState?.(s, d));
    this.mic = mic;
    mic.on((m) => {
      if (m.type === 'judgments') this.ev.onJudgments?.(m.list);
      else if (m.type === 'noisy') this.ev.onNoisy?.(m.on);
      else if (m.type === 'level') this.ev.onLevel?.(m.db);
    });
    try {
      await mic.start('practice', this.o.tuning, this.o.a4);
      const first = await Promise.race([mic.firstTime, new Promise<number>((_, rej) => setTimeout(() => rej(new Error('마이크 소리가 들어오지 않습니다')), 5000))]);
      const player = new AccompPlayer({ context: ctx });
      this.player = player;
      const last = this.o.events.length ? Math.max(...this.o.events.map((e) => e.beat)) : 0;
      const beats = 4 + Math.ceil(last) + 1;
      const beat0 = e2eBeat0();
      let clickTimes: number[];
      if (beat0 !== null) {
        this.startTime = first + beat0;
        clickTimes = (await player.countIn({ bpm: this.o.bpm, beats, beatsPerBar: this.o.beatsPerBar, startAt: this.startTime - 4 * this.beatSec })).clickTimes;
      } else {
        clickTimes = (await player.countIn({ bpm: this.o.bpm, beats, beatsPerBar: this.o.beatsPerBar })).clickTimes;
        this.startTime = clickTimes[4]!;
      }
      this.endTime = this.startTime + (last + 1) * this.beatSec + 0.5;
      mic.post({
        type: 'practice',
        options: {
          calibration: typeof this.o.calibration === 'function' ? this.o.calibration(ctx.sampleRate) : this.o.calibration, tuning: this.o.tuning, events: this.o.events, bpm: this.o.bpm,
          startTime: this.startTime, clickTimes, maskClicks: !this.o.earphones, record: !!this.o.record,
        },
      });
      this.phase = 'running';
    } catch (e) {
      this.phase = 'error';
      await this.cleanup();
      throw e;
    }
  }

  /** 지금 위치(박, 0 = 첫 박, 음수 = 카운트인) */
  beatNow(): number {
    if (!this.ctx || this.phase !== 'running') return -Infinity;
    return (this.ctx.currentTime - this.startTime) / this.beatSec;
  }

  get ended(): boolean { return !!this.ctx && this.phase === 'running' && this.ctx.currentTime > this.endTime; }

  /** 남은 박 정리 → 최종 판정과(검증 모드면) 녹음 */
  finish(): Promise<{ list: Judgment[]; recording: SessionRecording | null }> {
    if (this.finishing) return this.finishing;
    this.phase = 'finishing';
    this.finishing = (async () => {
      let list: Judgment[] = [];
      let recording: SessionRecording | null = null;
      if (this.mic) {
        try {
          const done = this.mic.wait('done', 10_000);
          this.mic.post({ type: 'finish' });
          const d = await done;
          list = d.list;
          recording = d.recording;
        } catch { /* 워커 응답 없음: 받은 판정만 */ }
      }
      await this.cleanup();
      this.phase = 'done';
      return { list, recording };
    })();
    return this.finishing;
  }

  private async cleanup(): Promise<void> {
    this.player?.dispose();
    this.player = null;
    await this.mic?.stop();
    this.mic = null;
    if (this.ctx && this.ctx.state !== 'closed') await this.ctx.close().catch(() => undefined);
  }
}
