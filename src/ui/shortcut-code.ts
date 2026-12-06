/** docs/shortcut.js 의 '__APP_URL__' 자리를 실제 앱 주소로 바꾼다(작은따옴표 문자열 안전 처리) */
export function shortcutCode(template: string, appUrl: string): string {
  const safe = appUrl.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n\u2028\u2029]/g, '');
  return template.replace("'__APP_URL__'", `'${safe}'`);
}

/** 지금 열린 앱의 주소(해시·쿼리 제외) */
export function currentAppUrl(loc: Location = globalThis.location): string {
  return loc.origin + loc.pathname;
}
