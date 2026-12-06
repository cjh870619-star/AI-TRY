// Audio input adapter. The DSP engine only sees PCM Float32Array blocks posted to a MessagePort,
// so a web microphone (AudioWorklet) and a future native (Capacitor) plugin are interchangeable.

export type SourceState =
  | 'idle'
  | 'starting'
  | 'running'
  | 'suspended' // AudioContext suspended (needs a user tap to resume)
  | 'interrupted' // iOS: interrupted by a call / other app
  | 'denied' // microphone permission refused
  | 'busy' // microphone in use by another app / not readable
  | 'nodevice' // no microphone
  | 'unsupported' // no getUserMedia / Web Audio
  | 'error'
  | 'stopped';

/** Message posted on the PCM port: mono samples at `sampleRate`. */
/** Message posted on the PCM port: mono samples at `sampleRate`; `t` = AudioContext time of the first sample (web mic). */
export interface PcmMessage { type: 'pcm'; data: Float32Array; t?: number }

export interface SourceInfo {
  sampleRate: number;
  /** diagnostic: actual track settings (echoCancellation etc.) if known */
  settings?: Record<string, unknown>;
}

export interface AudioSource {
  readonly kind: string;
  /** Start capturing; PCM blocks go to `pcmPort` as PcmMessage (transferable buffers). */
  start(pcmPort: MessagePort): Promise<SourceInfo>;
  /** Resume after suspended/interrupted (must be called from a user gesture on iOS). */
  resume(): Promise<void>;
  stop(): Promise<void>;
  onState(cb: (state: SourceState, detail?: string) => void): void;
}

/** Map getUserMedia errors to states (11_plan 1.2 exceptions). */
export function stateFromError(e: unknown): SourceState {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') return 'busy';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'nodevice';
  return 'error';
}
