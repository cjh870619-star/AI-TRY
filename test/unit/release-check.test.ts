// D11 배포 전 검사: 자리표시가 남은 결과물은 배포하지 않는다
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findPlaceholders } from '../../scripts/check-release.ts';
import { RELEASE_PLACEHOLDERS } from '../../src/config/operator.ts';

describe('배포 전 자리표시 검사', () => {
  it('요청서의 4개 자리표시를 모두 잡음', () => {
    for (const m of ['[문의메일]', '[대표 확인', '[시행일]', '[확인 후 기재]']) expect(RELEASE_PLACEHOLDERS).toContain(m);
  });
  it('남아 있으면 찾고, 없으면 0건', () => {
    const d = mkdtempSync(join(tmpdir(), 'rel-'));
    mkdirSync(join(d, 'assets'));
    writeFileSync(join(d, 'index.html'), '<p>ok</p>');
    writeFileSync(join(d, 'assets', 'a.js'), 'const m="[문의메일]"');
    expect(findPlaceholders(d).map((f) => f.mark)).toEqual(['[문의메일]']);
    writeFileSync(join(d, 'assets', 'a.js'), 'const m="me@example.com"');
    expect(findPlaceholders(d)).toEqual([]);
  });
});
