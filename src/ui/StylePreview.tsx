/**
 * 7차 D2-0: 설정 「화면 스타일」 카드의 작은 견본(장식, aria-hidden).
 * 튜너 계기(A 눈금자 · B 반원 바늘 · C LED 칸)와 운지 그림(점 모양·색)을 스타일마다 그린다.
 * 색은 base.css의 .pv 변수(지금 밝기를 따름), 글자는 시스템 글꼴만 써서 다른 스타일 글꼴을 내려받지 않는다.
 */
import type { ThemeStyle } from '../store/types.ts';

function Grid({ x, y, dots }: { x: number; y: number; dots: [number, number][] }) {
  const w = 24, h = 26, gx = w / 3, gy = h / 4;
  return (
    <g class="pv-dg">
      <rect class="pv-board" x={x - 3} y={y - 1} width={w + 6} height={h + 2} rx="2" />
      {[1, 2, 3, 4].map((k) => <line key={`f${k}`} class="pv-fret" x1={x} x2={x + w} y1={y + gy * k} y2={y + gy * k} />)}
      {[0, 1, 2, 3].map((k) => <line key={`s${k}`} class="pv-str" x1={x + gx * k} x2={x + gx * k} y1={y} y2={y + h} />)}
      <line class="pv-nut" x1={x} x2={x + w} y1={y} y2={y} />
      {dots.map(([s, f]) => <circle key={`${s}-${f}`} class="pv-dot" cx={x + gx * s} cy={y + gy * (f - 0.5)} r="3" />)}
    </g>
  );
}

export function StylePreview({ id }: { id: ThemeStyle }) {
  // G7 모양(2·1·2프렛) — 세 견본 모두 같은 데이터
  const dots: [number, number][] = [[1, 2], [2, 1], [3, 2]];
  return (
    <svg class={`pv pv-${id}`} viewBox="0 0 96 64" aria-hidden="true" focusable="false">
      <rect class="pv-bg" x="0" y="0" width="96" height="64" rx="8" />
      {id === 'A' ? (
        <g>
          <text class="pv-note" x="8" y="30">A</text>
          <rect class="pv-zone" x="40" y="40" width="5" height="16" />
          {Array.from({ length: 17 }, (_, i) => <line key={i} class={`pv-tick${i % 4 === 0 ? ' maj' : ''}`} x1={10 + i * 4.75} x2={10 + i * 4.75} y1={i % 4 === 0 ? 42 : 46} y2={i % 4 === 0 ? 56 : 52} />)}
          <rect class="pv-needle" x="50" y="38" width="3" height="20" rx="1.5" />
        </g>
      ) : id === 'B' ? (
        <g>
          <text class="pv-note" x="8" y="30">A</text>
          <path class="pv-arc" d="M14 60 A34 34 0 0 1 82 60" />
          <path class="pv-zone-arc" d="M45.6 26.1 A34 34 0 0 1 50.4 26.1" />
          <line class="pv-needle-l" x1="48" y1="60" x2="52.6" y2="31.3" />
          <circle class="pv-hub" cx="48" cy="60" r="3.5" />
        </g>
      ) : (
        <g>
          <text class="pv-note" x="8" y="30">A</text>
          {Array.from({ length: 11 }, (_, i) => {
            const mid = i === 5, on = i === 6 || i === 7, h = mid ? 18 : 14 - Math.abs(i - 5) * .6;
            return <rect key={i} class={`pv-led${mid ? ' mid' : ''}${on ? ' on' : ''}${i === 7 ? ' head' : ''}`} x={9 + i * 7.3} y={48 - h / 2} width="5" height={h} rx="1.4" />;
          })}
        </g>
      )}
      <Grid x={62} y={8} dots={dots} />
    </svg>
  );
}
