/** 라이브러리 맨 위 '배우기 길' 요약 카드(설계 2.5, 시안 f05): 다음 곡 1곡 + 이유 + 배우기 길 전체 보기 */
import { Icon } from '../Icons.tsx';
import type { LearnCardProps } from './contract.ts';
import { reasonText, STAGES } from './learn-path.ts';
import { titleOf, useLearn } from './parts.tsx';
import './learn.css';

export function LearnCard(props: LearnCardProps) {
  const { st, rec } = useLearn(props);
  if (props.sessions === null) return null;
  const stage = STAGES[st.current - 1]!;
  const got = stage.newChords.filter((c) => st.knownSet.has(c)).length;
  return (
    <div class="lp-card" data-testid="learn-card">
      <div class="lp-card-h"><span>배우기 길 · {stage.n}단계 {stage.name}</span><span class="num">익힌 코드 {got}/{stage.newChords.length}</span></div>
      {rec.songId ? (
        <button type="button" class="lp-next" data-testid="learn-next" data-song-id={rec.songId} data-reason={rec.reason}
          onClick={() => props.onOpenSong(rec.songId!)}>
          <span class="grow"><span class="k">다음 곡</span><span class="t">{titleOf(st, rec.songId)}</span><span class="why">{reasonText(rec)}</span></span>
          <Icon id="i-chev" class="chev" />
        </button>
      ) : (
        <p class="lp-none" data-testid="learn-next" data-reason="none">{reasonText(rec)}</p>
      )}
      {/* 7차: 익힌 코드 진행 막대(글자 '익힌 코드 n/m'과 같은 정보, 장식) */}
      <span class="lp-prog" aria-hidden="true"><i style={{ width: `${stage.newChords.length ? Math.round((got / stage.newChords.length) * 100) : 0}%` }} /></span>
      <button type="button" class="lp-all" data-testid="learn-open" onClick={props.onOpenPath}>배우기 길 전체 보기<Icon id="i-chev" class="chev" /></button>
    </div>
  );
}
