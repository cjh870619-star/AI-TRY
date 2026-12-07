/** 가사 위 코드 렌더(시안 6): 코드+가사 조각을 inline-flex 세로 묶음으로(white-space: pre, 한글 폭 자연 정렬). 텍스트 노드만 사용 */
import { useEffect, useRef, useState } from 'preact/hooks';

/** 긴 악보는 처음 FIRST줄만 바로 그리고 나머지는 STEP줄씩 나눠 그린다(한 번에 수천 줄 렌더로 화면이 멈추지 않게, 보안 r2 N3) */
const FIRST = 150;
const STEP = 300;
import type { SheetBars, SheetLine, ViewRange } from './song-view.ts';

/**
 * current = 반주 중인 줄(ChordPro lines 인덱스). 바뀌면 그 줄을 강조하고 화면 가운데로 스크롤
 * bars·range(4차 구간 반복): range 안 코드 부분을 강조, showBars면 코드 위에 마디 번호
 */
export function SheetLines({ lines, max, current, bars, range, showBars }: {
  lines: SheetLine[]; max?: number; current?: number;
  bars?: SheetBars['parts']; range?: ViewRange | null; showBars?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(FIRST);
  const scrolledFor = useRef<number | null>(null);
  useEffect(() => { setLimit(FIRST); }, [lines]);
  useEffect(() => {
    if (max !== undefined || limit >= lines.length) return;
    const t = setTimeout(() => setLimit((n) => n + STEP), 16);
    return () => clearTimeout(t);
  }, [limit, lines, max]);
  // 반주 중인 줄이 아직 안 그린 곳이면 거기까지 그린다
  useEffect(() => {
    if (current === undefined || current < 0) return;
    const at = lines.findIndex((l) => l.kind === 'lyrics' && l.src === current);
    if (at >= limit) setLimit(at + STEP);
  }, [current]);
  useEffect(() => {
    if (current === undefined || current < 0) return;
    const el = ref.current?.querySelector<HTMLElement>(`[data-src="${current}"]`);
    if (!el || scrolledFor.current === current) return;
    scrolledFor.current = current;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [current, limit]);
  const out = [];
  let lyricCount = 0;
  const n = max !== undefined ? lines.length : Math.min(lines.length, limit);
  for (let i = 0; i < n; i++) {
    const l = lines[i]!;
    if (l.kind === 'section') out.push(<div class="sec" key={i}>{l.text}</div>);
    else if (l.kind === 'raw') out.push(<pre class="raw" key={i}>{l.text}</pre>);
    else if (l.kind === 'empty') out.push(<div class="gap" key={i} />);
    else {
      if (max !== undefined && lyricCount >= max) break;
      lyricCount++;
      out.push(
        <div class={`ln${current === l.src ? ' now' : ''}`} key={i} data-src={l.src} aria-current={current === l.src ? 'true' : undefined}>
          {l.parts.map((p, j) => {
            const info = p.chord && bars ? bars.get(`${l.src}:${j}`) : undefined;
            const inRange = !!(info && range && info.covers.some((n) => n >= range[0] && n <= range[1]));
            return (
            <span class={`cw${inRange ? ' rg-in' : ''}`} key={j} data-bars={info ? info.starts.join(',') : undefined}>
              {showBars && bars ? <i class="rg-no" aria-hidden={info ? undefined : 'true'}>{info ? info.starts.join('·') : ''}</i> : null}
              <b class={p.chord?.easy ? 'easy' : undefined} data-chord={p.chord?.name} title={p.chord?.easy ? `쉬운 코드 (원래 ${p.chord.original})` : undefined}>{p.chord ? p.chord.display : ''}</b>
              {p.text === '' ? ' ' : p.text}
            </span>
            );
          })}
        </div>,
      );
    }
  }
  return <div ref={ref} class="lines" data-rendered={n >= lines.length ? "all" : String(n)}>{out}</div>;
}
