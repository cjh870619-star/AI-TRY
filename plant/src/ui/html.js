// 안전한 HTML 조립: html`...${값}...` 의 모든 값은 자동 이스케이프. raw()/html``로 만든 조각만 그대로 넣음.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
export const escapeHtml = (s) => String(s).replace(/[&<>"'`]/g, (c) => ESC[c]);

class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Safe(String(s));
const part = (v) => {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return escapeHtml(v);
};
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += part(vals[i]) + strings[i + 1];
  return new Safe(out);
}
export const icon = (id, cls = 'ic') => raw(`<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`);
