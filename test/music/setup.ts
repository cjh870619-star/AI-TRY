// Node 테스트용: 브라우저의 DOMParser를 jsdom(MIT)으로 대신한다.
// jsdom 기본값은 스크립트 실행 안 함(runScripts 미설정), 외부 리소스 로드 안 함(resources 미설정).
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('');
(globalThis as unknown as { DOMParser: typeof DOMParser }).DOMParser = window.DOMParser;
(globalThis as unknown as { Node: typeof Node }).Node = window.Node;
