// 빌드 전 도감 검사(E2). 오류가 하나라도 있으면 종료 코드 1 → 빌드 실패.
import { readFileSync } from 'node:fs';
import { checkCatalog } from '../src/lib/catalog-check.js';

const path = new URL('../src/data/plants.json', import.meta.url);
let data;
try { data = JSON.parse(readFileSync(path, 'utf8')); } catch (e) { console.error('도감 JSON 읽기 실패:', e.message); process.exit(1); }
const r = checkCatalog(data);
if (!r.ok) {
  console.error(`도감 검사 실패: 오류 ${r.errors.length}건`);
  for (const e of r.errors) console.error(' -', e);
  process.exit(1);
}
console.log(`도감 검사 통과: ${data.plants.length}종, catalogVersion ${data.catalogVersion}, 오류 0`);
