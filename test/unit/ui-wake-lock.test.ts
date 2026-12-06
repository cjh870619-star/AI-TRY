// 화면 꺼짐 방지: 잡기·놓기·숨김 뒤 다시 잡기·미지원·거부
import { describe, it, expect } from 'vitest';
import { ScreenWake } from '../../src/practice/wake-lock.ts';

function fakeDoc() {
  const fs = new Set<() => void>();
  return { visibilityState: 'visible', addEventListener: (_: string, f: () => void) => fs.add(f), removeEventListener: (_: string, f: () => void) => fs.delete(f), fire() { fs.forEach((f) => f()); }, fs };
}
function fakeNav(fail = false) {
  const log: string[] = [];
  let rel: (() => void) | null = null;
  return {
    log, releaseBySystem: () => rel?.(),
    wakeLock: { request: async () => { if (fail) throw new Error('NotAllowed'); log.push('req'); return { released: false, release: async () => { log.push('rel'); }, addEventListener: (_: string, f: () => void) => { rel = f; } }; } },
  };
}

describe('ScreenWake', () => {
  it('acquire → on, release → off', async () => {
    const n = fakeNav(), d = fakeDoc();
    const w = new ScreenWake(n, d);
    expect(await w.acquire()).toBe('on');
    await w.release();
    expect(w.state).toBe('off');
    expect(n.log).toEqual(['req', 'rel']);
    expect(d.fs.size).toBe(0);
  });
  it('system release while hidden → re-acquire when visible', async () => {
    const n = fakeNav(), d = fakeDoc();
    const w = new ScreenWake(n, d);
    await w.acquire();
    d.visibilityState = 'hidden';
    n.releaseBySystem();
    expect(w.state).toBe('off');
    d.visibilityState = 'visible';
    d.fire();
    await new Promise((r) => setTimeout(r, 0));
    expect(w.state).toBe('on');
    expect(n.log).toEqual(['req', 'req']);
  });
  it('unsupported and denied', async () => {
    expect(await new ScreenWake({}, fakeDoc()).acquire()).toBe('unsupported');
    expect(await new ScreenWake(fakeNav(true), fakeDoc()).acquire()).toBe('denied');
  });
});
