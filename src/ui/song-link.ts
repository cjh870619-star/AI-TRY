/**
 * 무료판 D4: 곡 링크 만들기. 라이브러리의 기본곡과 곡 받기로 받은 곡 중 저작권 만료곡·창작곡만 '#import=' 링크로 보낸다
 * (강사가 수강생에게 카카오톡 등으로 곡을 보내는 용도). 개인 가져오기로 받은 곡(private-use)은 만들지 않는다.
 * 받는 쪽은 기존 링크 가져오기(receiveFromHash → 미리보기 → 저장)를 그대로 쓴다.
 */
import { encodeImportHash } from '../import/index.ts';
import type { Song } from '../store/types.ts';

export function canLinkSong(song: Pick<Song, 'origin'>): boolean {
  const o = song.origin;
  const cleared = o.license === 'public-domain' || o.license === 'original';
  // 무료판 D8: 곡 받기 목록에서 받은 곡(site 'catalog')도 권리 확인곡이라 링크로 보낼 수 있다
  return cleared && (o.kind === 'builtin' || (o.kind === 'import' && o.site === 'catalog'));
}

/** 앱 주소(쿼리·해시 제외) + '#import=…'. url은 비워 보낸다(받는 쪽 중복 판정·출처 표시가 앱 주소로 묶이지 않게) */
export async function buildSongLink(song: Pick<Song, 'origin' | 'title' | 'chordpro'>, appUrl: string = globalThis.location?.href ?? ''): Promise<string> {
  if (!canLinkSong(song)) throw new Error('링크를 만들 수 없는 곡(권리 확인곡·창작곡만)');
  const u = new URL(appUrl);
  const base = u.origin + u.pathname;
  return base + (await encodeImportHash({ v: 1, url: '', title: song.title, text: song.chordpro }));
}

export type LinkSendResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** 휴대폰 공유 창(있으면) → 없으면 클립보드 복사. 누를 때만 부른다 */
export async function sendSongLink(title: string, link: string, nav: Partial<Navigator> | undefined = globalThis.navigator): Promise<LinkSendResult> {
  if (nav?.share) {
    try {
      await nav.share({ title: `${title} - Wassup Ukulele`, text: `우쿨렐레 곡 '${title}' 악보입니다. 눌러서 여세요.`, url: link });
      return 'shared';
    } catch (e) {
      if ((e as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await nav?.clipboard?.writeText(link);
    return nav?.clipboard ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}
