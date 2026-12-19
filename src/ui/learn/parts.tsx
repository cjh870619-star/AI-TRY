/** 배우기 길 공통 조각(개발팀 M): 추천 계산 훅 없이 쓰는 작은 표시 요소 */
import { useMemo } from 'preact/hooks';
import type { LearnInput } from './contract.ts';
import { learnState, recommend, type LearnState, type Recommendation } from './learn-path.ts';

/** 겹원 아이콘(지금 단계·다음 곡). 공통 IconDefs에 없어 여기서 그린다(모양으로 구분, 색만으로 구분하지 않음) */
export function NowIcon() {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2.4" />
      <circle cx="12" cy="12" r="5" fill="currentColor" />
    </svg>
  );
}

/** 입력이 바뀔 때만 다시 계산 */
export function useLearn(input: LearnInput, exclude?: string): { st: LearnState; rec: Recommendation } {
  const { builtin, book, known, sessions, extraPlayed } = input;
  return useMemo(() => {
    const inp = { builtin, book, known, sessions, extraPlayed };
    return { st: learnState(inp), rec: recommend(inp, exclude) };
  }, [builtin, book, known.join('|'), sessions, extraPlayed.join('|'), exclude]);
}

export function titleOf(st: LearnState, id: string | null): string {
  if (!id) return '';
  for (const p of st.path) for (const s of [...p.songs, ...p.support]) if (s.id === id) return s.title;
  return id;
}

/** 12. 19.: 제목 속 괄호 묶음('(C–F–G7)')은 줄이 바뀌어도 쪼개지지 않게 한 덩어리로 */
export function KeepParens({ text }: { text: string }) {
  const parts = text.split(/(\([^)]*\))/);
  return <>{parts.map((x, i) => (i % 2 ? <span key={i} class="nowrap">{x}</span> : x))}</>;
}
