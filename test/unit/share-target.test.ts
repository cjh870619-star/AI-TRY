// 무료판 D3: 갤럭시 공유 메뉴(웹 앱 share_target, GET) → 앱 가져오기. 가사는 모두 가짜 문구.
import { describe, it, expect } from 'vitest';
import { APP_MANIFEST, SHARE_PARAMS } from '../../src/pwa-manifest.ts';
import { isShareQuery, receiveFromShare, shareToPayload, takeShareQuery } from '../../src/ui/share-target.ts';
import { failureView, previewSource } from '../../src/ui/import-receive.ts';

const SHEET = '[C]가나다라 [Am]마바사\n[F]아자차 [G7]카타파\n';

describe('manifest share_target', () => {
  it('GET으로 제목·글·주소를 앱 시작 주소에 붙여 받는다(서비스 워커 처리 불필요)', () => {
    const st = APP_MANIFEST.share_target;
    expect(st.method).toBe('GET');
    expect(st.action).toBe('./');
    expect(st.params).toEqual({ title: SHARE_PARAMS.title, text: SHARE_PARAMS.text, url: SHARE_PARAMS.url });
    // 기존 manifest 값 유지
    expect(APP_MANIFEST.name).toBe('와썹 우쿨렐레 (Wassup Ukulele)');
    expect(APP_MANIFEST.short_name).toBe('와썹 우쿨렐레');
    expect(APP_MANIFEST.display).toBe('standalone');
  });
});

describe('isShareQuery / takeShareQuery', () => {
  it('공유 파라미터가 있을 때만 공유로 본다', () => {
    expect(isShareQuery(`?${SHARE_PARAMS.text}=abc`)).toBe(true);
    expect(isShareQuery(`?${SHARE_PARAMS.url}=https%3A%2F%2Fa.invalid`)).toBe(true);
    expect(isShareQuery('')).toBe(false);
    expect(isShareQuery('?foo=1')).toBe(false);
  });
  it('읽자마자 주소창에서 지운다(해시는 유지), 공유가 아니면 null', () => {
    const calls: string[] = [];
    const hist = { replaceState: (_d: unknown, _u: string, url?: string) => { calls.push(url ?? ''); } };
    const q = `?${SHARE_PARAMS.title}=${encodeURIComponent('제목')}&${SHARE_PARAMS.text}=${encodeURIComponent(SHEET)}`;
    const got = takeShareQuery({ search: q, pathname: '/uke/', hash: '#x' }, hist);
    expect(got).toEqual({ title: '제목', text: SHEET, url: '' });
    expect(calls).toEqual(['/uke/#x']);
    expect(takeShareQuery({ search: '?a=1', pathname: '/', hash: '' }, hist)).toBeNull();
    expect(calls.length).toBe(1);
  });
});

describe('shareToPayload', () => {
  it('제목·글·주소가 따로 오면 그대로 담는다', () => {
    const r = shareToPayload({ title: '가짜 노래', text: SHEET, url: 'https://chords.example.invalid/s/1' });
    expect(r).toEqual({ ok: true, payload: { v: 1, title: '가짜 노래', text: SHEET.trim(), url: 'https://chords.example.invalid/s/1' } });
  });
  it('크롬 글 선택 공유처럼 글 끝에 주소가 붙어 오면 주소를 떼어 url로 쓴다', () => {
    const r = shareToPayload({ title: '', text: `"${SHEET.trim()}"\nhttps://chords.example.invalid/s/1#:~:text=abc`, url: '' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.url).toBe('https://chords.example.invalid/s/1#:~:text=abc');
    expect(r.payload.text).toBe(SHEET.trim());
  });
  it('주소만 공유하면 악보가 없으므로 no-sheet(안드로이드 안내는 공유 메뉴 방법)', () => {
    const r = shareToPayload({ title: '곡 페이지', text: 'https://chords.example.invalid/s/1', url: '' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('no-sheet');
    const v = failureView(r, { os: 'android', browser: 'samsung' });
    expect(v.body).toContain("'공유' → '와썹 우쿨렐레'");
    expect(v.body).not.toContain('사파리');
  });
  it('아무것도 없으면 empty', () => {
    const r = shareToPayload({ title: '', text: '', url: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('empty');
  });
});

describe('receiveFromShare', () => {
  it('공유받은 악보 글은 기존 가져오기 해석으로 미리보기까지 간다(channel share)', async () => {
    const r = await receiveFromShare({ title: '가짜 노래', text: SHEET, url: '' }, { personalImport: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.channel).toBe('share');
    expect(r.result.chordpro).toContain('[Am]');
    expect(r.result.chordpro).toContain('[G7]');
  });
  it('개인 가져오기 원칙 유지: 꺼짐이면 코드 사이트 주소에서 온 공유는 personal-off(다시 가져오기용 retry 보관)', async () => {
    const r = await receiveFromShare({ title: 'x', text: SHEET, url: 'https://www.chordtool.com/song/77' }, { personalImport: false });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('personal-off');
    expect(r.retry?.channel).toBe('share');
  });
  it('공유로 받은 내용도 보낸 사람 확인 안내를 띄운다(누구나 공유 주소를 만들 수 있음)', () => {
    expect(previewSource({ url: '' }, 'share').caution).toContain('공유로 받은 내용');
  });
});
