/** 검증 기록 내보내기: 16비트 PCM WAV 만들기, 기록 JSON, 공유 시트 또는 다운로드(기기 안에서만, 외부 전송 없음) */
import type { SessionRecording } from '../dsp/eval/index.ts';
import type { Instruction } from './model.ts';

export function encodeWav16(pcm: Float32Array, sampleRate: number): Uint8Array {
  const n = pcm.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const x = Math.max(-1, Math.min(1, pcm[i]!));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

export interface RecordJson {
  format: 'uke-validation-v1';
  createdAt: string;
  appVersion: string;
  instruction: Instruction;
  label: { kind: Instruction['kind']; chord: string | null; frets: number[] | null; mutedString: number | null; stringIdx: number | null; strokes: number };
  bpm: number;
  sampleRate: number;
  firstBlockTime: number;
  startTime: number;
  wavFile: string;
  calibration: Omit<SessionRecording['calibration'], 'noiseFloorDb'> & { noiseFloorDb: number[] };
  judgments: SessionRecording['judgments'];
  /** 세션 끝의 자동 지연 보정 상태(개발팀 D 2차). 옛 기록에는 없음 */
  latency?: SessionRecording['latency'];
}

export function recordJson(ins: Instruction, rec: SessionRecording, o: { appVersion: string; now?: Date; wavFile: string }): RecordJson {
  const { noiseFloorDb, ...cal } = rec.calibration;
  return {
    format: 'uke-validation-v1',
    createdAt: (o.now ?? new Date()).toISOString(),
    appVersion: o.appVersion,
    instruction: ins,
    label: {
      kind: ins.kind, chord: ins.chord ?? null, frets: ins.frets ?? null, mutedString: ins.mutedString ?? null,
      stringIdx: ins.stringIdx ?? null, strokes: ins.strokes,
    },
    bpm: rec.options.bpm,
    sampleRate: rec.sampleRate,
    firstBlockTime: rec.firstBlockTime,
    startTime: rec.options.startTime,
    wavFile: o.wavFile,
    calibration: { ...cal, noiseFloorDb: Array.from(noiseFloorDb, (x) => Math.round(x * 10) / 10) },
    judgments: rec.judgments,
    latency: rec.latency,
  };
}

export function fileStem(ins: Instruction, now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `uke-${ins.id}-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

/** 공유 시트(지원하면) 또는 다운로드로 기기에 저장 */
export async function saveFiles(files: { name: string; type: string; data: BlobPart }[]): Promise<'shared' | 'downloaded'> {
  const fs = files.map((f) => new File([f.data], f.name, { type: f.type }));
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: fs }) && typeof nav.share === 'function') {
    try {
      await nav.share({ files: fs });
      return 'shared';
    } catch { /* 취소·실패 → 다운로드 */ }
  }
  for (const f of fs) {
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return 'downloaded';
}
