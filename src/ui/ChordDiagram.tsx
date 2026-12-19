/**
 * 운지 그림(13_design 3.5): 4줄(왼쪽부터 G·C·E·A, 왼손잡이면 좌우 반전), 5프렛, 너트, 손가락 번호가 든 점,
 * 개방현 작은 원, 뮤트 ×, 바레 막대, baseFret>1이면 "4fr". 크기 62(띠)/110(반주)/150(연습).
 * 시안의 diagram() 함수를 Preact SVG로 옮김(innerHTML 없음).
 * 7차 D2-2: 세 스타일(C 무대 판 · B 운지판·줄 굵기 · A 가는 선)은 같은 마크업에 chords.css의 :root[data-style] 규칙으로 그린다
 * (설정에서 스타일을 바꾸면 다시 그리지 않아도 즉시 맞게). 그래서 판(rect.board)·줄 번호 class(s0~s3)·크기 class(dg-sm/dg-lg)를 늘 넣는다.
 */
import type { ChordShape } from '../music/index.ts';

const NAMES = ['G', 'C', 'E', 'A'];
const r1 = (n: number) => Math.round(n * 10) / 10;

const FINGER = ['', '검지', '중지', '약지', '새끼'];
export function diagramLabel(name: string, shape: Pick<ChordShape, 'frets'> & Partial<Pick<ChordShape, 'fingers'>>): string {
  return `${name} 운지: ` + shape.frets.map((f, i) => {
    const fi = f > 0 ? FINGER[shape.fingers?.[i] ?? 0] : '';
    return `${NAMES[i]} 줄 ${f < 0 ? '뮤트' : f === 0 ? '개방' : `${f}프렛${fi ? ` ${shape.fingers![i]}번 ${fi}` : ''}`}`;
  }).join(', ');
}

/**
 * 그림 좌우 여백(px) [위치 글자 쪽, 반대쪽]. 높은 위치(4fr 등)는 판 옆에 위치 글자가 들어가도록 넓힌다.
 * 작은 그림(100 미만)은 폭이 모자라 글자 쪽만 넓힘(양쪽을 넓히면 줄 간격이 너무 좁아짐).
 */
function pads(size: number, baseFret: number): [number, number] {
  if (baseFret <= 1) return [size * 0.16, size * 0.16];
  return size < 100 ? [size * 0.28, size * 0.1] : [size * 0.22, size * 0.22];
}
/** 줄 사이 간격(px). 코드 상세의 줄별 소리 칸을 줄 위치에 맞출 때 씀 */
export function diagramStringGap(size: number, baseFret = 1): number {
  const [a, b] = pads(size, baseFret);
  return (size - a - b) / 3;
}

export function ChordDiagram({ name, shape, size, lefty = false, highlight = null }: { name: string; shape: ChordShape | undefined; size: number; lefty?: boolean; /** 강조할 줄(코드 상세 '한 줄씩 듣기' 재생 중) */ highlight?: number | null }) {
  const w = size;
  const sizeCls = w < 100 ? 'dg-sm' : 'dg-lg';
  // 12. 19. 대표 요청: 작은 그림에서도 손가락 번호를 보이게. 점 안 글자는 너무 작아(6px) 그림 아래 줄마다 번호 줄을 둔다
  const fingerRow = w < 100 && !!shape ? Math.round(Math.max(16, w * 0.26)) : 0;
  const boardH = Math.round(w * 1.32);
  const h = boardH + fingerRow;
  if (!shape) {
    return (
      <svg class={`dg dg-none ${sizeCls}`} viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`${name} 운지 없음`}>
        <rect class="none-box" x={r1(w * 0.08)} y={r1(w * 0.2)} width={r1(w * 0.84)} height={r1(h - w * 0.3)} rx="6" />
        <text class="none-t" x={r1(w / 2)} y={r1(h / 2 + w * 0.05)} font-size={r1(Math.max(11, w * 0.17))}>운지 없음</text>
      </svg>
    );
  }
  const base = shape.baseFret > 1 ? shape.baseFret : 1;
  const [padLabel, padOther] = pads(w, base);
  const padL = lefty ? padOther : padLabel, padR = lefty ? padLabel : padOther;
  const top = w * 0.3, bottom = boardH - w * 0.16;
  const gap = (w - padL - padR) / 3, fh = (bottom - top) / 5, r = Math.min(gap, fh) * 0.42;
  const colX = (i: number) => padL + gap * (lefty ? 3 - i : i);
  const rowY = (f: number) => top + fh * (f - base + 0.5);
  const showNames = w >= 100;
  const barre = shape.barre;
  const inBarre = (i: number) => !!barre && shape.frets[i] === barre.fret && i >= barre.from && i <= barre.to;
  // 판: 바깥 줄보다 점 반지름만큼 넓게(가장자리 점이 판 밖으로 나가지 않게), 너트(맨 위 선)부터 마지막 프렛 조금 아래까지
  const ov = Math.max(r + gap * 0.08, gap * 0.18);
  const bx = padL - ov, bw = w - padR + ov - bx;
  // 너트(굵은 선)가 판 안에 다 들어오도록 판 위쪽을 너트 두께 절반만큼 올림(C 흰 너트가 밝은 카드 위로 반쯤 사라지지 않게)
  const by = top - (w < 100 ? 1.5 : 2.5), bh = bottom - by + fh * 0.12;

  const els = [];
  els.push(<rect key="board" class="board" x={r1(bx)} y={r1(by)} width={r1(bw)} height={r1(bh)} rx={r1(Math.max(2, w * 0.03))} />);
  if (highlight !== null && highlight >= 0 && highlight <= 3) els.push(<rect key="hl" class="hl" x={r1(colX(highlight) - gap * 0.42)} y={r1(top - fh * 0.35)} width={r1(gap * 0.84)} height={r1(bottom - top + fh * 0.35)} rx="4" />);
  for (let i = 1; i <= 5; i++) els.push(<line key={`f${i}`} class="fr" x1={r1(padL)} x2={r1(w - padR)} y1={r1(top + fh * i)} y2={r1(top + fh * i)} />);
  for (let i = 0; i < 4; i++) els.push(<line key={`s${i}`} class={`st s${i}`} x1={r1(colX(i))} x2={r1(colX(i))} y1={r1(top)} y2={r1(bottom)} />);
  if (base === 1) els.push(<line key="nut" class="nut" x1={r1(padL - 1)} x2={r1(w - padR + 1)} y1={r1(top)} y2={r1(top)} />);
  else {
    els.push(<line key="top" class="fr" x1={r1(padL)} x2={r1(w - padR)} y1={r1(top)} y2={r1(top)} />);
    // 위치 글자는 판 바깥 옆(오른손: 왼쪽, 끝 맞춤 / 왼손: 오른쪽, 시작 맞춤), 'fr'은 작게
    const fs = Math.max(8, w * 0.075);
    const x = lefty ? bx + bw + w * 0.015 : bx - w * 0.015;
    els.push(<text key="bf" class="bf" x={r1(x)} y={r1(top + fh * 0.5)} font-size={r1(fs)} text-anchor={lefty ? 'start' : 'end'}>{base}<tspan font-size={r1(fs * 0.75)}>fr</tspan></text>);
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
    if (showNames) els.push(<text key={`n${i}`} class="sn" x={r1(x)} y={r1(top - fh * 0.8)} font-size={r1(Math.max(11, w * 0.085))}>{NAMES[i]}</text>);
    const markY = showNames ? top - fh * 0.34 : top - r - 4.5;
    if (f === 0) els.push(<circle key={`o${i}`} class="open" cx={r1(x)} cy={r1(markY)} r={r1(r * 0.55)} />);
    else if (f < 0) els.push(<text key={`x${i}`} class="mute" x={r1(x)} y={r1(markY)} font-size={r1(r * 1.4)}>×</text>);
    else if (!inBarre(i)) {
      const y = rowY(f);
      els.push(<circle key={`d${i}`} class="dot" cx={r1(x)} cy={r1(y)} r={r1(r)} />);
      if (shape.fingers[i]) els.push(<text key={`t${i}`} class="fn" x={r1(x)} y={r1(y + 0.5)} font-size={r1(r * 1.25)}>{shape.fingers[i]}</text>);
    }
  });
  if (fingerRow) {
    const fy = boardH + fingerRow * 0.45;
    const fs = Math.max(13, w * 0.21);
    shape.frets.forEach((f, i) => {
      const n = f > 0 ? (shape.fingers[i] || (barre && inBarre(i) ? shape.fingers[barre.from] || 1 : 0)) : 0;
      if (n) els.push(<text key={`fr${i}`} class="fn-row" x={r1(colX(i))} y={r1(fy)} font-size={r1(fs)}>{n}</text>);
    });
  }
  return (
    <svg class={`dg ${sizeCls}`} viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={diagramLabel(name, shape)}>
      {els}
    </svg>
  );
}
