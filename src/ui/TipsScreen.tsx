/**
 * '알아두기'(대표 요청 12. 19.): 스트로크 연주법·우쿨렐레 기초를 카드로. 목록 → 카드(이전·다음).
 * 패턴 카드는 반주 재생기로 C코드를 두 마디 되풀이하며 지금 칠 칸(↓·↑)을 표시한다.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './Icons.tsx';
import { track } from '../analytics/index.ts';
import { strumPattern } from './strum.ts';
import { AccompPlayer, clampTempo, type PositionInfo, type PlayerSnapshot } from '../accomp/index.ts';
import { TIPS, TIP_GROUPS, type Tip, type TipBlock } from '../tips/tips-content.ts';
import type { Tuning } from '../music/shapes.ts';
import './songbook.css';
import './styles/tips.css';

export function TipsScreen({ initial, tuning, onBack, backLabel = '라이브러리' }: {
  /** 바로 열 카드 id(곡 화면의 '이 패턴 치는 법' 등) */
  initial?: string;
  tuning: Tuning;
  onBack: () => void;
  backLabel?: string;
}) {
  const [open, setOpen] = useState<string | null>(initial && TIPS.some((t) => t.id === initial) ? initial : null);
  const fromOutside = useRef(!!open);
  // 12. 19. 대표 의견(너무 늘어놓음): 묶음은 접어 두고 머리 카드를 눌러 펼친다. 글을 보고 돌아와도 펼친 상태 유지
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (g: string) => setShown((cur) => { const n = new Set(cur); if (n.has(g)) n.delete(g); else n.add(g); return n; });
  const i = open ? TIPS.findIndex((t) => t.id === open) : -1;
  const tip = i >= 0 ? TIPS[i] : undefined;

  if (tip) {
    const prev = TIPS[i - 1], next = TIPS[i + 1];
    const back = () => { if (fromOutside.current) onBack(); else { setShown((cur) => new Set(cur).add(tip.group)); setOpen(null); } };
    return (
      <div class="screen tips-screen tips" data-testid="tip-screen" data-id={tip.id}>
        <header class="appbar">
          <button type="button" class="btn ghost" data-testid="tip-back" onClick={back}><Icon id="i-back" />{fromOutside.current ? backLabel : '알아두기'}</button>
          <span class="appbar-gap" />
        </header>
        <div class="body">
          <p class="tip-group">{TIP_GROUPS.find((g) => g.id === tip.group)?.title}</p>
          {tip.emoji ? <span class="tip-hero" aria-hidden="true">{tip.emoji}</span> : null}
          <h1 class="tip-title">{tip.title}</h1>
          {tip.body.map((b, k) => <TipBlockView key={`${tip.id}-${k}`} b={b} tuning={tuning} />)}
          <nav class="tip-nav" aria-label="다른 글">
            {prev ? <button type="button" class="btn ghost" data-testid="tip-prev" onClick={() => { fromOutside.current = false; setOpen(prev.id); }}><Icon id="i-back" />{prev.title}</button> : <span />}
            {next ? <button type="button" class="btn ghost tip-next" data-testid="tip-next" onClick={() => { fromOutside.current = false; setOpen(next.id); }}>{next.title}<Icon id="i-chev" class="chev" /></button> : <span />}
          </nav>
        </div>
      </div>
    );
  }

  return (
    <div class="screen tips-screen tips" data-testid="tips-screen">
      <header class="appbar">
        <button type="button" class="btn ghost" onClick={onBack}><Icon id="i-back" />{backLabel}</button>
        <h1 class="small">알아두기</h1>
        <span class="appbar-gap" />
      </header>
      <div class="body">
        {TIP_GROUPS.map((g) => {
          const list = TIPS.filter((t) => t.group === g.id);
          return (
            <section key={g.id} class={`tip-sec tip-sec-${g.id}${shown.has(g.id) ? ' open' : ''}`}>
              <button type="button" class="tip-head" data-testid={`tips-head-${g.id}`} aria-expanded={shown.has(g.id)} aria-controls={`tips-${g.id}`} onClick={() => toggle(g.id)}>
                <span class="tip-head-emoji" aria-hidden="true">{g.emoji}</span>
                <span class="grow"><b>{g.title}</b><small>{g.desc} · {list.length}편</small></span>
                <Icon id="i-chev" class="tip-head-chev" />
              </button>
              {shown.has(g.id) ? <ul class="list" id={`tips-${g.id}`} data-testid={`tips-${g.id}`}>
                {list.map((t) => {
                  const pn = /^패턴 (\d)\. (.*)$/.exec(t.title);
                  const lead = /^([↓↑](?:[↓↑ ]*[↓↑])?)\s+(.*)$/.exec(t.lead);
                  return (
                    <li class="row" key={t.id}>
                      <button type="button" class="row-main" data-testid="tip-row" data-id={t.id} onClick={() => { fromOutside.current = false; setOpen(t.id); }}>
                        {pn ? <span class="tip-ico tip-ico-n" aria-hidden="true">{pn[1]}</span> : <span class="tip-ico" aria-hidden="true">{t.emoji}</span>}
                        <span class="grow">
                          <span class="t">{pn ? pn[2] : t.title}</span>
                          {lead ? <small class="s"><span class="tip-arrows">{lead[1]}</span>{lead[2]}</small> : <small class="s">{t.lead}</small>}
                        </span>
                        <Icon id="i-chev" class="chev" />
                      </button>
                    </li>
                  );
                })}
              </ul> : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function TipBlockView({ b, tuning }: { b: TipBlock; tuning: Tuning }) {
  if ('p' in b) return <p class="tip-p">{b.p}</p>;
  if ('note' in b) return <p class="tip-note"><Icon id="i-help" />{b.note}</p>;
  if ('steps' in b) return <ul class="tip-steps">{b.steps.map((s, k) => <li key={k}>{s}</li>)}</ul>;
  if ('links' in b) {
    return (
      <div class="tip-links">
        {b.links.map((l) => (
          <a key={l.id} class="btn block" href={l.href} target="_blank" rel="noopener noreferrer" data-testid={`tip-link-${l.id}`}
            onClick={() => track('map-search-open')}>{l.label}</a>
        ))}
      </div>
    );
  }
  return <PatternDemo id={b.pattern} timeSig={b.timeSig} bpm={b.bpm} tuning={tuning} />;
}

/** 패턴 따라 치기: 화살표 줄 + 재생/멈춤 + 빠르기. 재생 중에는 지금 칠 칸을 강조 */
export function PatternDemo({ id, timeSig, bpm: bpm0, tuning }: { id: string; timeSig: '4/4' | '3/4' | '6/8'; bpm: number; tuning: Tuning }) {
  const pat = strumPattern(id, timeSig);
  const player = useRef<AccompPlayer | null>(null);
  const [snap, setSnap] = useState<PlayerSnapshot | null>(null);
  const [bpm, setBpm] = useState(bpm0);
  const [cell, setCell] = useState(-1);
  const half = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const get = () => {
    if (!player.current) {
      const p = new AccompPlayer();
      p.load({ chordpro: '[C] [C]', timeSig, bpm, strumPatternId: id }, { tuning });
      p.setLoop([0, 1]);
      p.subscribe(setSnap);
      p.onPosition((pos: PositionInfo) => {
        if (half.current) clearTimeout(half.current);
        if (pos.countIn || pos.beat < 1) { setCell(-1); return; }
        const c = (pos.beat - 1) * 2;
        setCell(c);
        half.current = setTimeout(() => setCell(c + 1), (60_000 / bpmRef.current) / 2);
      });
      player.current = p;
    }
    return player.current;
  };
  useEffect(() => () => { if (half.current) clearTimeout(half.current); player.current?.dispose(); }, []);

  const playing = snap?.status === 'playing';
  useEffect(() => { if (!playing) { if (half.current) clearTimeout(half.current); setCell(-1); } }, [playing]);
  const changeBpm = (d: number) => {
    const b = clampTempo(bpm + d);
    setBpm(b);
    player.current?.setTempo(b);
  };

  return (
    <div class="tip-demo" data-testid="pattern-demo" data-pattern={id} data-status={snap?.status ?? 'idle'}>
      <ol class="tip-cells" aria-label={`스트로크 패턴 ${pat.name}`}>
        {pat.cells.map((c, k) => (
          <li key={k} class={`${c.dir ? '' : 'rest'}${k === cell ? ' now' : ''}`} data-now={k === cell ? '1' : undefined}
            aria-label={c.dir === 'D' ? '다운' : c.dir === 'U' ? '업' : '쉼'}>
            <b>{c.dir === 'D' ? '↓' : c.dir === 'U' ? '↑' : '·'}</b><small>{c.label}</small>
          </li>
        ))}
      </ol>
      <div class="tip-demo-ctl">
        <button type="button" class="btn primary" data-testid="pattern-play" onClick={() => void get().toggle()}>
          <Icon id={playing ? 'i-pause' : 'i-play'} />{playing ? '멈춤' : 'C코드로 들어 보기'}
        </button>
        <span class="tip-bpm">
          <button type="button" class="step" aria-label="느리게" data-testid="pattern-slower" onClick={() => changeBpm(-5)}>−</button>
          <b data-testid="pattern-bpm">{bpm}</b> BPM
          <button type="button" class="step" aria-label="빠르게" onClick={() => changeBpm(5)}>+</button>
        </span>
      </div>
      <p class="tip-demo-hint">소리에 맞춰 손을 위아래로 계속 움직여 보세요. 점(·) 칸에서는 손만 지나갑니다.</p>
    </div>
  );
}
