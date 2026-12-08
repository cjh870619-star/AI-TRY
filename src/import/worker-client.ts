/**
 * 가져오기 해석을 Web Worker에서 시간 제한과 함께 돌린다(보안 검토 중1·중2 재작업 ④).
 *   메인 스레드: prepareImport(값 검증만 — HTML 해석·DOMParser 없음)
 *   워커:       importPrepared(HTML 토크나이저 + 해석, DOM 없음)
 *   제한 시간(기본 2초)을 넘기면 워커를 종료하고 실패 사유 'timeout'.
 * Worker를 쓸 수 없는 환경(Node 시험, 아주 오래된 브라우저)에서는 같은 스레드에서 돈다(알고리즘은 모두 선형).
 */
import { importPrepared, prepareImport } from './index';
import type { ImportWorkerIn, ImportWorkerOut } from './worker-handler';
export { handleImportMessage, type ImportWorkerIn, type ImportWorkerOut } from './worker-handler';
import { fail, type ImportResult } from './types';

export const IMPORT_TIMEOUT_MS = 2000;

/** Worker와 같은 모양(시험용 가짜 워커 주입) */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onerror: ((ev: ErrorEvent) => unknown) | null;
}

export function defaultCreateWorker(): WorkerLike | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
  } catch {
    return null;
  }
}

export interface RunImportOptions {
  /** 제한 시간(ms). 기본 2,000 */
  timeoutMs?: number;
  /** 워커 만들기(시험에서 가짜 주입). null을 돌려주면 같은 스레드에서 해석 */
  createWorker?: () => WorkerLike | null;
  /** 5차: 개인 가져오기 허용(생략 = 허용). 앱은 설정값을 넘긴다 */
  personal?: boolean;
}

let seq = 0;

/** 수신 페이로드(검증 전 값) → 악보 결과. 예외를 던지지 않는다 */
export async function runImport(input: unknown, opts: RunImportOptions = {}): Promise<ImportResult> {
  const p = prepareImport(input);
  if (!p.ok) return p;
  let w: WorkerLike | null = null;
  try {
    w = (opts.createWorker ?? defaultCreateWorker)();
  } catch {
    w = null;
  }
  const personal = opts.personal !== false;
  if (!w) return importPrepared(p.prepared, { personal });
  const worker = w;
  const ms = opts.timeoutMs ?? IMPORT_TIMEOUT_MS;
  const id = ++seq;
  return new Promise<ImportResult>((resolve) => {
    let done = false;
    const finish = (r: ImportResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        worker.terminate();
      } catch {
        /* 이미 종료 */
      }
      resolve(r);
    };
    const timer = setTimeout(() => finish(fail('timeout', `${(ms / 1000).toFixed(1)}초 초과`)), ms);
    worker.onmessage = (ev: MessageEvent) => {
      const d = ev.data as Partial<ImportWorkerOut> | null;
      if (d && d.id === id && d.result && typeof d.result.ok === 'boolean') finish(d.result);
      else finish(fail('parse-error', '워커 응답 형식 오류'));
    };
    worker.onerror = () => finish(fail('parse-error', '워커 오류'));
    try {
      worker.postMessage({ id, prepared: p.prepared, personal } satisfies ImportWorkerIn);
    } catch (e) {
      finish(fail('parse-error', e instanceof Error ? e.message : '워커로 보내기 실패'));
    }
  });
}
