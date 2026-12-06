/**
 * 실녹음 평가(QA 중6, 11_plan P3-6): 검증 기록 모드가 내보낸 JSON(uke-validation-v1)+WAV를 읽어
 * D 엔진 createPracticeSession(수정 없이)과 A 튜너 엔진으로 판정을 다시 계산하고 라벨과 대조한다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createPracticeSession, type EvalCalibration, type Judgment } from '../../src/dsp/eval/index.ts';
import { createTuner } from '../../src/dsp/tuner.ts';
import { instructionEvents, timingOnlyAt, type Instruction } from '../../src/practice/model.ts';
import { unzipStore } from '../../src/practice/zip.ts';
import type { RecordJson } from '../../src/practice/export.ts';

export interface RealRecord { file: string; json: RecordJson; pcm: Float32Array; sampleRate: number }

export function decodeWav16(b: Uint8Array): { sampleRate: number; pcm: Float32Array } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (String.fromCharCode(...b.subarray(0, 4)) !== 'RIFF' || String.fromCharCode(...b.subarray(8, 12)) !== 'WAVE') throw new Error('WAV 아님');
  let o = 12, sampleRate = 0, bits = 16, ch = 1;
  while (o + 8 <= b.length) {
    const id = String.fromCharCode(...b.subarray(o, o + 4));
    const size = v.getUint32(o + 4, true);
    if (id === 'fmt ') { ch = v.getUint16(o + 10, true); sampleRate = v.getUint32(o + 12, true); bits = v.getUint16(o + 22, true); }
    if (id === 'data') {
      if (bits !== 16) throw new Error('16비트 PCM만 지원');
      const n = Math.floor(size / 2 / ch);
      const pcm = new Float32Array(n);
      for (let i = 0; i < n; i++) pcm[i] = v.getInt16(o + 8 + i * 2 * ch, true) / 32768;
      return { sampleRate, pcm };
    }
    o += 8 + size + (size & 1);
  }
  throw new Error('data 조각 없음');
}

/** 폴더(또는 .zip) 안의 *.json + 짝 WAV(json.wavFile) */
export function loadRecords(path: string): RealRecord[] {
  const files = new Map<string, Uint8Array>();
  if (path.toLowerCase().endsWith('.zip')) {
    for (const f of unzipStore(new Uint8Array(readFileSync(path)))) files.set(basename(f.name), f.data);
  } else {
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(json|wav|zip)$/i.test(n)) {
          if (/\.zip$/i.test(n)) for (const f of unzipStore(new Uint8Array(readFileSync(p)))) files.set(basename(f.name), f.data);
          else files.set(n, new Uint8Array(readFileSync(p)));
        }
      }
    };
    walk(path);
  }
  const out: RealRecord[] = [];
  for (const [name, data] of files) {
    if (!name.endsWith('.json')) continue;
    let json: RecordJson;
    try { json = JSON.parse(new TextDecoder().decode(data)); } catch { continue; }
    if (json.format !== 'uke-validation-v1') continue;
    const wav = files.get(json.wavFile);
    if (!wav) throw new Error(`${name}: WAV 없음(${json.wavFile})`);
    const { sampleRate, pcm } = decodeWav16(wav);
    out.push({ file: name, json, pcm, sampleRate });
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

function calibrationOf(j: RecordJson): EvalCalibration {
  return { ...(j.calibration as unknown as EvalCalibration), noiseFloorDb: new Float32Array(j.calibration.noiseFloorDb) };
}

/** 같은 녹음으로 D 세션을 다시 돌린다(앱과 같은 128샘플 블록·같은 시각 기준) */
export function rejudge(r: RealRecord): Judgment[] {
  const j = r.json;
  const cal = calibrationOf(j);
  const s = createPracticeSession({
    sampleRate: r.sampleRate, calibration: cal, tuning: cal.tuning, bpm: j.bpm, startTime: j.startTime,
    events: instructionEvents(j.instruction as Instruction, { timingOnly: timingOnlyAt(j.bpm) }),
  });
  const out: Judgment[] = [];
  for (let i = 0; i < r.pcm.length; i += 128) out.push(...s.push(r.pcm.subarray(i, Math.min(r.pcm.length, i + 128)), j.firstBlockTime + i / r.sampleRate));
  out.push(...s.finish());
  return out.sort((a, b) => a.index - b.index);
}

/**
 * 개방현 지시: 튕김 단위 판정(QA r2 신9). 튜너 엔진 결과를 시각과 함께 모아, 지시한 박마다
 * 박 시각(+지연) 뒤 0.3초 ~ min(1.5초, 다음 박 직전) 창의 표시 줄 다수결 → 그 튕김의 판정.
 */
export function openStringPlucks(r: RealRecord): { string: number | null; cents: number | null }[] {
  const j = r.json;
  const cal = calibrationOf(j);
  const t = createTuner({ sampleRate: r.sampleRate, tuning: cal.tuning, a4: cal.a4 });
  const res: { time: number; string: number; cents: number }[] = [];
  for (let i = 0; i < r.pcm.length; i += 128) {
    const out = t.push(r.pcm.subarray(i, Math.min(r.pcm.length, i + 128)));
    if (out && out.string && out.status !== 'none' && out.status !== 'far' && out.cents !== null)
      res.push({ time: j.firstBlockTime + (i + 128) / r.sampleRate, string: out.string.number, cents: out.cents });
  }
  const beat = 60 / j.bpm;
  const lat = (cal.latencyMs ?? 0) / 1000;
  const n = (j.instruction as Instruction).strokes;
  return Array.from({ length: n }, (_, k) => {
    const t0 = j.startTime + k * beat + lat;
    const lo = t0 + 0.3, hi = t0 + Math.min(1.5, beat - 0.02);
    const win = res.filter((x) => x.time >= lo && x.time <= hi);
    if (!win.length) return { string: null, cents: null };
    const votes = new Map<number, number>();
    for (const x of win) votes.set(x.string, (votes.get(x.string) ?? 0) + 1);
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const cs = win.filter((x) => x.string === best).map((x) => x.cents).sort((a, b) => a - b);
    return { string: best, cents: cs[Math.floor(cs.length / 2)] ?? null };
  });
}

export interface RealReport {
  records: number;
  /** 튕김 단위: n = 튕김 수(개방현 지시 4개 × 10회면 40) */
  open: { n: number; correct: number; rate: number | null; detail: { file: string; pluck: number; want: number; got: number | null; cents: number | null }[] };
  chordNormal: { strokes: number; match: number; mismatch: number; uncertain: number; matchRate: number | null; falseReject: number | null };
  mute: { strokes: number; judgeable: number; detected: number; recallJudgeable: number | null; undeterminable: number; falseMutedOther: number; otherStrings: number };
  timing: { strokes: number; ok: number; early: number; late: number; missed: number; okRate: number | null };
  consistency: { compared: number; same: number };
  perChord: Record<string, { match: number; mismatch: number; uncertain: number }>;
}

const rate = (a: number, b: number) => (b ? a / b : null);

export function evaluate(records: RealRecord[]): RealReport {
  const rep: RealReport = {
    records: records.length,
    open: { n: 0, correct: 0, rate: null, detail: [] },
    chordNormal: { strokes: 0, match: 0, mismatch: 0, uncertain: 0, matchRate: null, falseReject: null },
    mute: { strokes: 0, judgeable: 0, detected: 0, recallJudgeable: null, undeterminable: 0, falseMutedOther: 0, otherStrings: 0 },
    timing: { strokes: 0, ok: 0, early: 0, late: 0, missed: 0, okRate: null },
    consistency: { compared: 0, same: 0 },
    perChord: {},
  };
  for (const r of records) {
    const ins = r.json.instruction;
    if (ins.kind === 'open') {
      const want = 4 - (ins.stringIdx ?? 0);
      openStringPlucks(r).forEach((got, k) => {
        rep.open.n++;
        if (got.string === want) rep.open.correct++;
        rep.open.detail.push({ file: r.file, pluck: k + 1, want, got: got.string, cents: got.cents === null ? null : Math.round(got.cents * 10) / 10 });
      });
    }
    const js = rejudge(r);
    js.forEach((j, i) => {
      const old = r.json.judgments[i];
      if (old) { rep.consistency.compared++; if (old.chord === j.chord && old.timing === j.timing) rep.consistency.same++; }
      rep.timing.strokes++;
      rep.timing[j.timing]++;
      if (ins.kind !== 'chord' || j.chord === null) return;
      if (ins.mutedString == null) {
        rep.chordNormal.strokes++;
        rep.chordNormal[j.chord]++;
        const pc = (rep.perChord[ins.chord!] ??= { match: 0, mismatch: 0, uncertain: 0 });
        pc[j.chord]++;
      } else {
        const idx = 4 - ins.mutedString;
        rep.mute.strokes++;
        const conf = j.stringConf[idx];
        if (conf === 'low' || j.strings[idx] === 'undetermined') rep.mute.undeterminable++;
        else { rep.mute.judgeable++; if (j.strings[idx] === 'muted') rep.mute.detected++; }
        j.strings.forEach((v, k) => { if (k === idx) return; rep.mute.otherStrings++; if (v === 'muted' && j.stringConf[k] === 'high') rep.mute.falseMutedOther++; });
      }
    });
  }
  rep.open.rate = rate(rep.open.correct, rep.open.n);
  const cn = rep.chordNormal;
  cn.matchRate = rate(cn.match, cn.strokes);
  cn.falseReject = rate(cn.mismatch, cn.strokes);
  rep.mute.recallJudgeable = rate(rep.mute.detected, rep.mute.judgeable);
  rep.timing.okRate = rate(rep.timing.ok, rep.timing.strokes);
  return rep;
}
