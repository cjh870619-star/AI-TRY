/**
 * 연습 결과 글 요약(대표 요청 12. 18.): 결과 화면 맨 위에 '어땠는지'와 '무엇을 조금 더 하면 되는지'를 글로.
 * 판정 목록 → 한 줄 총평 + 고칠 점(최대 3개). 순수 함수(Node 시험 가능).
 */
import type { Judgment } from '../dsp/eval/index.ts';
import { summarizeJudgments } from './model.ts';

export type FeedbackTone = 'great' | 'good' | 'work' | 'quiet';
export interface PracticeFeedback {
  tone: FeedbackTone;
  headline: string;
  /** 고칠 점(중요한 것부터, 최대 3개). 잘했으면 다음 도전 1개 */
  points: string[];
  /** 같은 곡 지난번과 비교 한 줄(기록이 있을 때) */
  progress?: string;
  /** 리텐션 1차 ④: 지난번보다 오른 항목('코드'·'박자'). 선생님께 보내는 글에 숫자 없이 쓴다 */
  improved?: ('코드' | '박자')[];
}

const STRING_NAME = ['G', 'C', 'E', 'A']; // strings[0] = 4번 줄
const pct = (x: number) => `${Math.round(x * 100)}%`;
const josa = (word: string, withBatchim: string, without: string) => {
  const c = word.charCodeAt(word.length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? withBatchim : without;
  // 코드 이름 읽기: 7(세븐)·9(나인)·⁷·⁹는 받침 있음, 알파벳(씨·지·에이…)·m(마이너)은 받침 없음
  return /[79⁷⁹]$/.test(word) ? withBatchim : without;
};

export function practiceFeedback(list: readonly Judgment[], opts: {
  display?: (chord: string) => string; timingOnly?: boolean;
  previous?: { chordMatchRate: number; timingOkRate: number };
  /** 리텐션 1차 ③: 내려갔을 때 대신 보일 '몇 번째·가장 좋았던 기록'(song-history.ts songRecordOf) */
  record?: { nth: number; best: { label: string; pct: number; date: string } | null };
} = {}): PracticeFeedback {
  const show = opts.display ?? ((c: string) => c);
  const n = list.length;
  if (!n) return { tone: 'quiet', headline: '판정할 박이 없었습니다.', points: ['클릭 4번이 끝난 뒤 박마다 아래로 한 번 쳐 보세요.'] };
  const s = summarizeJudgments([...list]);
  const cr = opts.timingOnly ? null : s.chord.rate;
  const tr = s.timing.rate ?? 0;
  const missedRate = s.timing.missed / n;

  let tone: FeedbackTone;
  let headline: string;
  if (missedRate >= 0.6) {
    tone = 'quiet';
    headline = `소리를 거의 듣지 못했습니다(${n}박 중 ${s.timing.missed}박 놓침).`;
  } else if ((cr === null || cr >= 0.85) && tr >= 0.8) {
    tone = 'great';
    headline = cr === null ? `아주 잘했습니다! 박자가 ${pct(tr)} 정확합니다.` : `아주 잘했습니다! 코드 ${pct(cr)}, 박자 ${pct(tr)}로 안정적입니다.`;
  } else if ((cr === null || cr >= 0.6) && tr >= 0.5) {
    tone = 'good';
    headline = cr === null ? `좋습니다. 박자 ${pct(tr)}, 조금만 다듬으면 됩니다.` : `좋습니다. 코드 ${pct(cr)}, 박자 ${pct(tr)}. 조금만 다듬으면 됩니다.`;
  } else {
    tone = 'work';
    headline = cr === null ? `박자 ${pct(tr)}. 처음엔 누구나 어렵습니다. 천천히 다시 해 봐요.` : `코드 ${pct(cr)}, 박자 ${pct(tr)}. 처음엔 누구나 어렵습니다. 천천히 다시 해 봐요.`;
  }

  const points: string[] = [];
  if (tone === 'quiet') {
    points.push('휴대폰을 악기 가까이(30~50cm) 두고, 박마다 조금 세게 쳐 보세요.');
    points.push("마이크 권한이 꺼져 있지 않은지, 이어폰 마이크가 연결돼 있지 않은지 확인하세요.");
    return { tone, headline, points };
  }

  // 1) 놓친 박
  if (missedRate >= 0.25) points.push(`놓친 박이 ${s.timing.missed}박입니다. 코드를 정확히 잡기보다 박마다 한 번씩 치는 것부터 맞춰 보세요. '느리게 다시'로 빠르기를 낮추면 쉬워집니다.`);

  // 2) 코드 바꾸는 첫 박
  let changeN = 0, changeBad = 0;
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1]!, b = list[i]!;
    if (!b.expected || b.expected === a.expected) continue;
    changeN++;
    if (b.chord === 'mismatch' || b.timing === 'missed' || b.timing === 'late') changeBad++;
  }
  if (changeN >= 2 && changeBad / changeN >= 0.5) points.push(`코드가 바뀌는 첫 박에서 ${changeN}번 중 ${changeBad}번 늦거나 틀렸습니다. 연습 화면의 '다음' 코드를 보고 한 박 먼저 손가락을 옮길 준비를 하세요.`);

  // 3) 가장 많이 틀린 코드
  if (!opts.timingOnly) {
    const miss = new Map<string, number>();
    for (const j of list) if (j.chord === 'mismatch' && j.expected) miss.set(j.expected, (miss.get(j.expected) ?? 0) + 1);
    const worst = [...miss.entries()].sort((a, b) => b[1] - a[1])[0];
    if (worst && worst[1] >= 2) {
      const name = show(worst[0]);
      points.push(`${name} 코드에서 ${worst[1]}번 틀렸습니다. 코드 탭에서 ${name}${josa(name, '을', '를')} 눌러 잡는 법을 확인하고, '코드 확인'으로 한 번 쳐 보세요.`);
    }
  }

  // 4) 박자 치우침
  const offN = s.timing.early + s.timing.late;
  if (offN / n >= 0.2) {
    if (s.timing.early >= s.timing.late * 2) points.push(`치는 때가 조금 빠릅니다(빠름 ${s.timing.early}박). 클릭 소리를 끝까지 듣고 그 순간에 치세요.`);
    else if (s.timing.late >= s.timing.early * 2) points.push(`치는 때가 조금 늦습니다(느림 ${s.timing.late}박). 클릭과 동시에 손이 내려가도록, 손을 미리 줄 위에 들고 기다리세요.`);
    else points.push(`박자가 빨랐다 늦었다 합니다(빠름 ${s.timing.early}, 느림 ${s.timing.late}박). 발로 박을 세면서 치면 일정해집니다.`);
  }

  // 5) 안 울린 줄
  const w = s.weak[0];
  if (w && w.count >= 3) points.push(`${4 - w.stringIdx}번 줄(${STRING_NAME[w.stringIdx]})이 ${w.count}번 안 울렸습니다. 다른 손가락이 그 줄에 닿아 막고 있지 않은지 보세요.`);

  // 6) 다시 볼 마디(틀림·놓침이 있던 마디)
  const badBars = [...new Set(list.filter((x) => x.chord === 'mismatch' || x.timing === 'missed').map((x) => (x.bar ?? 0) + 1))].sort((a, b) => a - b);
  if (badBars.length && points.length < 3) {
    const shown = badBars.slice(0, 4).join(', ') + (badBars.length > 4 ? ` 등 ${badBars.length}개` : '');
    points.push(`${shown}마디에서 틀리거나 놓친 박이 있었습니다. 아래 '마디별 자세히 보기'에서 그 마디를 누르면 거기부터 다시 할 수 있습니다.`);
  }

  if (tone === 'great' && points.length < 3) points.push('다음엔 빠르기를 5 BPM 올리거나, 다른 곡에 도전해 보세요.');
  if (!points.length) points.push(tone === 'great' ? '다음엔 빠르기를 5 BPM 올리거나, 다른 곡에 도전해 보세요.' : '같은 빠르기로 한 번 더 하면 더 안정될 거예요.');
  const out: PracticeFeedback = { tone, headline, points: points.slice(0, 3) };
  // 리텐션 1차 ③(대표 승인 12. 19.): 좋아진 것만 숫자로 말하고, 내려간 숫자는 말하지 않는다. 판정·점수는 그대로.
  const pv = opts.previous;
  if (pv) {
    const ups: string[] = [];
    const upNames: ('코드' | '박자')[] = [];
    let downs = 0, sames = 0;
    const diff = (label: '코드' | '박자', now: number | null, before: number) => {
      if (now === null || !Number.isFinite(before)) return;
      const d = Math.round((now - before) * 100);
      if (d > 0) { ups.push(`${label}가 ${d}%p`); upNames.push(label); }
      else if (d < 0) downs++;
      else sames++;
    };
    diff('코드', cr, pv.chordMatchRate);
    diff('박자', s.timing.rate, pv.timingOkRate);
    if (ups.length) { out.progress = `지난번보다 ${ups.join(', ')} 좋아졌습니다.`; out.improved = upNames; }
    else if (downs) {
      const r = opts.record;
      if (r) out.progress = `이 곡 ${r.nth}번째 연습입니다.` + (r.best ? ` 이 곡 가장 좋았던 기록: ${r.best.label} ${r.best.pct}%(${r.best.date}).` : '');
    } else if (sames) out.progress = '지난번과 같은 수준으로 안정됐습니다.';
  }
  return out;
}
