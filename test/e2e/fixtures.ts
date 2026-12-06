// 공통 시험 걸이: 모든 화면에서 CSP 위반(securitypolicyviolation)과 페이지 오류를 모아, 시험이 끝날 때 0건인지 확인한다.
import { test as base, expect } from '@playwright/test';

export const test = base.extend<{ cspGuard: void }>({
  cspGuard: [async ({ page }, use) => {
    const errors: string[] = [];
    await page.addInitScript(() => {
      const w = window as unknown as { __csp: string[] };
      w.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    await use();
    const csp = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []).catch(() => [] as string[]);
    expect(csp, 'CSP 위반').toEqual([]);
    expect(errors, '페이지 오류').toEqual([]);
  }, { auto: true }],
});
export { expect };
