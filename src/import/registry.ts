import { chordtoolParser } from './sites/chordtool';
import type { SiteParser } from './types';

export interface SiteRegistry {
  readonly parsers: readonly SiteParser[];
}

/**
 * 사이트 파서 레지스트리. 새 사이트 추가 예:
 *   const reg = createRegistry([chordtoolParser, mySiteParser]);
 *   importPayload(payload, { registry: reg });
 */
export function createRegistry(parsers: readonly SiteParser[]): SiteRegistry {
  return { parsers: [...parsers] };
}

/** 기본 레지스트리: 코드툴만(Ultimate Guitar는 의도적으로 구현하지 않음) */
export const defaultRegistry: SiteRegistry = createRegistry([chordtoolParser]);

/** URL 호스트로 사이트 파서를 고른다. http(s)가 아니거나 해석 불가면 undefined */
export function detectSite(reg: SiteRegistry, url: string): SiteParser | undefined {
  if (!url) return undefined;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
  return reg.parsers.find((p) => {
    try {
      return p.match(u);
    } catch {
      return false;
    }
  });
}
