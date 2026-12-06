/**
 * 재작업 시험: 해시를 해석 전에 지우기, 워커 실행·시간 제한, 미리보기 출처, 사용자정보 주소 거부.
 */
import { describe, expect, it, vi } from 'vitest';
import { encodeImportHash, importPayload, prepareImport } from '../../src/import';
import { handleImportMessage, runImport, type WorkerLike } from '../../src/import/worker-client';
import { previewSource, receiveFromHash, takeImportHash, failureView } from '../../src/ui/import-receive';

/** 메시지를 받으면 handleImportMessage를 비동기로 돌려주는 가짜 워커(구조적 복제 흉내) */
function fakeWorker(mode: 'ok' | 'hang' | 'error' | 'wrong-id' = 'ok') {
  const w: WorkerLike & { terminated: boolean; posted: unknown[] } = {
    terminated: false,
    posted: [],
    onmessage: null,
    onerror: null,
    postMessage(m: unknown) {
      this.posted.push(m);
      const clone = structuredClone(m);
      setTimeout(() => {
        if (mode === 'hang' || this.terminated) return;
        if (mode === 'error') return this.onerror?.(new Event('error') as ErrorEvent);
        const out = handleImportMessage(clone);
        if (mode === 'wrong-id') out.id = -999;
        this.onmessage?.({ data: structuredClone(out) } as MessageEvent);
      }, 0);
    },
    terminate() {
      this.terminated = true;
    },
  };
  return w;
}

const PAYLOAD = { v: 1, url: 'https://chordtool.com/song/1', title: '가짜', html: '<div>[C][4]가나 [G7][4]다라</div>' };

describe('워커 실행과 시간 제한', () => {
  it('워커 결과 = 같은 스레드 결과(importPayload), 끝나면 워커 종료', async () => {
    const w = fakeWorker('ok');
    const r = await runImport(PAYLOAD, { createWorker: () => w });
    expect(r).toEqual(importPayload(PAYLOAD));
    expect(w.terminated).toBe(true);
    // 2차 재작업: 메인 스레드는 HTML을 해석하지 않고 원문을 그대로 워커로 보낸다
    const sent = w.posted[0] as { prepared: { payload: Record<string, unknown>; tree?: unknown } };
    expect(sent.prepared.payload.html).toBe(PAYLOAD.html);
    expect(sent.prepared.tree).toBeUndefined();
  });

  it('제한 시간을 넘기면 timeout, 워커 종료', async () => {
    const w = fakeWorker('hang');
    const s = performance.now();
    const r = await runImport(PAYLOAD, { createWorker: () => w, timeoutMs: 50 });
    expect(r).toMatchObject({ ok: false, code: 'timeout' });
    expect(performance.now() - s).toBeLessThan(1000);
    expect(w.terminated).toBe(true);
    expect(failureView(r as { ok: false; code: 'timeout'; message: string }).title).toContain('오래');
  });

  it('워커 오류·엉뚱한 응답은 parse-error', async () => {
    expect(await runImport(PAYLOAD, { createWorker: () => fakeWorker('error') })).toMatchObject({ ok: false, code: 'parse-error' });
    expect(await runImport(PAYLOAD, { createWorker: () => fakeWorker('wrong-id') })).toMatchObject({ ok: false, code: 'parse-error' });
  });

  it('워커를 못 만들면 같은 스레드에서 해석(Node 기본: Worker 없음)', async () => {
    expect(await runImport(PAYLOAD)).toEqual(importPayload(PAYLOAD));
    expect(await runImport(PAYLOAD, { createWorker: () => { throw new Error('x'); } })).toEqual(importPayload(PAYLOAD));
  });

  it('검증 실패는 워커를 만들지 않고 바로 돌려준다', async () => {
    const create = vi.fn(() => fakeWorker());
    expect(await runImport({ v: 2 }, { createWorker: create })).toMatchObject({ ok: false, code: 'unsupported-version' });
    expect(create).not.toHaveBeenCalled();
  });

  it('handleImportMessage는 이상한 입력에도 실패 사유', () => {
    expect(handleImportMessage(null).result).toMatchObject({ ok: false, code: 'parse-error' });
    expect(handleImportMessage({ id: 3, prepared: 'x' })).toMatchObject({ id: 3, result: { ok: false } });
    const p = prepareImport(PAYLOAD);
    expect(p.ok && handleImportMessage({ id: 7, prepared: p.prepared }).result.ok).toBe(true);
  });
});

describe('해시는 해석 전에 지운다', () => {
  const mk = (hash: string) => {
    const loc = { hash, pathname: '/app/', search: '?a=1' };
    const calls: string[] = [];
    const hist = { replaceState: (_d: unknown, _u: string, url?: string) => { calls.push(String(url)); loc.hash = ''; } };
    return { loc, hist, calls };
  };

  it('takeImportHash: 가져오기 해시면 지우고 돌려줌, 아니면 그대로', () => {
    const a = mk('#import=abc');
    expect(takeImportHash(a.loc, a.hist)).toBe('#import=abc');
    expect(a.calls).toEqual(['/app/?a=1']);
    const b = mk('#settings');
    expect(takeImportHash(b.loc, b.hist)).toBeNull();
    expect(b.calls).toEqual([]);
  });

  it('receiveFromHash: 첫 await 전에(동기적으로) 주소가 지워지고, 실패해도 지워진 채', async () => {
    const a = mk('#import=@@@잘못된값');
    const pending = receiveFromHash({ location: a.loc, history: a.hist });
    expect(a.calls.length).toBe(1); // 해석 시작 전
    expect(await pending).toMatchObject({ ok: false, code: 'bad-encoding' });
    expect(a.loc.hash).toBe('');
  });

  it('receiveFromHash: 정상 링크 → 워커 해석 결과와 경로(link)', async () => {
    const hash = await encodeImportHash({ v: 1, url: PAYLOAD.url, title: PAYLOAD.title, html: PAYLOAD.html });
    const a = mk(hash);
    const r = await receiveFromHash({ location: a.loc, history: a.hist, createWorker: () => fakeWorker() });
    expect(r && r.ok && r.channel).toBe('link');
    expect(r && r.ok && r.result.site).toBe('chordtool');
    expect(a.calls.length).toBe(1);
  });

  it('가져오기 해시가 없으면 null', async () => {
    const a = mk('');
    expect(await receiveFromHash({ location: a.loc, history: a.hist })).toBeNull();
  });
});

describe('미리보기 출처(보안 검토 하6)', () => {
  it('호스트는 url을 URL로 해석한 값만, 링크 경로는 주의 문구', () => {
    expect(previewSource({ url: 'https://chordtool.com/song/1?x=1' }, 'link')).toEqual({
      host: 'chordtool.com',
      label: 'chordtool.com',
      caution: '링크로 받은 내용입니다. 내가 보낸 것이 아니면 저장하지 마세요.',
    });
    expect(previewSource({ url: '' }, 'paste')).toEqual({ host: '', label: '직접 붙여넣음', caution: null });
    expect(previewSource({ url: 'javascript:alert(1)' }, 'clipboard').host).toBe('');
    expect(previewSource({ url: 'https://u:p@chordtool.com/' }, 'clipboard').host).toBe('');
  });

  it('사용자정보(user:pass@)가 든 주소는 받지 않는다', () => {
    expect(importPayload({ v: 1, url: 'https://user:pass@chordtool.com/x', title: '', text: '[C]가' })).toMatchObject({ ok: false, code: 'bad-url' });
    expect(importPayload({ v: 1, url: 'https://user@chordtool.com/x', title: '', text: '[C]가' })).toMatchObject({ ok: false, code: 'bad-url' });
  });
});
