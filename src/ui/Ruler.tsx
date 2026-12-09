// 튜너 계기(7차 D2-1): 센트 → 위치 계산은 하나, 그림은 스타일마다 하나씩.
// A 모노 계측 = 선형 눈금자(2.5센트 눈금, ±3 맞음 띠, 굵은 막대 바늘)
// B 공방 노래책 = 반원 바늘(±62°, 맞음 호, 로즈우드 축)
// C 무대 조명 = LED 21칸(5센트 간격, 가운데 칸 윤곽 + 위 삼각 표식, 현재 칸 발광, 가운데까지 옅게)
// 바깥 <svg>의 data-testid·역할·aria-label은 세 변형이 같다(e2e·읽기 프로그램은 스타일과 무관).
import { useStyle } from './theme.ts';

export type GaugeJudge = 'ok' | 'unsure' | 'na';
export const LED_COUNT = 21;
const SPAN = 50; // ±50센트
const ARC = 62; // B 바늘 최대 각도

/** ±50센트를 −1..1로(밖은 끝으로). 값이 없으면 null */
export function centsUnit(c: number | null): number | null {
  if (c === null || !Number.isFinite(c)) return null;
  return Math.max(-1, Math.min(1, c / SPAN));
}
/** A: 선형 위치 */
export function linearX(c: number, left: number, right: number): number {
  return left + ((centsUnit(c)! + 1) / 2) * (right - left);
}
/** B: 바늘 각도(도, 0 = 위, 양수 = 오른쪽·높음) */
export function arcAngle(c: number): number {
  const u = centsUnit(c)!;
  return u === 0 ? 0 : u * ARC;
}
/**
 * C: 켜질 칸 번호(0..20, 가운데 10).
 * 7차 재작업: 판정이 '맞음'(tunerView status ok·intune = 엔진 ±OK_CENTS 안)이면 반드시 가운데 칸 — 반올림으로 옆 칸이 켜지지 않게.
 * 맞음이 아니면 5센트 칸 반올림(높음·낮음은 |c| > 3이라 늘 가운데 밖 같은 쪽 칸).
 */
export function ledIndex(c: number, inZone = false): number {
  const half = (LED_COUNT - 1) / 2;
  if (inZone) return half;
  return Math.round(centsUnit(c)! * half) + half;
}
/** 튜너 상태 → 판정 색 묶음(format.ts tunerView의 status) */
export function judgeOf(status: string | undefined): GaugeJudge {
  if (status === 'intune' || status === 'ok') return 'ok';
  if (status === 'low' || status === 'high' || status === 'far') return 'unsure';
  return 'na';
}

const fmt = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

interface GaugeProps {
  cents: number | null;
  off: boolean;
  /** tunerView status(판정 색). 없으면 off 여부로 */
  status?: string;
  /** 튜너 시작 전(대기): 위치 표시(바늘·켜진 칸)를 그리지 않음 */
  standby?: boolean;
}

export function Ruler({ cents, off, status, standby = false }: GaugeProps) {
  const style = useStyle();
  const has = !standby && !off && cents !== null;
  const judge: GaugeJudge = standby ? 'na' : judgeOf(status ?? (has ? 'ok' : 'none'));
  const p = { cents: has ? cents : null, standby, off: off || cents === null, ok: has && judge === 'ok' };
  const body = style === 'A' ? <Linear {...p} /> : style === 'B' ? <Arc {...p} /> : <Leds {...p} />;
  const vb = style === 'A' ? '0 0 358 128' : style === 'B' ? '0 0 358 204' : '0 0 358 128';
  return (
    <svg class={`ruler gauge gauge-${style}${off || cents === null ? ' off' : ''}${standby ? ' standby' : ''}`}
      viewBox={vb} width="100%" role="img" data-testid="tuner-gauge" data-variant={style} data-judge={judge}
      aria-label={off || cents === null ? '신호 없음' : `센트 오차 ${Math.round(cents)}`}>
      {body}
    </svg>
  );
}

interface Part { cents: number | null; standby: boolean; off: boolean; /** 판정 '맞음'(C는 가운데 칸) */ ok: boolean }

/** A 모노 계측: 선형 눈금자 */
function Linear({ cents, standby, off }: Part) {
  const L = 16, R = 342, MID = 58;
  const ticks = [];
  for (let k = -20; k <= 20; k++) {
    const v = k * 2.5;
    const maj = v % 25 === 0, mid = !maj && v % 5 === 0;
    const len = maj ? 64 : mid ? 36 : 22;
    const x = linearX(v, L, R);
    ticks.push(<line key={k} class={`tk${maj ? ' maj' : mid ? ' mid' : ''}`} x1={x} x2={x} y1={MID - len / 2} y2={MID + len / 2} />);
    if (maj) ticks.push(<text key={`t${k}`} class="lab" x={x} y={120}>{fmt(v)}</text>);
  }
  const nx = linearX(cents ?? 0, L, R);
  return (
    <>
      <text class="side" x={L - 2} y={12} text-anchor="start">낮음</text>
      <text class="side" x={R + 2} y={12} text-anchor="end">높음</text>
      <rect class="zone" x={linearX(-3, L, R)} y={22} width={linearX(3, L, R) - linearX(-3, L, R)} height={72} rx={3} />
      {ticks}
      {standby ? null : <rect class={`needle${off ? ' idle' : ''}`} x={nx - 3} y={18} width={6} height={80} rx={3} />}
    </>
  );
}

/** B 공방 노래책: 반원 바늘 */
function Arc({ cents, standby, off }: Part) {
  const cx = 179, cy = 184;
  const pt = (deg: number, r: number) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)] as const;
  const arc = (a0: number, a1: number, r: number) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
  const ticks = [];
  for (let v = -50; v <= 50; v += 5) {
    const maj = v % 25 === 0;
    const a = arcAngle(v);
    const [x0, y0] = pt(a, maj ? 118 : 128), [x1, y1] = pt(a, 148);
    ticks.push(<line key={v} class={`tk${maj ? ' maj' : ''}`} x1={x0} y1={y0} x2={x1} y2={y1} />);
  }
  const [lx, ly] = pt(-ARC, 86), [rx, ry] = pt(ARC, 86);
  return (
    <>
      <path class="rim" d={arc(-68, 68, 158)} />
      <path class="rim-in" d={arc(-58, 58, 108)} />
      <path class="zone" d={arc(arcAngle(-3), arcAngle(3), 138)} />
      {ticks}
      <text class="lab" x={cx} y={16}>0</text>
      <text class="lab" x={lx + 8} y={ly + 14}>−50</text>
      <text class="lab" x={rx - 8} y={ry + 14}>+50</text>
      <text class="side" x={4} y={198} text-anchor="start">낮음</text>
      <text class="side" x={354} y={198} text-anchor="end">높음</text>
      {standby ? null : <line class={`needle${off ? ' idle' : ''}`} x1={cx} y1={cy} x2={cx} y2={cy - 146} style={`transform: rotate(${arcAngle(cents ?? 0).toFixed(2)}deg)`} />}
      <circle class="hub" cx={cx} cy={cy} r={12} />
      {standby ? null : <circle class="hub-dot" cx={cx} cy={cy} r={5} />}
    </>
  );
}

/** C 무대 조명: LED 21칸 */
function Leds({ cents, standby, ok }: Part) {
  const L = 14, R = 344, step = (R - L) / LED_COUNT, w = step - 4.5, MID = 60;
  const lit = standby || cents === null ? -1 : ledIndex(cents, ok);
  const c0 = (LED_COUNT - 1) / 2;
  const cells = [];
  for (let i = 0; i < LED_COUNT; i++) {
    const h = 78 - Math.abs(i - c0) * 2;
    const trail = lit >= 0 && i !== lit && i !== c0 && (lit > c0 ? i > c0 && i < lit : i < c0 && i > lit);
    cells.push(<rect key={i} class={`led${i === c0 ? ' center' : ''}${i === lit ? ' lit' : ''}${trail ? ' trail' : ''}`}
      x={L + i * step + 2.25} y={MID - h / 2} width={w} height={h} rx={3} />);
  }
  const mx = L + c0 * step + step / 2;
  return (
    <>
      <polygon class="mark" points={`${mx - 7},16 ${mx + 7},16 ${mx},6`} />
      {cells}
      <text class="side" x={L} y={120} text-anchor="start">낮음</text>
      <text class="lab" x={mx} y={120}>0</text>
      <text class="side" x={R} y={120} text-anchor="end">높음</text>
    </>
  );
}
