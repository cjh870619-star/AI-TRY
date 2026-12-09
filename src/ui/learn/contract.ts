import type { ComponentType } from 'preact';
import type { PracticeSession, Song } from '../../store/types.ts';
import type { BookInfo } from '../songbook.ts';

/** 추천 계산 입력(App이 넘김) */
export interface LearnInput {
  builtin: Song[];
  book: ReadonlyMap<string, BookInfo>;
  /** 할 줄 아는 코드(정규화 키) */
  known: string[];
  /** 모든 연습 기록(drill 포함, 모형이 걸러 씀). null = 아직 읽는 중 → 컴포넌트는 아무것도 그리지 않음 */
  sessions: PracticeSession[] | null;
  /** 안내를 마쳤으면 ['original-hello-ukulele'] */
  extraPlayed: string[];
}
export interface LearnCardProps extends LearnInput { onOpenSong(id: string): void; onOpenPath(): void }
export interface LearnPathScreenProps extends LearnInput {
  onBack(): void; onOpenSong(id: string): void; onChord(name: string): void; onDrill?(pair: [string, string]): void;
}
export interface NextSongLineProps extends LearnInput { currentSongId: string; onOpenSong(id: string): void }
/** src/ui/learn/index.ts 가 내보내는 것 */
export interface LearnModule {
  LearnCard?: ComponentType<LearnCardProps>;
  LearnPathScreen?: ComponentType<LearnPathScreenProps>;
  NextSongLine?: ComponentType<NextSongLineProps>;
}
