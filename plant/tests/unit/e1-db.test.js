// E1 저장소 계층: CRUD · 트랜잭션 롤백 · updatedAt 갱신
import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { openDb } from '../../src/lib/db.js';

let db, clock;
beforeEach(async () => {
  clock = { t: Date.parse('2026-12-12T00:00:00Z') };
  db = await openDb({ name: 'test', idb: new IDBFactory(), now: () => new Date(clock.t) });
});

const plant = (over = {}) => ({
  id: 'p1', nickname: '몬디', nameStatus: 'confirmed', catalogId: 'monstera-deliciosa',
  scientificName: 'Monstera deliciosa', photoId: null, acquiredAt: '2026-12-12',
  water: { override: null, snoozeUntil: null }, archived: false, ...over,
});

describe('E1 저장소', () => {
  it('식물 저장·조회·목록·삭제', async () => {
    await db.savePlant(plant());
    expect((await db.get('plants', 'p1')).nickname).toBe('몬디');
    await db.savePlant(plant({ id: 'p2', nickname: '스투' }));
    expect((await db.getAll('plants')).length).toBe(2);
    await db.delete('plants', 'p1');
    expect(await db.get('plants', 'p1')).toBeUndefined();
    expect((await db.getAll('plants')).map((p) => p.id)).toEqual(['p2']);
  });

  it('저장할 때 createdAt은 처음 한 번, updatedAt은 매번 갱신', async () => {
    await db.savePlant(plant());
    const a = await db.get('plants', 'p1');
    expect(a.createdAt).toBe('2026-12-12T00:00:00.000Z');
    expect(a.updatedAt).toBe('2026-12-12T00:00:00.000Z');
    clock.t += 60_000;
    await db.savePlant({ ...a, nickname: '몬디2' });
    const b = await db.get('plants', 'p1');
    expect(b.createdAt).toBe('2026-12-12T00:00:00.000Z');
    expect(b.updatedAt).toBe('2026-12-12T00:01:00.000Z');
    expect(b.nickname).toBe('몬디2');
  });

  it('기록 추가·식물별 조회·삭제', async () => {
    await db.savePlant(plant());
    await db.addRecord({ id: 'r1', plantId: 'p1', type: 'water', date: '2026-12-10' });
    await db.addRecord({ id: 'r2', plantId: 'p1', type: 'note', date: '2026-12-11', note: '잎 끝 마름' });
    await db.addRecord({ id: 'r3', plantId: 'p9', type: 'water', date: '2026-12-11' });
    const rs = await db.recordsFor('p1');
    expect(rs.map((r) => r.id).sort()).toEqual(['r1', 'r2']);
    expect(rs.find((r) => r.id === 'r1').createdAt).toBe('2026-12-12T00:00:00.000Z');
    await db.delete('records', 'r1');
    expect((await db.recordsFor('p1')).map((r) => r.id)).toEqual(['r2']);
  });

  it('기록 저장 시 변경 시각(lastChangeAt) 설정이 갱신됨', async () => {
    await db.savePlant(plant());
    expect(await db.getSetting('lastChangeAt')).toBe('2026-12-12T00:00:00.000Z');
  });

  it('사진(ArrayBuffer) 저장·조회', async () => {
    const buf = new Uint8Array([1, 2, 3]).buffer;
    await db.put('photos', { id: 'ph1', mime: 'image/jpeg', main: buf, thumb: buf });
    const got = await db.get('photos', 'ph1');
    expect(new Uint8Array(got.main)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('설정 값 읽기·쓰기', async () => {
    expect(await db.getSetting('calendarTime', '08:00')).toBe('08:00');
    await db.setSetting('calendarTime', '07:30');
    expect(await db.getSetting('calendarTime')).toBe('07:30');
  });

  it('트랜잭션 중간 오류 → 모두 원상태(롤백)', async () => {
    await db.savePlant(plant());
    await expect(
      db.tx(['plants', 'records'], (s) => {
        s.plants.put(plant({ id: 'p2' }));
        s.records.put({ id: 'r1', plantId: 'p2', type: 'water', date: '2026-12-12' });
        throw new Error('중간 실패');
      }),
    ).rejects.toThrow('중간 실패');
    expect((await db.getAll('plants')).map((p) => p.id)).toEqual(['p1']);
    expect(await db.getAll('records')).toEqual([]);
  });

  it('트랜잭션 안 요청 오류(같은 키 add) → 롤백', async () => {
    await expect(
      db.tx(['records'], (s) => {
        s.records.add({ id: 'dup', plantId: 'p1', type: 'water', date: '2026-12-12' });
        s.records.add({ id: 'dup', plantId: 'p1', type: 'water', date: '2026-12-12' });
      }),
    ).rejects.toBeTruthy();
    expect(await db.getAll('records')).toEqual([]);
  });

  it('clearAll: 모든 저장소 비우기', async () => {
    await db.savePlant(plant());
    await db.addRecord({ id: 'r1', plantId: 'p1', type: 'water', date: '2026-12-10' });
    await db.clearAll();
    expect(await db.getAll('plants')).toEqual([]);
    expect(await db.getAll('records')).toEqual([]);
  });
});
