/**
 * 배포 전 검사(D11): 빌드 결과물(dist)에 대표가 채울 자리표시가 남아 있으면 실패한다.
 * GitHub Pages 배포 작업(.github/workflows/deploy.yml)이 build 뒤에 돌린다 → 남아 있으면 배포되지 않는다.
 * 실행: npm run check:release
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RELEASE_PLACEHOLDERS } from '../src/config/operator.ts';

export function findPlaceholders(dir: string, marks: readonly string[] = RELEASE_PLACEHOLDERS): { file: string; mark: string }[] {
  const out: { file: string; mark: string }[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(html|js|css|json|webmanifest|txt)$/.test(name)) continue;
      const text = readFileSync(p, 'utf8');
      for (const m of marks) if (text.includes(m)) out.push({ file: p, mark: m });
    }
  };
  walk(dir);
  return out;
}

if (process.argv[1] && /check-release/.test(process.argv[1])) {
  const found = findPlaceholders(process.argv[2] ?? 'dist');
  if (found.length) {
    console.error('배포 중지: 대표가 채울 자리표시가 남아 있습니다(src/config/operator.ts, src/privacy/privacy-text.ts, src/ui/AnalyticsConsent.tsx, index.html).');
    for (const f of found) console.error(`  ${f.mark}  ←  ${f.file}`);
    process.exit(1);
  }
  console.log('자리표시 0건: 배포 가능');
}
