// 연습 평가 엔진 공용 형식. UI·입력원과 무관한 순수 데이터.
export type Tuning = 'standard' | 'lowG';

/** 줄 인덱스 0 = 4번 줄(G) → 3 = 1번 줄(A). src/music/shapes.ts의 frets 순서와 같다. */
export interface StringCalibration {
  /** 실측 개방현 기본 주파수(Hz) */
  f0: number;
  /** 온셋 후 30~200ms 구간 기본음 진폭(dBFS 기준 상대값) */
  levelDb: number;
  /** 1~6배음 진폭 비(선형, 1배음 = 1) */
  harmonicRatios: number[];
}

export interface EvalCalibration {
  sampleRate: number;
  tuning: Tuning;
  a4: number;
  /** 잡음 전력 스펙트럼 밀도(dB, Hann 창 에너지로 정규화), 길이 noiseFftSize/2+1 */
  noiseFloorDb: Float32Array;
  noiseFftSize: number;
  /** 잡음 RMS(dBFS) */
  noiseRmsDb: number;
  strings: StringCalibration[];
  latencyMs: number;
  latencyMethod: 'loopback' | 'tap' | 'none';
  /** 보정 없이 만든 기본값이면 true(UI '보정 전' 표시) */
  isDefault?: boolean;
}

export type ChordVerdict = 'match' | 'mismatch' | 'uncertain';
export type StringVerdict = 'ok' | 'muted' | 'undetermined';
export type TimingVerdict = 'ok' | 'early' | 'late' | 'missed';
export type Confidence = 'high' | 'medium' | 'low';
