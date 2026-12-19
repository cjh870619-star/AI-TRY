// 12. 19. 전 화면 점검: 휴대폰 뒤로 동작이 누를 '돌아가기' 단추 찾기
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { findBackButton } from '../../src/ui/nav-back.ts';

const d = (html: string) => new JSDOM(`<body>${html}</body>`).window.document;

describe('findBackButton', () => {
  it('data-testid="back" 단추를 먼저 고른다', () => {
    const doc = d('<div class="screen"><header class="appbar"><button id="x"><svg><use href="#i-back"/></svg>a</button></header><button data-testid="back" id="b">b</button></div>');
    expect(findBackButton(doc)?.id).toBe('b');
  });
  it('testid가 없으면 머리말의 ‹ 아이콘 단추', () => {
    const doc = d('<div class="screen"><header class="appbar"><button id="o">구간</button><button id="x"><svg><use href="#i-back"/></svg>수업 묶음</button></header></div>');
    expect(findBackButton(doc)?.id).toBe('x');
  });
  it('돌아가기 단추가 없는 화면(연습 진행 중 등)은 null', () => {
    expect(findBackButton(d('<div class="screen"><header class="appbar"><h1>튜너</h1></header></div>'))).toBeNull();
  });
});
