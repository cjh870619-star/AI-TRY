// 코드 확인 결과 → 화면 문구 변환 규칙(개발팀 F, U5; PM 결정 3번).
//  - muted 줄(신뢰도 high·medium)이 있으면 줄 안내를 먼저. mismatch여도 '다른 코드 같음'보다 '○줄이 안 울렸습니다'를 먼저.
//  - uncertain은 '다시 쳐 주세요'. 줄 번호 안내는 high·medium 줄만. unknown 줄은 '구분 불가'(점선 원).
//  - '다른 코드 같음'의 그림과 다른 곳 안내는 '짐작' 표시, 다른 줄 3개 이상이면 생략.
//  - 줄 표기는 G의 howto.ts 형식 'G줄(4번)'.
import { describe, it, expect } from 'vitest';
import { checkView, type CheckInput } from '../../src/ui/chord-check-view.ts';
import { bestShape } from '../../src/music/index.ts';

const C = bestShape('C')!; // 0,0,0,3 / 0,0,0,3
const F = bestShape('F')!; // 2,0,1,0 / 2,0,1,0
const BB = bestShape('Bb')!; // 3,2,1,1 바레 1프렛 2~3

function r(p: Partial<CheckInput> & { chord: string }): CheckInput {
  const shape = bestShape(p.chord)!;
  return {
    verdict: 'match', strings: ['rang', 'rang', 'rang', 'rang'], stringConfidence: ['high', 'high', 'high', 'high'], frets: [...shape.frets], ...p,
  };
}

describe('checkView: 맞음', () => {
  it('네 줄 모두 울림', () => {
    const v = checkView(r({ chord: 'C' }), C);
    expect(v.kind).toBe('match');
    expect(v.head).toEqual({ cls: 'ok', icon: 'i-ok', text: '맞음' });
    expect(v.say).toBe('C 소리가 납니다.');
    expect(v.sub).toBe('네 줄이 모두 울렸습니다.');
    expect(v.fixes).toEqual([]);
    expect(v.cells.map((c) => c.text)).toEqual(['울림', '울림', '울림', '울림']);
    expect(v.recent).toEqual({ cls: 'ok', icon: 'i-ok', text: '맞음' });
  });

  it('구분 불가 줄이 있으면 "모두 울렸다"고 하지 않는다', () => {
    const v = checkView(r({ chord: 'F', strings: ['unknown', 'rang', 'rang', 'unknown'], stringConfidence: ['low', 'high', 'high', 'low'] }), F);
    expect(v.sub).not.toContain('모두');
    expect(v.sub).toContain('G줄(4번)·A줄(1번)');
    expect(v.cells[0]).toEqual({ state: 'unknown', cls: 'na', icon: 'i-na', text: '구분 불가' });
    expect(v.cells[3]!.text).toBe('구분 불가');
  });

  it('맞음 + 개방현 한 줄 안 울림(F, C줄): 줄 안내 배너, 이웃 누르는 손가락(중지 2, G줄)', () => {
    const v = checkView(r({ chord: 'F', strings: ['rang', 'muted', 'rang', 'rang'], stringConfidence: ['medium', 'high', 'high', 'medium'] }), F);
    expect(v.kind).toBe('match');
    expect(v.sub).toBe('다만 C줄(3번)이 안 울렸습니다.');
    expect(v.cells[1]).toEqual({ state: 'muted', cls: 'bad', icon: 'i-bad', text: '안 울림' });
    expect(v.fixes).toHaveLength(1);
    expect(v.fixes[0]!.title).toBe('C줄(3번)이 안 울렸습니다');
    expect(v.fixes[0]!.body).toBe('누르지 않는 줄입니다. 옆 G줄(4번)을 누르는 중지(2)가 닿았을 수 있습니다. 중지를 세워 손끝으로 누르세요.');
    expect(v.aria).toContain('C줄(3번) 안 울림');
  });

  it('누르는 줄이 안 울림(C, A줄 약지 3프렛)', () => {
    const v = checkView(r({ chord: 'C', strings: ['rang', 'rang', 'rang', 'muted'] }), C);
    expect(v.fixes[0]!.body).toBe('약지(3)로 누른 3프렛을 프렛 쇠 바로 뒤에서 더 꾹 누르세요.');
  });

  it('바레 줄이 안 울림(Bb, A줄)', () => {
    const v = checkView(r({ chord: 'Bb', strings: ['rang', 'rang', 'rang', 'muted'] }), BB);
    expect(v.fixes[0]!.body).toBe('검지 바레가 A줄(1번)을 덜 누르고 있습니다. 검지를 살짝 바깥으로 굴려 눌러 보세요.');
  });

  it('줄 안내 배너는 최대 2개', () => {
    const v = checkView(r({ chord: 'C', strings: ['muted', 'muted', 'muted', 'rang'] }), C);
    expect(v.fixes).toHaveLength(2);
    expect(v.sub).toBe('다만 G줄(4번)·C줄(3번)·E줄(2번)이 안 울렸습니다.');
  });

  it('신뢰도 low인 muted 줄은 줄 번호로 안내하지 않고 구분 불가로 표시', () => {
    const v = checkView(r({ chord: 'F', strings: ['muted', 'rang', 'rang', 'rang'], stringConfidence: ['low', 'high', 'high', 'medium'] }), F);
    expect(v.fixes).toEqual([]);
    expect(v.cells[0]!.text).toBe('구분 불가');
    expect(v.sub).not.toContain('G줄(4번)이 안');
  });
});

describe('checkView: 다른 코드 같음', () => {
  it('뮤트 줄 없음 + 비슷한 코드(C6, 다른 줄 1개): 비교 그림·짐작 안내', () => {
    const v = checkView(r({ chord: 'C', verdict: 'mismatch', likely: 'C6' }), C);
    expect(v.kind).toBe('mismatch');
    expect(v.head).toEqual({ cls: 'bad', icon: 'i-bad', text: '다른 코드 같음' });
    expect(v.say).toBe('C보다 C6에 가깝게 들립니다.');
    expect(v.similar).toBe('C6');
    expect(v.guess).not.toBeNull();
    expect(v.guess!.title).toBe('그림과 다른 곳(짐작): A줄(1번)');
    expect(v.guess!.lines).toEqual(['약지(3)로 A줄(1번) 3프렛을 눌렀는지 확인하세요.']);
    expect(v.guess!.detail).toBe('들린 소리로 짐작한 것입니다. 그림과 손 모양을 비교해 보세요.');
    expect(v.recent.text).toBe('다름');
  });

  it('개방이어야 할 줄이 다르면 "누르지 않아야" 안내(G7을 잡을 때 C로 들림 → 다른 줄 2개 이하만)', () => {
    const am = bestShape('Am')!; // 2,0,0,0
    const v = checkView(r({ chord: 'Am', verdict: 'mismatch', likely: 'Am7' }), am); // Am7 0,0,0,0 → 다른 줄 G줄 1개
    expect(v.guess!.lines).toEqual(['중지(2)로 G줄(4번) 2프렛을 눌렀는지 확인하세요.']);
    const c = checkView(r({ chord: 'C6', verdict: 'mismatch', likely: 'C' }), bestShape('C6')!); // C6 0000 vs C 0003
    expect(c.guess!.lines).toEqual(['A줄(1번)은 누르지 않아야 합니다.']);
  });

  it('다른 줄 3개 이상이면 짐작 안내 생략, 비교 문구만', () => {
    const v = checkView(r({ chord: 'C', verdict: 'mismatch', likely: 'Eb' }), C);
    expect(v.guess).toBeNull();
    expect(v.compareNote).toBe('그림과 손 모양을 비교해 보세요.');
    expect(v.similar).toBe('Eb');
    expect(v.say).toBe('C보다 E♭에 가깝게 들립니다.');
  });

  it('비슷한 코드 없음', () => {
    const v = checkView(r({ chord: 'G7', verdict: 'mismatch' }), bestShape('G7')!);
    expect(v.say).toBe('G7과 다르게 들립니다.');
    expect(v.similar).toBeNull();
    expect(v.guess).toBeNull();
  });

  it('mismatch여도 뮤트 줄이 있으면 줄 안내가 먼저("다른 코드 같음"을 앞세우지 않음)', () => {
    const v = checkView(r({ chord: 'C', verdict: 'mismatch', likely: 'Csus2', strings: ['rang', 'rang', 'muted', 'rang'] }), C);
    expect(v.kind).toBe('muted-first');
    expect(v.head.text).not.toBe('다른 코드 같음');
    expect(v.head.cls).toBe('bad');
    expect(v.say).toBe('E줄(2번)이 안 울렸습니다.');
    expect(v.fixes[0]!.title).toBe('E줄(2번)이 안 울렸습니다');
    expect(v.guess).toBeNull();
    expect(v.similar).toBeNull();
    expect(v.recent.text).toBe('안 울림');
  });
});

describe('checkView: 불확실', () => {
  it('다시 쳐 주세요 + 도움말', () => {
    const v = checkView(r({ chord: 'C', verdict: 'uncertain', strings: ['unknown', 'rang', 'rang', 'unknown'], stringConfidence: ['low', 'high', 'high', 'low'] }), C);
    expect(v.kind).toBe('uncertain');
    expect(v.head).toEqual({ cls: 'unsure', icon: 'i-unsure', text: '불확실' });
    expect(v.say).toBe('다시 쳐 주세요.');
    expect(v.sub).toBe('소리가 작거나 다른 소리와 섞여 판정하지 않았습니다.');
    expect(v.unsureTips).toBe(true);
    expect(v.recent.text).toBe('불확실');
  });

  it('불확실 + 뮤트 줄: 줄 안내를 먼저(문장·배너)', () => {
    const v = checkView(r({ chord: 'C', verdict: 'uncertain', likely: 'Csus4', strings: ['rang', 'rang', 'muted', 'rang'] }), C);
    expect(v.head.text).toBe('불확실');
    expect(v.say).toBe('E줄(2번)이 안 울린 것 같습니다.');
    expect(v.sub).toBe('그 줄을 울린 뒤 다시 쳐 주세요.');
    expect(v.fixes).toHaveLength(1);
    expect(v.unsureTips).toBe(true);
  });
});
