// E2 도감 로더·스키마 검사: 정상·오류 샘플 각 10개 이상 + 12_plants.json 통과
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkCatalog } from '../../src/lib/catalog-check.js';

const real = JSON.parse(readFileSync(new URL('../../src/data/plants.json', import.meta.url), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const base = () => {
  const d = clone(real);
  d.plants = [clone(real.plants[0]), clone(real.plants[1])];
  return d;
};
const mut = (fn) => { const d = base(); fn(d, d.plants[0], d.plants[1]); return d; };

const valid = {
  '실제 12_plants.json 30종': clone(real),
  '2종만': base(),
  '1종만': mut((d) => { d.plants = [d.plants[0]]; }),
  '선택 필드 모두 뺌': mut((d, p) => { for (const k of ['aliasesKo', 'nameEn', 'features', 'cautions', 'repot', 'scientificNameAuthorship', 'familyKo']) delete p[k]; }),
  '이미지 4필드 모두 있음': mut((d, p) => { p.image = { file: 'a.jpg', credit: '팀', license: 'CC BY', url: 'https://example.org/a' }; }),
  '독성 unknown': mut((d, p) => { p.toxicity = { pets: 'unknown', humans: 'unknown', text: '확인 안 됨' }; p.sources[0].fields.push('toxicity'); }),
  '습도 비율 없음': mut((d, p) => { p.humidity = { level: 'medium' }; }),
  '빛 lux 없음': mut((d, p) => { p.light = { level: 'low', text: '어두운 곳' }; }),
  '동의어 빈 배열': mut((d, p) => { p.synonyms = []; }),
  '잡종 학명': mut((d, p) => { p.scientificName = 'Monstera × testii'; p.id = 'monstera-x-testii'; }),
  '속 동의어 있음': mut((d, p) => { p.genusSynonyms = ['Tornelia']; }),
  'repot 간격 있음': mut((d, p) => { p.repot = { intervalYears: [1, 2], text: '1~2년마다' }; }),
};

const invalid = {
  '독성 누락': mut((d, p) => { delete p.toxicity; }),
  'intervalDays 최소>최대': mut((d, p) => { p.water.winter.intervalDays = [21, 14]; }),
  'intervalDays 61일': mut((d, p) => { p.water.summer.intervalDays = [3, 61]; }),
  '계절 하나 누락': mut((d, p) => { delete p.water.autumn; }),
  '물 code 잘못': mut((d, p) => { p.water.spring.code = 'sometimes'; }),
  '동의어가 다른 항목 학명과 중복': mut((d, p, q) => { q.synonyms.push('Monstera deliciosa'); }),
  '동의어끼리 중복(정규화 후)': mut((d, p, q) => { p.synonyms.push('Foo  bar'); q.synonyms.push('foo bar'); }),
  'genus 불일치': mut((d, p) => { p.genus = 'Philodendron'; }),
  'category 잘못': mut((d, p) => { p.category = 'tree'; }),
  'summary 80자 초과': mut((d, p) => { p.summary = '가'.repeat(81); }),
  'sourceId 없음': mut((d, p) => { p.sources[0].sourceId = 'nowhere'; }),
  '물 출처 연결 없음': mut((d, p) => { p.sources.forEach((s) => { s.fields = s.fields.filter((f) => f !== 'water'); }); }),
  'aspcaUrl 다른 도메인': mut((d, p) => { p.toxicity.aspcaUrl = 'https://evil.example.com/x'; }),
  'id 중복': mut((d, p, q) => { q.id = p.id; }),
  'nameKo 중복': mut((d, p, q) => { q.nameKo = p.nameKo; }),
  '온도 순서 잘못': mut((d, p) => { p.temperature.winterMin = 30; }),
  '이미지 필드 일부만': mut((d, p) => { p.image = { file: 'a.jpg' }; }),
  '비료 월 13': mut((d, p) => { p.fertilizer.months = [3, 13]; }),
  'schemaVersion 2': mut((d) => { d.schemaVersion = 2; }),
  'checkedAt 형식': mut((d, p) => { p.sources[0].checkedAt = '2026/12/12'; }),
  'id 형식(대문자)': mut((d, p) => { p.id = 'Monstera'; }),
  'sourcesIndex id 중복': mut((d) => { d.sourcesIndex.push(clone(d.sourcesIndex[0])); }),
  'lux 최소>최대': mut((d, p) => { p.light.luxMin = 9000; p.light.luxMax = 100; }),
};

describe('E2 도감 스키마 검사', () => {
  it('정상 샘플 10개 이상, 오류 샘플 10개 이상', () => {
    expect(Object.keys(valid).length).toBeGreaterThanOrEqual(10);
    expect(Object.keys(invalid).length).toBeGreaterThanOrEqual(10);
  });
  for (const [name, d] of Object.entries(valid)) {
    it(`정상: ${name}`, () => {
      const r = checkCatalog(d);
      expect(r.errors).toEqual([]);
      expect(r.ok).toBe(true);
    });
  }
  for (const [name, d] of Object.entries(invalid)) {
    it(`오류: ${name}`, () => {
      const r = checkCatalog(d);
      expect(r.ok).toBe(false);
      expect(r.errors.length).toBeGreaterThan(0);
    });
  }
  it('12_plants.json은 30종, 오류 0', () => {
    const r = checkCatalog(real);
    expect(real.plants.length).toBe(30);
    expect(r.errors).toEqual([]);
  });
});
