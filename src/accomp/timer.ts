/** 스케줄러 깨우기 타이머. 기본은 Worker(timer.worker.ts), 실패하면 메인 스레드 setInterval */
export interface TimerLike {
  start(cb: () => void, intervalMs: number): void;
  stop(): void;
}

export function createWorkerTimer(): TimerLike {
  let worker: Worker | null = null;
  let fallback: ReturnType<typeof setInterval> | null = null;
  let cb: (() => void) | null = null;
  return {
    start(fn, interval) {
      cb = fn;
      try {
        if (!worker) {
          worker = new Worker(new URL('./timer.worker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = () => cb?.();
        }
        worker.postMessage({ cmd: 'start', interval });
      } catch {
        worker = null;
        if (fallback !== null) clearInterval(fallback);
        fallback = setInterval(() => cb?.(), interval);
        cb();
      }
    },
    stop() {
      worker?.postMessage({ cmd: 'stop' });
      if (fallback !== null) { clearInterval(fallback); fallback = null; }
    },
  };
}
