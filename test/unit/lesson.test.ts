// 강사용 수업 묶음 링크(추천안 1차)
import { describe, it, expect } from 'vitest';
import { buildLessonLink, decodeLesson, isLessonHash, lessonId, normalizeLessons, upsertLesson, LESSON_MAX_SONGS } from '../../src/lesson/lesson.ts';

const known = new Set(['original-hello-ukulele', 'arirang', 'catalog-santa-lucia']);
const APP = 'https://cjh870619-star.github.io/WassupUkulele/?x=1#old';

describe('수업 묶음 링크', () => {
  it('만들기 → 열기: 이름·곡 순서 그대로, 앱 주소의 쿼리·해시는 버림', () => {
    const link = buildLessonLink('3월 1주 수업', ['arirang', 'catalog-santa-lucia', 'arirang'], APP);
    expect(link.startsWith('https://cjh870619-star.github.io/WassupUkulele/#lesson=')).toBe(true);
    expect(link.length).toBeLessThan(200);
    const h = link.slice(link.indexOf('#'));
    expect(isLessonHash(h)).toBe(true);
    expect(decodeLesson(h, known)).toEqual({ title: '3월 1주 수업', songIds: ['arirang', 'catalog-santa-lucia'] });
  });
  it('앱에 없는 곡(개인 곡 등)은 버리고, 남는 곡이 없으면 null', () => {
    const h = buildLessonLink('x', ['imp-1', 'arirang'], APP).split('#')[1]!;
    expect(decodeLesson('#' + h, known)?.songIds).toEqual(['arirang']);
    expect(decodeLesson('#' + buildLessonLink('x', ['imp-1'], APP).split('#')[1]!, known)).toBeNull();
    expect(decodeLesson('#lesson=@@@', known)).toBeNull();
    expect(decodeLesson('#import=abc', known)).toBeNull();
  });
  it('곡 수·이름 길이 제한, 빈 이름은 수업 곡', () => {
    const many = Array.from({ length: 30 }, (_, i) => `s${i}`);
    const k2 = new Set(many);
    const d = decodeLesson('#' + buildLessonLink('', many, APP).split('#')[1]!, k2)!;
    expect(d.songIds).toHaveLength(LESSON_MAX_SONGS);
    expect(d.title).toBe('수업 곡');
    expect(decodeLesson('#' + buildLessonLink('가'.repeat(80), ['arirang'], APP).split('#')[1]!, known)!.title).toHaveLength(40);
  });
  it('저장 목록: 같은 묶음은 하나, 손상값 건너뜀', () => {
    const id = lessonId('a', ['arirang']);
    expect(lessonId('a', ['arirang'])).toBe(id);
    expect(lessonId('a', ['arirang', 'catalog-santa-lucia'])).not.toBe(id);
    let list = upsertLesson([], { id, title: 'a', songIds: ['arirang'], at: 1 });
    list = upsertLesson(list, { id, title: 'a', songIds: ['arirang'], at: 2 });
    expect(list).toHaveLength(1);
    expect(normalizeLessons([...list, { id: 'z' }, { id: 'y', title: 't', songIds: ['imp'], at: 1 }], known)).toEqual(list);
  });
});
