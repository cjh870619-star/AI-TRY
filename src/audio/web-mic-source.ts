// Web microphone source: getUserMedia -> MediaStreamSource -> AudioWorklet('capture').
import type { AudioSource, SourceInfo, SourceState } from './source.ts';
import { stateFromError } from './source.ts';
import workletUrl from './capture.worklet.ts?worker&url';

type Ctx = AudioContext & { state: AudioContextState | 'interrupted' };

export class WebMicSource implements AudioSource {
  readonly kind = 'web-mic';
  private ctx: Ctx | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private cbs: ((s: SourceState, d?: string) => void)[] = [];
  /** 바깥에서 준 AudioContext(연습 평가: 반주·클릭과 같은 시계). 주인이 닫으므로 stop 때 닫지 않음 */
  constructor(private readonly shared?: AudioContext) {}
  private onVis = () => {
    if (document.visibilityState === 'visible' && this.ctx && this.ctx.state !== 'running') {
      this.emit(this.ctx.state === 'interrupted' ? 'interrupted' : 'suspended');
    }
  };

  onState(cb: (s: SourceState, d?: string) => void): void { this.cbs.push(cb); }
  private emit(s: SourceState, d?: string) { for (const cb of this.cbs) cb(s, d); }

  async start(pcmPort: MessagePort): Promise<SourceInfo> {
    this.emit('starting');
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !AC) {
      this.emit('unsupported');
      throw new Error('unsupported');
    }
    // Create the context inside the user gesture (iOS), before awaiting permission.
    const ctx = (this.shared ?? new AC({ latencyHint: 'interactive' })) as Ctx;
    this.ctx = ctx;
    const resumeP = ctx.resume().catch(() => undefined);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
        video: false,
      });
    } catch (e) {
      const st = stateFromError(e);
      this.emit(st, (e as Error)?.message);
      await this.close();
      throw e;
    }
    try {
      await resumeP;
      if (!ctx.audioWorklet) throw Object.assign(new Error('AudioWorklet unsupported'), { name: 'Unsupported' });
      await ctx.audioWorklet.addModule(workletUrl);
      const src = ctx.createMediaStreamSource(this.stream);
      const node = new AudioWorkletNode(ctx, 'capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      node.port.postMessage({ type: 'port', port: pcmPort }, [pcmPort]);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      src.connect(node).connect(mute).connect(ctx.destination);
      this.node = node;
    } catch (e) {
      this.emit((e as Error)?.name === 'Unsupported' ? 'unsupported' : 'error', (e as Error)?.message);
      await this.close();
      throw e;
    }
    ctx.onstatechange = () => {
      const s = ctx.state;
      if (s === 'running') this.emit('running');
      else if (s === 'interrupted') this.emit('interrupted');
      else if (s === 'suspended') this.emit('suspended');
    };
    const track = this.stream.getAudioTracks()[0];
    track?.addEventListener('ended', () => this.emit('busy', 'track ended'));
    document.addEventListener('visibilitychange', this.onVis);
    if (ctx.state === 'running') this.emit('running');
    else this.emit(ctx.state === 'interrupted' ? 'interrupted' : 'suspended');
    return { sampleRate: ctx.sampleRate, settings: track ? { ...track.getSettings() } : undefined };
  }

  async resume(): Promise<void> {
    if (!this.ctx) return;
    await this.ctx.resume();
    if (this.ctx.state === 'running') this.emit('running');
  }

  private async close() {
    document.removeEventListener('visibilitychange', this.onVis);
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx && !this.shared && this.ctx.state !== 'closed') await this.ctx.close().catch(() => undefined);
    if (this.ctx && this.shared) this.ctx.onstatechange = null;
    this.ctx = null;
  }

  async stop(): Promise<void> {
    await this.close();
    this.emit('stopped');
  }
}
