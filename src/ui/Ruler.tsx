// Cent ruler with needle (design 3.1): -50..+50, 5-cent ticks, ±25 major, ±3 zone.
export function Ruler({ cents, off }: { cents: number | null; off: boolean }) {
  const W = 358, H = 150, L = 22, R = W - 22;
  const x = (v: number) => L + ((v + 50) / 100) * (R - L);
  const ticks = [];
  for (let v = -50; v <= 50; v += 5) {
    const maj = v % 25 === 0;
    const len = v === 0 ? 60 : maj ? 40 : 22;
    ticks.push(<line key={v} class={`tk${maj ? ' maj' : ''}`} x1={x(v)} x2={x(v)} y1={62 - len / 2} y2={62 + len / 2} />);
    if (maj) ticks.push(<text key={`t${v}`} x={x(v)} y={132}>{v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0'}</text>);
  }
  const nx = x(off || cents === null ? 0 : Math.max(-50, Math.min(50, cents)));
  return (
    <svg class={`ruler${off ? ' off' : ''}`} viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
      aria-label={off || cents === null ? '신호 없음' : `센트 오차 ${Math.round(cents)}`}>
      <rect class="zone" x={x(-3)} y={14} width={x(3) - x(-3)} height={96} rx={4} />
      {ticks}
      <text x={L + 6} y={10} style="text-anchor:start">낮음</text>
      <text x={R - 6} y={10} style="text-anchor:end">높음</text>
      <line class="needle" x1={nx} x2={nx} y1={18} y2={106} />
      <circle class="hub" cx={nx} cy={112} r={8} />
    </svg>
  );
}
