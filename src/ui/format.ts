// Pure helpers for the tuner display (unit-tested).
import type { TunerResult } from '../dsp/tuner.ts';

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function noteName(freq: number, a4 = 440): { name: string; octave: number } {
  const midi = Math.round(69 + 12 * Math.log2(freq / a4));
  return { name: NAMES[((midi % 12) + 12) % 12], octave: Math.floor(midi / 12) - 1 };
}

export interface TunerView {
  note: string; // big label, e.g. 'A' or 'D?'
  octave: string;
  status: 'none' | 'low' | 'ok' | 'high' | 'far' | 'intune' | 'multi';
  statusText: string;
  guide: string;
  cents: string; // signed integer text, e.g. '+7', '−3', '0' or '–'
  centsValue: number | null;
  freq: string;
  stringNumber: number | null;
}

export function formatCents(c: number): string {
  const r = Math.round(c);
  if (r === 0) return '0';
  return r > 0 ? `+${r}` : `−${-r}`;
}

/** 줄 칸을 누를 때: 같은 줄이면 고정 풀기(자동), 아니면 그 줄로 고정. 번호 = 줄 번호(1 = A줄) */
export function nextLock(current: number | null, pressed: number): number | null {
  return current === pressed ? null : pressed;
}

/** names = 4번 줄부터 1번 줄 순서의 이름 */
export function lockLabel(locked: number | null, names: string[]): string {
  if (locked === null) return '자동 인식';
  return `${locked}번 줄 ${names[4 - locked]} 고정 · 다시 누르면 자동`;
}

export function tunerView(r: TunerResult | null, a4 = 440): TunerView {
  // 엔진(개발팀 A 2차 재작업): status 'unsure' — 여러 줄이 함께 울리거나(multi) 값이 아직 안정되지 않음(settling). 값은 보이지 않음
  if (r && r.status === 'unsure') {
    const multi = r.unsure !== 'settling';
    return {
      note: '–', octave: '', status: 'multi', statusText: multi ? '여러 줄 울림' : '재는 중', guide: multi ? '한 줄씩 튕기세요' : '소리가 안정될 때까지 잠깐 기다리세요',
      cents: '–', centsValue: null, freq: '', stringNumber: null,
    };
  }
  // 줄 고정 중 다른 줄 소리(대표 요청 12. 18.): 고정된 줄 소리가 없고 다른 줄이 분명히 울리면 알려 준다
  if (r && r.status === 'none' && r.locked !== null && r.otherString) {
    return {
      note: '–', octave: '', status: 'none', statusText: '다른 줄 소리',
      guide: `지금은 ${r.otherString}번 줄 소리입니다. ${r.locked}번 줄을 튕기거나, ${r.locked}번 줄 단추를 다시 눌러 고정을 푸세요`,
      cents: '–', centsValue: null, freq: '', stringNumber: null,
    };
  }
  if (!r || r.status === 'none' || r.frequency === null || r.string === null || r.cents === null) {
    return {
      note: '–', octave: '', status: 'none', statusText: '신호 없음', guide: '소리가 들리지 않습니다',
      cents: '–', centsValue: null, freq: '', stringNumber: null,
    };
  }
  const freq = `${r.frequency.toFixed(1)} Hz`;
  if (r.status === 'far') {
    const n = noteName(r.frequency, a4);
    const low = r.cents < 0;
    return {
      note: `${n.name}?`, octave: String(n.octave), status: 'far',
      statusText: low ? '많이 낮음' : '많이 높음',
      guide: low ? `${r.string.name}줄보다 반음 이상 낮습니다. 크게 조이세요` : `${r.string.name}줄보다 반음 이상 높습니다. 크게 푸세요`,
      cents: formatCents(r.cents), centsValue: r.cents, freq, stringNumber: r.string.number,
    };
  }
  const octave = r.string.label.slice(1);
  const base = { note: r.string.name, octave, cents: formatCents(r.cents), centsValue: r.cents, freq, stringNumber: r.string.number };
  if (r.status === 'low') return { ...base, status: 'low', statusText: '낮음', guide: '줄을 조여 음을 올리세요' };
  if (r.status === 'high') return { ...base, status: 'high', statusText: '높음', guide: '줄을 풀어 음을 내리세요' };
  if (r.inTune) return { ...base, status: 'intune', statusText: '맞음', guide: '다음 줄을 튕기세요' };
  return { ...base, status: 'ok', statusText: '거의 맞음', guide: '그대로 유지하세요' };
}
