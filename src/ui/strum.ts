/** 스트로크 패턴 표시(악보 보기). 반주 재생 패턴은 개발팀 E 담당 — 같은 id를 쓰면 표시가 맞음 */
export interface StrumCell { dir: 'D' | 'U' | null; label: string }

// 반주 패턴(src/accomp/patterns.ts PATTERNS)과 같은 id·같은 모양. ts = 그 패턴의 박자표(다른 박자표 곡에는 쓰지 않음)
const P: Record<string, { name: string; cells: string; ts: string }> = {
  basic44: { name: '기본 4/4', cells: 'D-DU-UDU', ts: '4/4' },
  down44: { name: '다운 4박', cells: 'D-D-D-D-', ts: '4/4' },
  du44: { name: '8비트 다운업', cells: 'DUDUDUDU', ts: '4/4' },
  waltz34: { name: '왈츠 3/4', cells: 'D-DUDU', ts: '3/4' },
  'waltz34-down': { name: '왈츠 다운', cells: 'D-D-D-', ts: '3/4' },
  six8: { name: '6/8', cells: 'D-UD-U', ts: '6/8' },
};

export function strumPattern(id: string, timeSig: string): { name: string; cells: StrumCell[] } {
  const hit = P[id];
  const p = (hit && hit.ts === timeSig ? hit : undefined) ?? (timeSig === '3/4' ? P.waltz34! : timeSig === '6/8' ? P.six8! : P.basic44!);
  const beats = p.cells.length / 2;
  const cells = [...p.cells].map((c, i) => ({
    dir: c === 'D' ? ('D' as const) : c === 'U' ? ('U' as const) : null,
    label: i % 2 === 0 ? String(i / 2 + 1) : '&',
  }));
  return { name: `${p.name} (${beats}박)`, cells };
}
