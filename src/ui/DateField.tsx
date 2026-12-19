/**
 * 12. 19. 전 화면 점검: 날짜 칸. 브라우저 기본 날짜 칸은 휴대폰 언어 설정에 따라 'mm/dd/yyyy' 같은 영문 틀이 보이므로,
 * 겉에는 한글('날짜를 고르세요' / '2026. 12. 31.(목)')을 보이고 실제 고르기는 기기 기본 달력(투명하게 덮은 날짜 칸)으로 한다.
 */
import { dateLabel, isDate } from '../stage/stage.ts';
import { Icon } from './Icons.tsx';

export function DateField({ value, onChange, min, testid }: { value: string; onChange: (v: string) => void; min?: string; testid: string }) {
  const y = isDate(value) ? value.slice(0, 4) : '';
  return (
    <span class={`date-field${isDate(value) ? ' has' : ''}`}>
      <span class="date-face" aria-hidden="true">{isDate(value) ? `${y}. ${dateLabel(value)}` : '날짜를 고르세요'}<Icon id="i-chev" class="chev" /></span>
      <input type="date" value={value} min={min} data-testid={testid} aria-label="날짜"
        onClick={(e) => { try { (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); } catch { /* 기기 기본 동작 */ } }}
        onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
    </span>
  );
}
