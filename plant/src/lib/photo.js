// E5 사진 처리: canvas 재인코딩(EXIF·위치 정보 제거), 방향 보정, 판별용·저장용·썸네일 (11_plan 3-4)
export const PHOTO = {
  identify: { short: 1280, quality: 0.9 },
  main: { short: 1280, longMax: 2048, quality: 0.85 },
  thumb: { long: 320, quality: 0.7 },
};

function scale(w, h, k) {
  if (k >= 1) return { w, h };
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
export const sizeForIdentify = (w, h) => scale(w, h, PHOTO.identify.short / Math.min(w, h));
export const sizeForMain = (w, h) => scale(w, h, Math.min(PHOTO.main.short / Math.min(w, h), PHOTO.main.longMax / Math.max(w, h)));
export const sizeForThumb = (w, h) => scale(w, h, PHOTO.thumb.long / Math.max(w, h));

/** JPEG 마커 목록(검사용). JPEG가 아니면 []. */
export function jpegSegments(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return [];
  const out = [];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) break;
    const marker = b[i + 1];
    if (marker === 0xda || marker === 0xd9) { out.push({ marker }); break; }
    const len = (b[i + 2] << 8) | b[i + 3];
    out.push({ marker, start: i + 4, len: len - 2 });
    i += 2 + len;
  }
  return out;
}
/** APP1 'Exif' 세그먼트가 있으면 true */
export function jpegHasExif(buf) {
  const b = new Uint8Array(buf);
  return jpegSegments(buf).some((s) => s.marker === 0xe1 && String.fromCharCode(...b.subarray(s.start, s.start + 4)) === 'Exif');
}

export class PhotoError extends Error {
  constructor(msg = 'unreadable') { super(msg); this.kind = 'unreadable'; }
}

/** File/Blob → 방향이 보정된 그리기 원본 */
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 아래 방법으로 */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new PhotoError();
  } finally {
    URL.revokeObjectURL(url);
  }
}

function encode(src, { w, h }, quality) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new PhotoError())), 'image/jpeg', quality));
}

/**
 * 고른 사진 1장 → { identify, main, thumb } (모두 EXIF 없는 JPEG Blob)
 * 실패(HEIC 해독 불가 등) → PhotoError
 */
export async function processPhoto(file) {
  const src = await decode(file);
  const w = src.width || src.naturalWidth;
  const h = src.height || src.naturalHeight;
  if (!w || !h) throw new PhotoError();
  const [identify, main, thumb] = await Promise.all([
    encode(src, sizeForIdentify(w, h), PHOTO.identify.quality),
    encode(src, sizeForMain(w, h), PHOTO.main.quality),
    encode(src, sizeForThumb(w, h), PHOTO.thumb.quality),
  ]);
  src.close?.();
  return { identify, main, thumb, width: w, height: h };
}
