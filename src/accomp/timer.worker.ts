// 반주 스케줄러 깨우기용 타이머 Worker. 메인 스레드가 바빠도(렌더링·스크롤) 25ms 간격을 유지한다.
// 메시지: {cmd:'start', interval} / {cmd:'stop'} → 'tick'
export type TimerCmd = { cmd: 'start'; interval: number } | { cmd: 'stop' };

let id: ReturnType<typeof setInterval> | null = null;

self.onmessage = (e: MessageEvent<TimerCmd>) => {
  const m = e.data;
  if (id !== null) { clearInterval(id); id = null; }
  if (m.cmd === 'start') {
    id = setInterval(() => (self as unknown as Worker).postMessage('tick'), Math.max(5, m.interval));
    (self as unknown as Worker).postMessage('tick');
  }
};
