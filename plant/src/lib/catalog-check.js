// E2 도감 스키마 검사: JSON Schema(draft 2020-12) + 추가 규칙(유일성·출처 필드 연결·학명 중복)
// 빌드(scripts/check-catalog.mjs)와 단위 테스트에서만 씀(앱 번들에는 들어가지 않음).
import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../data/catalog.schema.json' with { type: 'json' };
import { norm } from './match.js';

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = ajv.compile(schema);
const REQUIRED_SOURCED = ['light', 'water', 'temperature', 'humidity', 'toxicity'];

export function checkCatalog(d) {
  const errors = [];
  if (!validate(d)) {
    for (const e of validate.errors) errors.push(`스키마 ${e.instancePath || '/'} ${e.message}`);
    return { ok: false, errors };
  }
  const sids = d.sourcesIndex.map((s) => s.id);
  if (new Set(sids).size !== sids.length) errors.push('sourcesIndex id 중복');
  const ids = new Set();
  const names = new Set();
  const normOwner = new Map(); // 정규화 학명 → 항목 id
  for (const p of d.plants) {
    const at = p.id;
    if (ids.has(p.id)) errors.push(`${at}: id 중복`);
    ids.add(p.id);
    if (names.has(p.nameKo)) errors.push(`${at}: nameKo 중복`);
    names.add(p.nameKo);
    if (p.genus !== p.scientificName.split(' ')[0]) errors.push(`${at}: genus가 학명 첫 단어와 다름`);
    if (p.light.luxMin !== undefined && p.light.luxMax !== undefined && p.light.luxMin > p.light.luxMax) errors.push(`${at}: luxMin > luxMax`);
    for (const s of ['spring', 'summer', 'autumn', 'winter']) {
      const [a, b] = p.water[s].intervalDays;
      if (a > b) errors.push(`${at}: water.${s}.intervalDays 최소 > 최대`);
    }
    const t = p.temperature;
    if (!(t.winterMin <= t.optimalMin && t.optimalMin <= t.optimalMax)) errors.push(`${at}: 온도 순서(winterMin ≤ optimalMin ≤ optimalMax) 아님`);
    if (p.humidity.minPercent !== undefined && p.humidity.maxPercent !== undefined && p.humidity.minPercent > p.humidity.maxPercent) errors.push(`${at}: 습도 최소 > 최대`);
    for (const src of p.sources) if (!sids.includes(src.sourceId)) errors.push(`${at}: sourceId '${src.sourceId}'가 sourcesIndex에 없음`);
    const covered = new Set(p.sources.flatMap((s) => s.fields));
    for (const f of REQUIRED_SOURCED) if (!covered.has(f)) errors.push(`${at}: ${f} 필드의 출처 연결 없음`);
    for (const name of [p.scientificName, ...p.synonyms]) {
      const n = norm(name);
      const owner = normOwner.get(n);
      if (owner !== undefined && owner !== p.id) errors.push(`${at}: 학명/동의어 '${name}'가 ${owner}와 중복`);
      else if (owner === p.id && name !== p.scientificName) errors.push(`${at}: 같은 항목 안 학명/동의어 중복 '${name}'`);
      normOwner.set(n, p.id);
    }
  }
  return { ok: errors.length === 0, errors };
}
