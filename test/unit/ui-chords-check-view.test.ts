// 코드 확인 결과 → 화면 문구 변환 규칙(개발팀 F, U5 + 품질검수 재작업 중2·중3·중4).
//  - 줄 표기 'G줄(4번)'. 안 울린 줄 안내가 먼저(mismatch여도). uncertain → '다시 쳐 주세요'. unknown → '구분 불가'.
//  - 중2: 신뢰도 high가 아닌 muted는 약한 표시('안 울림?', 주의 톤) + '한 번 더 쳐서 확인' 안내. 빨간 고칠 점 배너는
//         high 신뢰도이거나 같은 줄이 연속 2번 안 울림일 때만.
//  - 중3: 큰 문장·작은 문장·배너 제목/본문에 같은 문장이 두 번 나오지 않음. 배너 제목은 행동 문구. 불확실이면 배너 제목도
//         '안 울렸을 수 있습니다'. aria에 같은 문장 중복 없음.
//  - 중4: tuningSuspect가 있으면 G줄 고칠 점 대신 튜닝 설정 확인 안내.
import { describe, it, expect } from 'vitest';
import { checkView, type CheckInput, type CheckView } from '../../src/ui/chord-check-view.ts';
import { bestShape } from '../../src/music/index.ts';
import { BASIC_CHORDS } from '../../src/music/howto.ts';

const C = bestShape('C')!; // 0,0,0,3 / 0,0,0,3
const F = bestShape('F')!; // 2,0,1,0 / 2,0,1,0
const BB = bestShape('Bb')!; // 3,2,1,1 바레 1프렛 2~3

function r(p: Partial<CheckInput> & { chord: string }): CheckInput {
  const shape = bestShape(p.chord)!;
  return {
    verdict: 'match', strings: ['rang', 'rang', 'rang', 'rang'], stringConfidence: ['high', 'high', 'high', 'high'], frets: [...shape.frets], ...p,
  };
}

/** 한 화면에 보이는 문장(줄 칸 글자 제외) */
function sentences(v: CheckView): string[] {
  const blocks = [v.head.text, v.say, v.sub, ...v.banners.flatMap((b) => [b.title, b.body]), v.guess?.title, ...(v.guess?.lines ?? []), v.guess?.detail, v.compareNote];
  return blocks.filter((x): x is string => !!x).flatMap((t) => t.split(/(?<=[.다])\s+/)).map((s) => s.trim().replace(/[.]$/, '')).filter(Boolean);
}
function expectNoDup(v: CheckView) {
  const s = sentences(v);
  const dup = s.filter((x, i) => s.indexOf(x) !== i);
  expect(dup, `중복 문장: ${dup.join(' / ')}`).toEqual([]);
  const a = v.aria.split(/(?<=\.)\s+/).map((x) => x.replace(/[.]$/, ''));
  expect(a.filter((x, i) => a.indexOf(x) !== i), 'aria 중복').toEqual([]);
}

describe('checkView: 맞음', () => {
  it('네 줄 모두 울림', () => {
    const v = checkView(r({ chord: 'C' }), C);
    expect(v.kind).toBe('match');
    expect(v.head).toEqual({ cls: 'ok', icon: 'i-ok', text: '맞음' });
    expect(v.say).toBe('C 소리가 납니다.');
    expect(v.sub).toBe('네 줄이 모두 울렸습니다.');
    expect(v.banners).toEqual([]);
    expect(v.cells.map((c) => c.text)).toEqual(['울림', '울림', '울림', '울림']);
    expect(v.recent).toEqual({ cls: 'ok', icon: 'i-ok', text: '맞음' });
    expect(v.aria).toBe('맞음. C 소리가 납니다. 네 줄이 모두 울렸습니다.');
  });

  it('구분 불가 줄이 있으면 "모두 울렸다"고 하지 않는다', () => {
    const v = checkView(r({ chord: 'F', strings: ['unknown', 'rang', 'rang', 'unknown'], stringConfidence: ['low', 'high', 'high', 'low'] }), F);
    expect(v.sub).not.toContain('모두');
    expect(v.sub).toContain('G줄(4번)·A줄(1번)');
    expect(v.cells[0]).toEqual({ state: 'unknown', cls: 'na', icon: 'i-na', text: '구분 불가' });
  });

  it('high 신뢰도 안 울림(F, C줄 개방현): 빨간 고칠 점 배너, 제목은 행동 문구', () => {
    const v = checkView(r({ chord: 'F', strings: ['rang', 'muted', 'rang', 'rang'], stringConfidence: ['medium', 'high', 'high', 'medium'] }), F);
    expect(v.kind).toBe('match');
    expect(v.sub).toBe('다만 C줄(3번)이 안 울렸습니다.');
    expect(v.cells[1]).toEqual({ state: 'muted', cls: 'bad', icon: 'i-bad', text: '안 울림' });
    expect(v.banners).toHaveLength(1);
    expect(v.banners[0]).toMatchObject({ kind: 'bad', string: 1, title: 'C줄(3번) 이렇게 고쳐 보세요' });
    expect(v.banners[0]!.body).toBe('C줄(3번)은 누르지 않는 줄입니다. 옆 G줄(4번)을 누르는 중지(2)가 닿았을 수 있습니다. 중지를 세워 손끝으로 누르세요.');
    expectNoDup(v);
  });

  it('medium 신뢰도 안 울림(처음): 약한 표시 + 한 번 더 확인 안내, 빨간 배너 없음', () => {
    const v = checkView(r({ chord: 'C', strings: ['rang', 'muted', 'rang', 'rang'], stringConfidence: ['high', 'medium', 'high', 'medium'] }), C);
    expect(v.cells[1]).toEqual({ state: 'maybe', cls: 'unsure', icon: 'i-unsure', text: '안 울림?' });
    expect(v.sub).toBe('다만 C줄(3번)이 안 울렸을 수 있습니다.');
    expect(v.banners.filter((b) => b.kind === 'bad')).toEqual([]);
    expect(v.banners).toHaveLength(1);
    expect(v.banners[0]).toMatchObject({ kind: 'unsure', title: '한 번 더 쳐서 확인해 보세요' });
    expect(v.muted).toEqual([1]);
    expectNoDup(v);
  });

  it('medium이라도 같은 줄이 연속 2번 안 울리면 고칠 점 배너', () => {
    const v = checkView(r({ chord: 'C', strings: ['rang', 'muted', 'rang', 'rang'], stringConfidence: ['high', 'medium', 'high', 'medium'] }), C, { prevMuted: [1] });
    expect(v.cells[1]!.state).toBe('muted');
    expect(v.banners[0]).toMatchObject({ kind: 'bad', title: 'C줄(3번) 이렇게 고쳐 보세요' });
    expect(v.sub).toBe('다만 C줄(3번)이 안 울렸습니다.');
    // 다른 줄이 앞에서 안 울렸던 것은 연속으로 치지 않음
    const w = checkView(r({ chord: 'C', strings: ['rang', 'muted', 'rang', 'rang'], stringConfidence: ['high', 'medium', 'high', 'medium'] }), C, { prevMuted: [2] });
    expect(w.banners.some((b) => b.kind === 'bad')).toBe(false);
  });

  it('누르는 줄이 안 울림(C, A줄 약지 3프렛) / 바레 줄(Bb, A줄)', () => {
    expect(checkView(r({ chord: 'C', strings: ['rang', 'rang', 'rang', 'muted'] }), C).banners[0]!.body).toBe('약지(3)로 누른 3프렛을 프렛 쇠 바로 뒤에서 더 꾹 누르세요.');
    expect(checkView(r({ chord: 'Bb', strings: ['rang', 'rang', 'rang', 'muted'] }), BB).banners[0]!.body).toBe('검지 바레가 A줄(1번)을 덜 누르고 있습니다. 검지를 살짝 바깥으로 굴려 눌러 보세요.');
  });

  it('고칠 점 배너는 최대 2개, 같은 문장 반복 없음(이웃이 같은 두 개방현)', () => {
    const v = checkView(r({ chord: 'C', strings: ['muted', 'muted', 'muted', 'rang'] }), C);
    expect(v.banners.filter((b) => b.kind === 'bad')).toHaveLength(2);
    expect(v.sub).toBe('다만 G줄(4번)·C줄(3번)·E줄(2번)이 안 울렸습니다.');
    const g = checkView(r({ chord: 'G', strings: ['rang', 'muted', 'rang', 'muted'] }), bestShape('G')!); // 0232: C·A 둘 다 E줄 옆
    expectNoDup(g);
  });

  it('신뢰도 low인 muted 줄(엔진 ⑩ 약한 안 울림): 약한 표시만, 연속이어도 빨간 배너 없음', () => {
    const inp = r({ chord: 'F', strings: ['muted', 'rang', 'rang', 'rang'], stringConfidence: ['low', 'high', 'high', 'medium'] });
    const v = checkView(inp, F);
    expect(v.cells[0]!.state).toBe('maybe');
    expect(v.banners.map((b) => b.kind)).toEqual(['unsure']);
    expect(checkView(inp, F, { prevMuted: [0] }).banners.some((b) => b.kind === 'bad')).toBe(false);
    expect(v.muted).toEqual([]); // 다음 '연속' 판단에는 넣지 않음
  });
  it('구분 불가(unknown) 줄은 안내 없음', () => {
    const v = checkView(r({ chord: 'F', strings: ['unknown', 'rang', 'rang', 'rang'], stringConfidence: ['low', 'high', 'high', 'medium'] }), F);
    expect(v.banners).toEqual([]);
    expect(v.cells[0]!.text).toBe('구분 불가');
  });
});

describe('checkView: 다른 코드 같음', () => {
  it('뮤트 줄 없음 + 비슷한 코드(C6, 다른 줄 1개): 비교 그림·짐작 안내', () => {
    const v = checkView(r({ chord: 'C', verdict: 'mismatch', likely: 'C6' }), C);
    expect(v.kind).toBe('mismatch');
    expect(v.head).toEqual({ cls: 'bad', icon: 'i-bad', text: '다른 코드 같음' });
    expect(v.say).toBe('C보다 C6에 가깝게 들립니다.');
    expect(v.similar).toBe('C6');
    expect(v.guess!.title).toBe('그림과 다른 곳(짐작): A줄(1번)');
    expect(v.guess!.lines).toEqual(['약지(3)로 A줄(1번) 3프렛을 눌렀는지 확인하세요.']);
    expect(v.guess!.detail).toBe('들린 소리로 짐작한 것입니다. 그림과 손 모양을 비교해 보세요.');
    expect(v.recent.text).toBe('다름');
    expectNoDup(v);
  });

  it('개방이어야 할 줄·누를 줄 안내', () => {
    const v = checkView(r({ chord: 'Am', verdict: 'mismatch', likely: 'Am7' }), bestShape('Am')!);
    expect(v.guess!.lines).toEqual(['중지(2)로 G줄(4번) 2프렛을 눌렀는지 확인하세요.']);
    const c = checkView(r({ chord: 'C6', verdict: 'mismatch', likely: 'C' }), bestShape('C6')!);
    expect(c.guess!.lines).toEqual(['A줄(1번)은 누르지 않아야 합니다.']);
  });

  it('다른 줄 3개 이상이면 짐작 안내 생략', () => {
    const v = checkView(r({ chord: 'C', verdict: 'mismatch', likely: 'Eb' }), C);
    expect(v.guess).toBeNull();
    expect(v.compareNote).toBe('그림과 손 모양을 비교해 보세요.');
    expect(v.say).toBe('C보다 E♭에 가깝게 들립니다.');
  });

  it('비슷한 코드 없음', () => {
    const v = checkView(r({ chord: 'G7', verdict: 'mismatch' }), bestShape('G7')!);
    expect(v.say).toBe('G7과 다르게 들립니다.');
    expect(v.similar).toBeNull();
  });

  it('mismatch + high 뮤트: 줄 안내가 먼저, 큰 문장과 배너 제목이 다름', () => {
    const v = checkView(r({ chord: 'C', verdict: 'mismatch', likely: 'Csus2', strings: ['rang', 'rang', 'muted', 'rang'] }), C);
    expect(v.kind).toBe('muted-first');
    expect(v.head.text).toBe('안 울린 줄');
    expect(v.say).toBe('E줄(2번)이 안 울렸습니다.');
    expect(v.banners[0]!.title).toBe('E줄(2번) 이렇게 고쳐 보세요');
    expect(v.guess).toBeNull();
    expect(v.similar).toBeNull();
    expectNoDup(v);
  });

  it('mismatch + medium 뮤트: "안 울렸을 수 있습니다"(확신 낮춤)', () => {
    const v = checkView(r({ chord: 'C', verdict: 'mismatch', likely: 'Csus2', strings: ['rang', 'rang', 'muted', 'rang'], stringConfidence: ['high', 'medium', 'medium', 'medium'] }), C);
    expect(v.kind).toBe('muted-first');
    expect(v.say).toBe('E줄(2번)이 안 울렸을 수 있습니다.');
    expect(v.head).toEqual({ cls: 'unsure', icon: 'i-unsure', text: '안 울렸을 수 있음' });
    expect(v.banners.some((b) => b.kind === 'bad')).toBe(false);
    expectNoDup(v);
  });
});

describe('checkView: 불확실', () => {
  it('다시 쳐 주세요 + 도움말', () => {
    const v = checkView(r({ chord: 'C', verdict: 'uncertain', strings: ['unknown', 'rang', 'rang', 'unknown'], stringConfidence: ['low', 'high', 'high', 'low'] }), C);
    expect(v.head).toEqual({ cls: 'unsure', icon: 'i-unsure', text: '불확실' });
    expect(v.say).toBe('다시 쳐 주세요.');
    expect(v.sub).toBe('소리가 작거나 다른 소리와 섞여 판정하지 않았습니다.');
    expect(v.unsureTips).toBe(true);
  });

  it('불확실 + 뮤트(high여도): 배너 제목도 "안 울렸을 수 있습니다", 빨간 배너 없음', () => {
    const v = checkView(r({ chord: 'C', verdict: 'uncertain', likely: 'Csus4', strings: ['rang', 'rang', 'muted', 'rang'] }), C);
    expect(v.say).toBe('다시 쳐 주세요.');
    expect(v.banners).toHaveLength(1);
    expect(v.banners[0]).toMatchObject({ kind: 'unsure', title: 'E줄(2번)이 안 울렸을 수 있습니다' });
    expect(v.banners[0]!.body).toContain('약지(3)');
    expectNoDup(v);
  });
});

describe('checkView: 튜닝 설정 의심(중4)', () => {
  it('tuningSuspect = standard: G줄 고칠 점 대신 튜닝 안내, G줄 칸은 튜닝 확인', () => {
    const v = checkView(r({ chord: 'C', strings: ['unknown', 'rang', 'rang', 'rang'], tuningSuspect: 'standard' }), C); // 엔진은 G줄을 unknown으로 둠
    expect(v.tuning).toEqual({ suspect: 'standard', title: '악기가 표준 G로 들립니다', body: '튜닝 설정을 확인하세요.' });
    expect(v.banners.some((b) => b.string === 0)).toBe(false);
    expect(v.cells[0]).toEqual({ state: 'tuning', cls: 'unsure', icon: 'i-unsure', text: '튜닝 확인' });
    expect(v.sub).toBe('네 줄 중 G줄(4번)은 튜닝 설정을 확인해야 판정할 수 있습니다.');
    expectNoDup(v);
  });
  it('tuningSuspect = lowG: 로우 G로 들림, 다른 줄 안내는 그대로', () => {
    const v = checkView(r({ chord: 'C', strings: ['unknown', 'rang', 'rang', 'muted'], tuningSuspect: 'lowG' }), C);
    expect(v.tuning!.title).toBe('악기가 로우 G로 들립니다');
    expect(v.banners.map((b) => b.string)).toEqual([3]);
    expect(v.sub).toBe('다만 A줄(1번)이 안 울렸습니다.');
  });
});

describe('한 화면 같은 문장 2번 금지(기초 20코드 × 판정 × 줄 상태 조합)', () => {
  it('모든 조합에서 중복 문장·aria 중복 없음', () => {
    const states: CheckInput['strings'][] = [
      ['rang', 'rang', 'rang', 'rang'], ['muted', 'rang', 'rang', 'rang'], ['unknown', 'muted', 'rang', 'rang'], ['rang', 'muted', 'rang', 'muted'], ['muted', 'muted', 'muted', 'rang'], ['unknown', 'muted', 'rang', 'unknown'],
    ];
    const confs: CheckInput['stringConfidence'][] = [['high', 'high', 'high', 'high'], ['medium', 'medium', 'high', 'medium'], ['low', 'low', 'medium', 'high']];
    let n = 0;
    for (const chord of BASIC_CHORDS) for (const verdict of ['match', 'mismatch', 'uncertain'] as const) for (const strings of states) for (const sc of confs)
      for (const prev of [[], [0, 1, 2, 3]]) for (const ts of [undefined, 'standard'] as const) {
        const v = checkView(r({ chord, verdict, strings, stringConfidence: sc, likely: verdict === 'match' ? undefined : 'C6', tuningSuspect: ts }), bestShape(chord)!, { prevMuted: prev });
        expectNoDup(v);
        n++;
      }
    expect(n).toBe(20 * 3 * 6 * 3 * 2 * 2);
  });
});
