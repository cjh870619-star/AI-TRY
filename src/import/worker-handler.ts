/** 가져오기 워커 메시지 처리(워커 안·시험에서 부름). worker-client와 나눠 워커 번들에 Worker 생성 코드가 들어가지 않게 한다 */
import { importPrepared, type PreparedImport } from './index';
import { fail, type ImportResult } from './types';

export interface ImportWorkerIn {
  id: number;
  prepared: PreparedImport;
  /** 5차: 개인 가져오기 허용(생략 = 허용, importPrepared의 personal과 같음) */
  personal?: boolean;
}
export interface ImportWorkerOut {
  id: number;
  result: ImportResult;
}

/** 워커 안에서 메시지 하나를 처리(worker.ts가 부름, 시험에서 직접 부름) */
export function handleImportMessage(data: unknown): ImportWorkerOut {
  const d = data as Partial<ImportWorkerIn> | null;
  const id = typeof d?.id === 'number' ? d.id : -1;
  if (!d || typeof d !== 'object' || !d.prepared || typeof d.prepared !== 'object') {
    return { id, result: fail('parse-error', '워커 입력 형식 오류') };
  }
  return { id, result: importPrepared(d.prepared, d.personal === false ? { personal: false } : {}) };
}

