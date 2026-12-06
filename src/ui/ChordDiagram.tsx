/**
 * 운지 그림(13_design 3.5): 4줄(왼쪽부터 G·C·E·A, 왼손잡이면 좌우 반전), 5프렛, 너트, 손가락 번호가 든 점,
 * 개방현 작은 원, 뮤트 ×, 바레 막대, baseFret>1이면 "4fr". 크기 62(띠)/110(반주)/150(연습).
 * 시안의 diagram() 함수를 Preact SVG로 옮김(innerHTML 없음).
 */
import type { ChordShape } from '../music/index.ts';

const NAMES = ['G', 'C', 'E', 'A'];
const r1 = (n: number) => Math.round(n * 10) / 10;

export function diagramLabel(name: string, shape: Pick<ChordShape, 'frets'>): string {
  return `${name} 운지: ` + shape.frets.map((f, i) => `${NAMES[i]} 줄 ${f < 0 ? '뮤트' : f === 0 ? '개방' : f + '프렛'}`).join(', ');
}

export function ChordDiagram({ name, shape, size, lefty = false, highlight = null }: { name: string; shape: ChordShape | undefined; size: number; lefty?: boolean; /** 강조할 줄(코드 상세 '한 줄씩 듣기' 재생 중) */ highlight?: number | null }) {
  const w = size;
  const h = Math.round(w * 1.32);
  if (!shape) {
    return (
      <svg class="dg dg-none" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`${name} 운지 없음`}>
        <rect class="none-box" x={r1(w * 0.08)} y={r1(w * 0.2)} width={r1(w * 0.84)} height={r1(h - w * 0.3)} rx="6" />
        <text class="none-t" x={r1(w / 2)} y={r1(h / 2 + w * 0.05)} font-size={r1(Math.max(11, w * 0.17))}>운지 없음</text>
      </svg>
    );
  }
  const padX = w * 0.16, top = w * 0.3, bottom = h - w * 0.16;
  const gap = (w - padX * 2) / 3, fh = (bottom - top) / 5, r = Math.min(gap, fh) * 0.42;
  const base = shape.baseFret > 1 ? shape.baseFret : 1;
  const colX = (i: number) => padX + gap * (lefty ? 3 - i : i);
  const rowY = (f: number) => top + fh * (f - base + 0.5);
  const showNames = w >= 100;
  const barre = shape.barre;
  const inBarre = (i: number) => !!barre && shape.frets[i] === barre.fret && i >= barre.from && i <= barre.to;

  const els = [];
  if (highlight !== null && highlight >= 0 && highlight <= 3) els.push(<rect key="hl" class="hl" x={r1(colX(highlight) - gap * 0.42)} y={r1(top - fh * 0.35)} width={r1(gap * 0.84)} height={r1(bottom - top + fh * 0.35)} rx="4" />);
  for (let i = 1; i <= 5; i++) els.push(<line key={`f${i}`} class="fr" x1={r1(padX)} x2={r1(w - padX)} y1={r1(top + fh * i)} y2={r1(top + fh * i)} />);
  for (let i = 0; i < 4; i++) els.push(<line key={`s${i}`} class="st" x1={r1(padX + gap * i)} x2={r1(padX + gap * i)} y1={r1(top)} y2={r1(bottom)} />);
  if (base === 1) els.push(<line key="nut" class="nut" x1={r1(padX - 1)} x2={r1(w - padX + 1)} y1={r1(top)} y2={r1(top)} />);
  else {
    els.push(<line key="top" class="fr" x1={r1(padX)} x2={r1(w - padX)} y1={r1(top)} y2={r1(top)} />);
    els.push(<text key="bf" class="bf" x={r1(lefty ? w - padX * 0.5 : padX * 0.5)} y={r1(top + fh * 0.5)} font-size={r1(Math.max(9, w * 0.13))}>{base}fr</text>);
  }
  if (barre) {
    const xa = Math.min(colX(barre.from), colX(barre.to)), xb = Math.max(colX(barre.from), colX(barre.to));
    const y = rowY(barre.fret);
    els.push(<rect key="barre" class="barre" x={r1(xa - r)} y={r1(y - r)} width={r1(xb - xa + 2 * r)} height={r1(2 * r)} rx={r1(r)} />);
    const fi = shape.fingers[barre.from] || 1;
    els.push(<text key="barre-n" class="fn" x={r1((xa + xb) / 2)} y={r1(y + 0.5)} font-size={r1(r * 1.25)}>{fi}</text>);
  }
  shape.frets.forEach((f, i) => {
    const x = colX(i);
    if (showNames) els.push(<text key={`n${i}`} class="sn" x={r1(x)} y={r1(top - fh * 0.75)} font-size={r1(Math.max(11, w * 0.085))}>{NAMES[i]}</text>);
    const markY = showNames ? top - fh * 0.25 : top - r - 3;
    if (f === 0) els.push(<circle key={`o${i}`} class="open" cx={r1(x)} cy={r1(markY)} r={r1(r * 0.55)} />);
    else if (f < 0) els.push(<text key={`x${i}`} class="mute" x={r1(x)} y={r1(markY)} font-size={r1(r * 1.4)}>×</text>);
    else if (!inBarre(i)) {
      const y = rowY(f);
      els.push(<circle key={`d${i}`} class="dot" cx={r1(x)} cy={r1(y)} r={r1(r)} />);
      if (shape.fingers[i]) els.push(<text key={`t${i}`} class="fn" x={r1(x)} y={r1(y + 0.5)} font-size={r1(r * 1.25)}>{shape.fingers[i]}</text>);
    }
  });
  return (
    <svg class="dg" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={diagramLabel(name, shape)}>
      {els}
    </svg>
  );
}
