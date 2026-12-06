// 가져오기 해석 워커: worker-client.ts의 runImport가 만들고, 결과 하나를 돌려준 뒤 종료된다.
/// <reference lib="webworker" />
import { handleImportMessage } from './worker-handler';

self.onmessage = (e: MessageEvent) => {
  (self as unknown as Worker).postMessage(handleImportMessage(e.data));
};
