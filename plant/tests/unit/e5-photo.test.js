// E5 사진 처리 — 크기 계산·EXIF 탐지(순수 함수). 실제 canvas 재인코딩은 tests/e2e/e5-photo.spec.js(브라우저)에서 검사.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sizeForIdentify, sizeForMain, sizeForThumb, jpegSegments, jpegHasExif, PHOTO } from '../../src/lib/photo.js';

describe('E5 크기 기준(3-4)', () => {
  it('판별용: 짧은 변 1280으로 축소', () => {
    expect(sizeForIdentify(4032, 3024)).toEqual({ w: 1707, h: 1280 });
    expect(sizeForIdentify(3024, 4032)).toEqual({ w: 1280, h: 1707 });
  });
  it('작으면 확대하지 않음', () => {
    expect(sizeForIdentify(800, 600)).toEqual({ w: 800, h: 600 });
    expect(sizeForMain(640, 480)).toEqual({ w: 640, h: 480 });
  });
  it('저장용: 짧은 변 1280, 긴 변 최대 2048', () => {
    expect(sizeForMain(4032, 3024)).toEqual({ w: 1707, h: 1280 });
    expect(sizeForMain(8000, 1000)).toEqual({ w: 2048, h: 256 });
  });
  it('썸네일: 긴 변 320', () => {
    expect(sizeForThumb(4032, 3024)).toEqual({ w: 320, h: 240 });
    expect(sizeForThumb(3024, 4032)).toEqual({ w: 240, h: 320 });
    expect(sizeForThumb(200, 100)).toEqual({ w: 200, h: 100 });
  });
  it('JPEG 품질 값', () => {
    expect(PHOTO.identify.quality).toBe(0.9);
    expect(PHOTO.main.quality).toBe(0.85);
    expect(PHOTO.thumb.quality).toBe(0.7);
  });
});

describe('E5 EXIF 탐지기(검사 도구)', () => {
  const withExif = readFileSync(new URL('../fixtures/exif-gps-orient6.jpg', import.meta.url));
  const noExif = readFileSync(new URL('../fixtures/no-exif.jpg', import.meta.url));
  it('EXIF·GPS 있는 사진을 찾아냄', () => {
    expect(jpegHasExif(withExif.buffer.slice(withExif.byteOffset, withExif.byteOffset + withExif.byteLength))).toBe(true);
  });
  it('EXIF 없는 사진은 false', () => {
    expect(jpegHasExif(noExif.buffer.slice(noExif.byteOffset, noExif.byteOffset + noExif.byteLength))).toBe(false);
  });
  it('JPEG가 아니면 빈 목록', () => {
    expect(jpegSegments(new Uint8Array([1, 2, 3]).buffer)).toEqual([]);
  });
});
