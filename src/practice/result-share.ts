/**
 * 리텐션 1차 ④(대표 승인 12. 19.): 연습 결과를 선생님께 보내기. 사용자가 누를 때만 휴대폰 공유 창(카카오톡 등)을 연다.
 * 기본 글에는 점수를 넣지 않는다(고르면 넣음). 녹음·이름·기기 정보는 넣지 않는다. 순수 함수 + 공유 함수.
 */
export interface ResultShareInput {
  title: string;
  /** '12. 19.' */
  date: string;
  durationSec: number;
  /** 지난번보다 오른 항목(숫자 없이 씀) */
  improved?: readonly ('코드' | '박자')[];
  /** 수업 묶음으로 받은 곡이면 묶음 이름(첫 줄) */
  lessonTitle?: string | null;
  /** 점수(%) — includeScore일 때만 씀. 판정이 없으면 null */
  chordPct: number | null;
  timingPct: number | null;
  /** 어려웠던 곳: 마디 번호(1부터)와 가장 많이 틀린 코드 */
  hardBars: readonly number[];
  hardChord: string | null;
}
export interface ResultShareOpts { score: boolean; hard: boolean }
export const RESULT_SHARE_OPTS_KEY = 'uke.resultShareOpts';

export function minutesLabel(sec: number): string {
  const m = Math.floor((Number.isFinite(sec) ? sec : 0) / 60);
  return m > 0 ? `${m}분` : '1분 미만';
}

export function resultShareText(x: ResultShareInput, o: ResultShareOpts): string {
  const lines: string[] = [];
  if (x.lessonTitle) lines.push(`[${x.lessonTitle}]`);
  lines.push(`🎵 ${x.title} 연습했습니다 (${x.date})`);
  const up = x.improved?.length ? ` · 지난번보다 ${x.improved.length === 2 ? '코드와 박자가' : `${x.improved[0]}가`} 좋아졌습니다` : '';
  lines.push(`연습 시간 ${minutesLabel(x.durationSec)}${up}`);
  if (o.score) {
    const parts = [x.chordPct === null ? null : `코드 ${x.chordPct}%`, x.timingPct === null ? null : `박자 ${x.timingPct}%`].filter(Boolean);
    if (parts.length) lines.push(parts.join(' · '));
  }
  if (o.hard) {
    const parts: string[] = [];
    if (x.hardBars.length) parts.push(`${x.hardBars.slice(0, 4).join('·')}마디${x.hardBars.length > 4 ? ' 등' : ''}`);
    if (x.hardChord) parts.push(`${x.hardChord} 코드`);
    if (parts.length) lines.push(`여기가 어려웠어요: ${parts.join(', ')}`);
  }
  lines.push('— Wassup Ukulele');
  return lines.join('\n');
}

export function normalizeShareOpts(x: unknown): ResultShareOpts {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  return { score: o.score === true, hard: o.hard === true };
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** 휴대폰 공유 창(있으면) → 없으면 글 복사 */
export async function shareText(text: string, nav: Partial<Navigator> | undefined = globalThis.navigator): Promise<ShareResult> {
  if (nav?.share) {
    try { await nav.share({ text }); return 'shared'; } catch (e) {
      if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await nav?.clipboard?.writeText(text);
    return nav?.clipboard ? 'copied' : 'failed';
  } catch { return 'failed'; }
}
