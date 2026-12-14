// E3 학명 매칭: 12_content.md 매칭 35건 + 정규화·후보 묶기 사례
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { norm, speciesKey, matchName, buildCandidates } from '../../src/lib/match.js';

const catalog = JSON.parse(readFileSync(new URL('../../src/data/plants.json', import.meta.url), 'utf8')).plants;
const cases = JSON.parse(readFileSync(new URL('../fixtures/match-cases.json', import.meta.url), 'utf8'));

describe('E3 정규화', () => {
  it.each([
    ['  Monstera   Deliciosa ', 'monstera deliciosa'],
    ['Pelargonium x hortorum', 'pelargonium × hortorum'],
    ['Pelargonium ×hortorum', 'pelargonium × hortorum'],
    ['Pelargonium × hortorum', 'pelargonium × hortorum'],
    ["Dracaena fragrans 'Massangeana'", 'dracaena fragrans'],
    ['Ficus elastica cv. Robusta', 'ficus elastica'],
    ['Hoya carnosa var. compacta', 'hoya carnosa var. compacta'],
  ])('norm(%s)', (a, b) => expect(norm(a)).toBe(b));
  it('speciesKey는 아종·변종·품종 앞까지(잡종은 3토큰)', () => {
    expect(speciesKey('Hoya carnosa var. compacta')).toBe('hoya carnosa');
    expect(speciesKey('Begonia cucullata subsp. x')).toBe('begonia cucullata');
    expect(speciesKey('Pelargonium x hortorum')).toBe('pelargonium × hortorum');
  });
});

describe('E3 매칭 — 12_content.md 35건', () => {
  it('fixture가 12_content.md 6장 코드블록과 같음(원문이 있으면)', () => {
    const md = new URL('../../../12_content.md', import.meta.url);
    if (!existsSync(md)) return;
    const t = readFileSync(md, 'utf8').split('## 6. 매칭 테스트 목록')[1];
    const block = /```json\n([\s\S]*?)```/.exec(t)[1];
    expect(JSON.parse(block)).toEqual(cases);
  });
  it('35건', () => expect(cases.length).toBe(35));
  for (const c of cases) {
    it(`${c.input} → ${c.expectedMatch} ${c.expectedIds.join(',')}`, () => {
      const r = matchName(c.input, catalog);
      expect(r.kind).toBe(c.expectedMatch);
      expect([...r.ids].sort()).toEqual([...c.expectedIds].sort());
    });
  }
  it('API genus 필드가 학명 첫 단어와 달라도 genus 필드로 속 일치', () => {
    const r = matchName('Unknownus planta', catalog, { genus: 'Ficus' });
    expect(r.kind).toBe('genus');
    expect(r.ids.sort()).toEqual(['ficus-elastica', 'ficus-lyrata']);
  });
  it('저자명이 붙어 들어와도(방어) 종 일치하지 않으면 speciesKey로 맞춤', () => {
    expect(matchName('Monstera deliciosa Liebm.', catalog).ids).toEqual(['monstera-deliciosa']);
  });
  it('빈 값·이상한 값은 none', () => {
    expect(matchName('', catalog).kind).toBe('none');
    expect(matchName(null, catalog).kind).toBe('none');
    expect(matchName('<script>', catalog).kind).toBe('none');
  });
});

const R = (sci, score, genus) => ({ sci, score, genus: genus ?? sci.split(' ')[0], family: '', commonNames: [] });

describe('E3 후보 카드 만들기(2-3·2-4·2-5)', () => {
  it('가능성 단계: 0.5 이상 높음, 0.2 이상 보통, 그 아래 낮음', () => {
    const c = buildCandidates([R('Epipremnum aureum', 0.5), R('Ficus lyrata', 0.2), R('Hedera helix', 0.199)], catalog);
    expect(c.map((x) => x.level)).toEqual(['high', 'mid', 'low']);
  });
  it('종 일치 카드에 도감 id, 학명, 매칭 종류', () => {
    const [c] = buildCandidates([R('Scindapsus aureus', 0.8)], catalog);
    expect(c).toMatchObject({ kind: 'species', matchKind: 'synonym', catalogIds: ['epipremnum-aureum'], sci: 'Scindapsus aureus' });
  });
  it('같은 도감 항목에 걸린 후보는 점수 높은 쪽 1장으로 묶음(점수 합산 안 함)', () => {
    const c = buildCandidates([R('Epipremnum aureum', 0.6), R('Scindapsus aureus', 0.2), R('Hedera helix', 0.1)], catalog);
    expect(c.length).toBe(2);
    expect(c[0]).toMatchObject({ catalogIds: ['epipremnum-aureum'], score: 0.6, mergedCount: 2 });
  });
  it('속만 일치(Sansevieria) → 산세베리아·스투키 모두 같은 무리 후보', () => {
    const [c] = buildCandidates([R('Sansevieria kirkii', 0.3)], catalog);
    expect(c.kind).toBe('genus');
    expect(c.genus).toBe('Sansevieria');
    expect(c.catalogIds.sort()).toEqual(['dracaena-angolensis', 'dracaena-trifasciata']);
  });
  it('속만 일치(Ficus) → 고무나무·떡갈잎고무나무 모두', () => {
    const [c] = buildCandidates([R('Ficus benjamina', 0.3)], catalog);
    expect(c.catalogIds.sort()).toEqual(['ficus-elastica', 'ficus-lyrata']);
  });
  it('같은 속 일치 후보 2개는 1장으로 묶음', () => {
    const c = buildCandidates([R('Ficus benjamina', 0.3), R('Ficus microcarpa', 0.2)], catalog);
    expect(c.length).toBe(1);
    expect(c[0].mergedCount).toBe(2);
  });
  it('도감에 없음', () => {
    const [c] = buildCandidates([{ ...R('Alocasia macrorrhizos', 0.4), commonNames: ['Giant taro'] }], catalog);
    expect(c).toMatchObject({ kind: 'none', catalogIds: [], commonNames: ['Giant taro'] });
  });
  it('0.05 미만은 숨김, 최대 5개', () => {
    const list = ['Hedera helix', 'Hoya carnosa', 'Pilea peperomioides', 'Ficus lyrata', 'Echeveria elegans', 'Cyclamen persicum', 'Begonia cucullata']
      .map((s, i) => R(s, 0.5 - i * 0.05));
    list.push(R('Hydrangea macrophylla', 0.04));
    const c = buildCandidates(list, catalog);
    expect(c.length).toBe(5);
    expect(c.some((x) => x.sci === 'Hydrangea macrophylla')).toBe(false);
  });
  it('모두 0.05 미만이면 상위 3개를 낮음으로', () => {
    const c = buildCandidates([R('Hedera helix', 0.01), R('Hoya carnosa', 0.04), R('Ficus lyrata', 0.02), R('Pilea peperomioides', 0.03)], catalog);
    expect(c.map((x) => x.sci)).toEqual(['Hoya carnosa', 'Pilea peperomioides', 'Ficus lyrata']);
    expect(c.every((x) => x.level === 'low')).toBe(true);
  });
  it('점수 순서가 뒤섞여 와도 내림차순 정렬', () => {
    const c = buildCandidates([R('Hedera helix', 0.1), R('Hoya carnosa', 0.7)], catalog);
    expect(c[0].sci).toBe('Hoya carnosa');
  });
  it('결과 없음 → 빈 배열', () => expect(buildCandidates([], catalog)).toEqual([]));
});
