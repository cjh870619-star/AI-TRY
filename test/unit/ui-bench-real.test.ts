// bench:real(실녹음 평가) 경로 시험: 합성 '녹음'을 검증 기록 형식(JSON+WAV, 묶음 ZIP)으로 만들어 다시 판정·대조
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CalibRecorder } from '../../src/practice/calib-recorder.ts';
import { validationInstructions, type Instruction } from '../../src/practice/model.ts';
import { encodeWav16, recordJson } from '../../src/practice/export.ts';
import { zipStore } from '../../src/practice/zip.ts';
import { calibSequence } from '../gen/eval-fixtures.ts';
import { strumNotes, renderNotes, augment, midiHz, OPEN_MIDI, type NoteEvent } from '../gen/strum.ts';
import { evaluate, loadRecords, rejudge } from '../bench/real-lib.ts';
import type { SessionRecording } from '../../src/dsp/eval/index.ts';

const SR = 48000, BPM = 80, START = 1.0;

function cal() {
  const r = new CalibRecorder(SR, 'standard');
  const x = calibSequence(SR);
  for (let i = 0; i < x.length; i += 1024) { r.push(x.subarray(i, i + 1024), i / SR); if ((i / 1024) % 12 === 0) { r.stepQuiet(); r.stepStrings(); } }
  r.stepQuiet(); r.stepStrings();
  return r.build({ latencyMs: 0, method: 'tap' })!;
}

function play(ins: Instruction, seed: number): Float32Array {
  const beat = 60 / BPM;
  const notes: NoteEvent[] = [];
  for (let b = 0; b < ins.strokes; b++) {
    const t = START + b * beat;
    if (ins.kind === 'open') notes.push({ stringIdx: ins.stringIdx!, time: t, f0: midiHz(OPEN_MIDI.standard[ins.stringIdx!]), ampLin: 0.9, damped: false, seed: seed + b });
    else notes.push(...strumNotes({ frets: ins.frets!, tuning: 'standard', direction: 'down', gapMs: 15, mute: [0, 1, 2, 3].map((i) => (ins.mutedString && i === 4 - ins.mutedString ? 'damped' : 'none')) }, t, seed + b));
  }
  const x = renderNotes(notes, SR, START + ins.strokes * beat + 1, seed);
  return augment(x, SR, { snrDb: 30, noiseKind: 'pink', rt60: 0.3, mic: true, seed }, [Math.round(START * SR), x.length]);
}

describe('bench:real', () => {
  it('JSON+WAV 폴더와 묶음 ZIP → 다시 판정 → 라벨 대조 지표', () => {
    const c = cal();
    const all = validationInstructions();
    const pick = ['open-G', 'open-A', 'C-ok-1', 'G7-ok-1', 'C-mute-2', 'Am-mute-3'].map((id) => all.find((i) => i.id === id)!);
    const dir = mkdtempSync(join(tmpdir(), 'real-'));
    const zipFiles: { name: string; data: Uint8Array }[] = [];
    pick.forEach((ins, k) => {
      const pcm = play(ins, 700 + k * 10);
      const rec: SessionRecording = { sampleRate: SR, firstBlockTime: 0, pcm, judgments: [], calibration: c, latency: { calibratedMs: 0, adjustMs: 0, usedMs: 0, state: 'off' }, options: { bpm: BPM, startTime: START, events: [], tuning: 'standard' } };
      const stem = `uke-${ins.id}`;
      const j0 = recordJson(ins, rec, { appVersion: 't', wavFile: `${stem}.wav` });
      // 기록 당시 판정 = 같은 엔진으로 계산(일관성 지표 확인용)
      rec.judgments = rejudge({ file: stem, json: j0, pcm, sampleRate: SR });
      const json = new TextEncoder().encode(JSON.stringify(recordJson(ins, rec, { appVersion: 't', wavFile: `${stem}.wav` })));
      const wav = encodeWav16(pcm, SR);
      writeFileSync(join(dir, `${stem}.json`), json);
      writeFileSync(join(dir, `${stem}.wav`), wav);
      zipFiles.push({ name: `${stem}.json`, data: json }, { name: `${stem}.wav`, data: wav });
    });
    const zipPath = join(mkdtempSync(join(tmpdir(), 'realz-')), 'bundle.zip');
    writeFileSync(zipPath, zipStore(zipFiles));
    for (const src of [dir, zipPath]) {
      const recs = loadRecords(src);
      expect(recs.length).toBe(6);
      const rep = evaluate(recs);
      if (process.env.DBG) console.log(JSON.stringify({ ...rep, open: { ...rep.open } }));
      // QA r2 신9: 개방현은 튕김 단위로 판정(지시 2개 × 10회 = 20)
      expect(rep.open.n).toBe(20);
      expect(rep.open.correct).toBeGreaterThanOrEqual(19);
      expect(rep.chordNormal.strokes).toBe(8);
      // 엔진 정확도(정상 일치 약 90%)에 따라 1번은 '불확실'일 수 있음. 이 시험은 평가 경로를 확인한다
      expect(rep.chordNormal.match).toBeGreaterThanOrEqual(7);
      expect(rep.chordNormal.mismatch).toBe(0);
      expect(rep.chordNormal.match + rep.chordNormal.uncertain).toBe(8);
      expect(rep.mute.strokes).toBe(8);
      expect(rep.mute.detected).toBeGreaterThanOrEqual(rep.mute.judgeable - 2); // D 보고 '닿아서 죽은 줄' 재현율 77.8%
      expect(rep.mute.judgeable).toBeGreaterThanOrEqual(4); // C 2번 줄(E)은 판정 가능, Am 3번 줄(C)도 판정 가능
      expect(rep.timing.ok).toBe(rep.timing.strokes);
      expect(rep.consistency.same).toBe(rep.consistency.compared);
    }
  });
});
