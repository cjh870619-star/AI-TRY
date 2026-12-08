/** 가져오기 공통 타입 */
import type { HtmlTree } from './html';

/** 수신 페이로드(단축어·클립보드·추후 공유 확장이 모두 이 형태로 넘긴다) */
export interface ImportPayload {
  v: 1;
  /** 원본 페이지 주소('' 허용 = 직접 붙여넣기). 앱은 이 주소에 접속하지 않는다 */
  url: string;
  title: string;
  html?: string;
  text?: string;
}

export type FailureCode =
  | 'empty'
  | 'too-large'
  | 'bad-encoding'
  | 'bad-json'
  | 'bad-payload'
  | 'unsupported-version'
  | 'bad-url'
  | 'no-sheet'
  | 'no-chords'
  | 'parse-error'
  | 'timeout'
  /** 5차: 개인 가져오기가 꺼져 있어 사이트 전용 형식을 받지 않음 */
  | 'personal-off';

export const FAILURE_MESSAGES: Readonly<Record<FailureCode, string>> = {
  empty: '가져올 내용이 비어 있습니다.',
  'too-large': '가져올 내용이 너무 큽니다.',
  'bad-encoding': '전달된 데이터가 손상되었습니다(인코딩 오류).',
  'bad-json': '전달된 데이터 형식이 올바르지 않습니다(JSON 아님).',
  'bad-payload': '전달된 데이터의 항목이 올바르지 않습니다.',
  'unsupported-version': '지원하지 않는 데이터 버전입니다. 단축어를 최신으로 바꿔 주세요.',
  'bad-url': '페이지 주소가 올바르지 않습니다(http/https만 허용).',
  'no-sheet': '이 페이지에서 코드 악보 영역을 찾지 못했습니다.',
  'no-chords': '코드가 있는 악보를 찾지 못했습니다. 저장하지 않습니다.',
  'parse-error': '악보를 해석하는 중 문제가 생겼습니다.',
  timeout: '악보를 해석하는 데 너무 오래 걸려 멈췄습니다.',
  'personal-off': '개인 가져오기가 꺼져 있어 코드 사이트 악보를 읽지 않았습니다.',
};

export interface ImportFailure {
  ok: false;
  code: FailureCode;
  message: string;
}

export function fail(code: FailureCode, detail?: string): ImportFailure {
  return { ok: false, code, message: detail ? `${FAILURE_MESSAGES[code]} (${detail})` : FAILURE_MESSAGES[code] };
}

export type SheetFormat = 'chordpro' | 'chords-over-words' | 'chordtool-inline';

/** 사이트 파서·범용 파서의 1차 결과(코드 이름 정규화 전) */
export type SiteParseResult =
  | { ok: true; chordpro: string; format: SheetFormat; warnings: string[] }
  | ImportFailure;

/**
 * 사이트 파서 플러그인. 새 사이트는 이 인터페이스를 구현해 createRegistry에 넣으면 된다.
 * parse는 순수 함수여야 한다(외부 요청·스크립트 실행·DOM 사용 금지 — 워커에서 돈다. HTML은 tree 인자로 읽는다).
 */
export interface SiteParser {
  id: string;
  match(url: URL): boolean;
  /**
   * @param tree payload.html을 htmlToTree로 바꾼 나무(파이프라인이 한 번 만들어 넘김).
   *             없고 payload.html만 있으면 파서가 htmlToTree로 직접 만든다.
   */
  parse(payload: ImportPayload, tree?: HtmlTree): SiteParseResult;
}

export interface ImportSuccess {
  ok: true;
  chordpro: string;
  site: string;
  format: SheetFormat;
  meta: { title?: string; artist?: string; key?: string };
  /** 사전에서 해석하지 못한 코드(중복 제거, 등장 순, 최대 LIMITS.unknownListMax개) */
  unknownChords: string[];
  /** 고유 미인식 코드 전체 수(화면은 '외 N개' 표시에 사용) */
  unknownTotal: number;
  warnings: string[];
  /** 미리보기: 코드가 있는 가사 줄 처음 8줄(ChordPro 표기) */
  preview: string[];
}

export type ImportResult = ImportSuccess | ImportFailure;

export const LIMITS = {
  /** html/text 최대 글자 수 */
  maxContentChars: 1_000_000,
  maxTitleChars: 300,
  maxUrlChars: 2048,
  /** URL 해시(base64url) 최대 길이 */
  maxHashChars: 1_500_000,
  /** 해시를 풀었을 때 최대 바이트(압축 폭탄 방지) */
  maxDecodedBytes: 4_000_000,
  /** 결과 ChordPro 최대 줄 수 */
  maxLines: 2000,
  /** 곡 하나의 최대 코드 표기 수(인식+미인식, 보통 수백 개). 넘으면 too-large — 악성 입력·화면 렌더 처리량 상한 */
  maxChords: 2000,
  /** 고유 미인식 코드 최대 수. 넘으면 too-large */
  maxUnknownChords: 200,
  /** 결과의 unknownChords 목록에 담는 최대 개수(등장 순). 전체 수는 unknownTotal */
  unknownListMax: 50,
  /** HTML 원문 최대 글자 수(단축어는 악보 블록만 보냄) */
  maxHtmlChars: 300_000,
  /** HTML 최대 요소 수(보통 웹 페이지는 수천 개 이하). 넘으면 too-large */
  maxElements: 10_000,
} as const;
