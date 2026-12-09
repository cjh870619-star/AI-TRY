/** 공통 조각: 배너, 대화 상자, 세그먼트(라디오), 스테퍼, 코드 이름 활자 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Icon } from './Icons.tsx';

export function Banner({ kind, icon, title, children, testid }: { kind: 'bad' | 'unsure' | 'info' | 'ok'; icon?: string; title: string; children?: ComponentChildren; testid?: string }) {
  const ic = icon ?? (kind === 'bad' ? 'i-bad' : kind === 'unsure' ? 'i-unsure' : kind === 'ok' ? 'i-ok' : 'i-help');
  return (
    <div class={`banner ${kind}`} role={kind === 'bad' ? 'alert' : 'status'} data-testid={testid}>
      <Icon id={ic} />
      <div><b>{title}</b>{children}</div>
    </div>
  );
}

export function Dialog({ title, children, onClose, testid }: { title: string; children: ComponentChildren; onClose: () => void; testid?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.querySelector<HTMLElement>('input, button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <div class="scrim" onClick={onClose} />
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} data-testid={testid}>
        <div class="grab" />
        <h3>{title}</h3>
        {children}
      </div>
    </>
  );
}

export function Seg<T extends string>({ label, value, options, onChange, testid }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testid?: string }) {
  return (
    <div class="seg" role="radiogroup" aria-label={label} data-testid={testid}>
      {options.map((o, i) => (
        <button type="button" role="radio" aria-checked={o.value === value} key={o.value} onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            // 7차: 라디오 화살표 키(다음·이전, 끝에서 돌아감). 누름·탭 이동은 그대로
            const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const j = (i + step + options.length) % options.length;
            onChange(options[j]!.value);
            ((e.currentTarget as HTMLElement).parentElement?.children[j] as HTMLElement | undefined)?.focus();
          }}>{o.label}</button>
      ))}
    </div>
  );
}

export function Stepper({ value, unit, min, max, onChange, downLabel, upLabel, format, testid, step = 1 }: {
  value: number; unit: string; min: number; max: number; onChange: (v: number) => void;
  downLabel: string; upLabel: string; format?: (v: number) => string; testid?: string; step?: number;
}) {
  return (
    <div class="stepper" data-testid={testid}>
      <button type="button" class="btn" aria-label={downLabel} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><Icon id="i-minus" /></button>
      <div class="v num" aria-live="polite"><span data-testid={testid ? `${testid}-value` : undefined}>{format ? format(value) : value}</span><small>{unit}</small></div>
      <button type="button" class="btn" aria-label={upLabel} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}><Icon id="i-plus" /></button>
    </div>
  );
}

/** 코드 이름 활자: 근음 크게, 단조 m은 같은 줄, 나머지 성질은 위첨자(13_design 2.4) */
export function ChordText({ display, class: cls }: { display: string; class?: string }) {
  const m = /^([A-G][♯♭]?)(m(?!aj))?(.*)$/.exec(display);
  if (!m) return <span class={`cn ${cls ?? ''}`}>{display}</span>;
  const root = m[1].length > 1 ? <>{m[1][0]}<span class="acc">{m[1].slice(1)}</span></> : m[1];
  return <span class={`cn ${cls ?? ''}`}>{root}{m[2] ?? ''}{m[3] ? <i>{m[3]}</i> : null}</span>;
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
}
