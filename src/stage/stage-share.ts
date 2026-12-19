/**
 * 12. 19. 홍보 전 F1(대표 승인): 공연 일정에서 '공연 소식 보내기'. 사용자가 누를 때만 휴대폰 공유 창을 연다(결과 보내기와 같은 shareText).
 * 시간·장소는 보낼 글에만 쓰고 기기에 저장하지 않는다(공연 일정은 장소를 담지 않는 방침). 순수 함수.
 */
import { dateLabel } from './stage.ts';

export const STAGE_SHARE_TIME_MAX = 20;
export const STAGE_SHARE_PLACE_MAX = 40;
const SONGS_SHOWN = 5;

const clean = (t: string, max: number): string => t.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export interface StageShareInput {
  title: string;
  /** 'YYYY-MM-DD' */
  date: string;
  songTitles: readonly string[];
  time?: string;
  place?: string;
  /** 앱 주소(쿼리·해시 제외). 비면 주소 줄을 뺀다 */
  appUrl?: string;
}

export function stageShareText(x: StageShareInput): string {
  const head = [clean(x.title, 30) || '공연', dateLabel(x.date), clean(x.time ?? '', STAGE_SHARE_TIME_MAX), clean(x.place ?? '', STAGE_SHARE_PLACE_MAX)].filter(Boolean);
  const lines = ['🎤 우쿨렐레 공연 소식', head.join(' · ')];
  const songs = x.songTitles.map((t) => clean(t, 40)).filter(Boolean);
  if (songs.length) lines.push(`준비곡: ${songs.slice(0, SONGS_SHOWN).join(' · ')}${songs.length > SONGS_SHOWN ? ` 외 ${songs.length - SONGS_SHOWN}곡` : ''}`);
  lines.push('');
  lines.push(x.appUrl ? `우쿨렐레 연습 앱 '와썹 우쿨렐레'에서 보냄\n${x.appUrl}` : "우쿨렐레 연습 앱 '와썹 우쿨렐레'에서 보냄");
  return lines.join('\n');
}

/** 지금 주소에서 앱 주소만(쿼리·해시 제외) */
export function appBaseUrl(href: string | undefined = globalThis.location?.href): string {
  try { const u = new URL(href ?? ''); return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin + u.pathname : ''; } catch { return ''; }
}
