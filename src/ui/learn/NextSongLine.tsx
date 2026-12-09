/** 연습 결과 화면의 '다음 곡' 1줄(설계 2.5, 시안 f07). 방금 친 곡은 빼고, 추천이 없거나 읽는 중이면 그리지 않음 */
import { Icon } from '../Icons.tsx';
import type { NextSongLineProps } from './contract.ts';
import { reasonText } from './learn-path.ts';
import { titleOf, useLearn } from './parts.tsx';
import './learn.css';

export function NextSongLine(props: NextSongLineProps) {
  const { st, rec } = useLearn(props, props.currentSongId);
  if (props.sessions === null || !rec.songId) return null;
  const id = rec.songId;
  return (
    <button type="button" class="lp-line" data-testid="next-song-line" data-song-id={id} data-reason={rec.reason} onClick={() => props.onOpenSong(id)}>
      <span class="k">다음 곡</span>
      <span class="grow"><span class="t">{titleOf(st, id)}</span><span class="s">{reasonText(rec)}</span></span>
      <Icon id="i-chev" class="chev" />
    </button>
  );
}
