// 유령 결과(스트럼 없이 나온 판정) 시험용 합성: 길게 울리는 스트럼(Karplus-Strong, 최대 수 초) + 끝맺음
//   cut   = 손바닥으로 막아 갑자기 끊김(at초에 fadeMs 동안 선형 감소, 0 = 즉시)
//   decay = 끊지 않고 자연 감쇠
// 그 뒤 진짜 두 번째 스트럼(t2)을 넣을 수 있다(울리는 중 다시 치기 포함: 같은 줄은 5ms 동안 줄어들며 재타현).
// test/gen/strum.ts의 renderNotes는 음 길이를 2.0초로 자르므로(그 자체가 '갑자기 끊김') 여기서는 쓰지 않는다.
import { karplusStrong, mulberry32 } from '../gen/index.ts';
import { OPEN_MIDI, midiHz, uniform, type Tuning } from '../gen/strum.ts';

export interface GhostStrum { at: number; frets: number[]; gapMs: number; levelsDb?: number[]; velocityDb?: number }
export interface GhostSpec {
  sr: number;
  tuning: Tuning;
  total: number;
  first: GhostStrum;
  ending: { kind: 'cut'; at: number; fadeMs: number } | { kind: 'decay' };
  second?: GhostStrum;
  seed: number;
  /** KS 감쇠(1에 가까울수록 오래 울림). 기본 시드별 U(0.997, 0.999) */
  decay?: number;
}

export function renderGhost(g: GhostSpec): Float32Array {
  const out = new Float32Array(Math.round(g.total * g.sr));
  const r = mulberry32(g.seed);
  const decay = g.decay ?? uniform(r, 0.997, 0.999);
  const ends = new Array<number>(4).fill(g.total);
  if (g.second) g.second.frets.forEach((f, s) => { if (f >= 0) ends[s] = g.second!.at + (s * g.second!.gapMs) / 1000; });
  const play = (st: GhostStrum, untilFor: (s: number) => number, cut: GhostSpec['ending'] | null, seedBase: number) => {
    let k = 0;
    st.frets.forEach((f, s) => {
      if (f < 0) return;
      const t0 = st.at + (k++ * st.gapMs) / 1000;
      const until = Math.min(untilFor(s), g.total);
      const dur = until - t0;
      if (dur <= 0.01) return;
      const tone = karplusStrong({ f0: midiHz(OPEN_MIDI[g.tuning][s] + f), sampleRate: g.sr, duration: dur + 0.006, seed: seedBase + s, decay, pickPos: uniform(r, 0.1, 0.3), peak: 0.5 });
      const amp = Math.pow(10, ((st.levelsDb?.[s] ?? 0) + (st.velocityDb ?? 0)) / 20);
      const start = Math.round(t0 * g.sr);
      const endS = Math.round(until * g.sr);
      const fade5 = Math.round(0.005 * g.sr);
      const cutS = cut && cut.kind === 'cut' ? Math.round(cut.at * g.sr) : Infinity;
      const cutLen = cut && cut.kind === 'cut' ? Math.max(1, Math.round((cut.fadeMs / 1000) * g.sr)) : 1;
      for (let j = 0; j < tone.length && start + j < out.length; j++) {
        const i = start + j;
        let w = 1;
        if (i >= endS) w = Math.max(0, 1 - (i - endS) / fade5); // 재타현: 5ms 줄어듦
        if (i >= cutS) w = Math.min(w, Math.max(0, 1 - (i - cutS) / cutLen));
        if (w <= 0 && i > Math.min(endS, cutS)) break;
        out[i] += amp * w * tone[j]!;
      }
    });
  };
  play(g.first, (s) => ends[s]!, g.ending, g.seed * 10);
  if (g.second) play(g.second, () => g.total, null, g.seed * 10 + 5);
  return out;
}
