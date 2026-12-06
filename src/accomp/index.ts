// 반주 모듈 공개 API (개발팀 E). 화면은 src/ui/accomp/PlaybackBar.tsx
export { AccompPlayer, NoteBank, type AccompSong, type PositionInfo, type PlayerSnapshot, type PlayerOptions, type PlayerStats } from './player.ts';
export { PATTERNS, patternsFor, getPattern, defaultPatternId, beatsPerBar, strokeSpreadMs, clampTempo, TEMPO_MIN, TEMPO_MAX, TEMPO_STEP, PPQ, type TimeSig, type StrumPattern } from './patterns.ts';
export { buildArrangement, type Arrangement, type ChordSlot } from './arrangement.ts';
export { createScheduler, scheduleWindow, setTempo, setPattern, seekBar, seekTick, timeAt, tickAt, eventsOf, type AccompEvent, type SchedulerState } from './scheduler.ts';
export { renderPluck, renderClick, noteTable, midiToHz, NOTE_DURATION_S } from './synth.ts';
export { transition, type LcState, type LcEvent, type LcAction } from './lifecycle.ts';
export { browserPlatform, capabilityNotices, type PlatformLike } from './platform.ts';
export { createWorkerTimer, type TimerLike } from './timer.ts';
