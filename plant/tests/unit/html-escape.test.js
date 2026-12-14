// innerHTML에 넣는 값 이스케이프 확인(체크리스트: 외부 입력 이스케이프)
import { describe, it, expect } from 'vitest';
import { html, raw } from '../../src/ui/html.js';

describe('html 템플릿 이스케이프', () => {
  it('값은 모두 이스케이프', () => {
    const v = `<img src=x onerror="alert('1')">&\``;
    expect(String(html`<p title="${v}">${v}</p>`)).toBe('<p title="&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;&#96;">&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;&#96;</p>');
  });
  it('배열·중첩 템플릿은 그대로, 배열 안 문자열은 이스케이프', () => {
    expect(String(html`<ul>${['<a>', html`<li>${'<b>'}</li>`]}</ul>`)).toBe('<ul>&lt;a&gt;<li>&lt;b&gt;</li></ul>');
  });
  it('null·undefined·불리언은 빈 문자열, raw는 그대로', () => {
    expect(String(html`${null}${undefined}${false}${raw('<i></i>')}${0}`)).toBe('<i></i>0');
  });
});
