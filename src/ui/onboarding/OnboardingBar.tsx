/**
 * 6차 U1 첫 실행 안내 막대(개발팀 L). 화면 본문 바로 앞의 일반 흐름 블록(고정·겹침 없음) → 기존 화면을 덮지 않고 아래로 민다.
 * 모드: 단계(1~4) / 접힘(그 단계 화면이 아님) / 끝냄 한 줄 안내. 설계 30_design_v6.md 1.1~1.3.
 */
import type { Tuning } from '../../store/types.ts';
import { Icon } from '../Icons.tsx';
import { STEP_NAMES, radioKeyTarget, type Guide } from './onboarding-state.ts';
import './onboarding.css';

export type BarMode =
  | { kind: 'step'; guide: Guide }
  | { kind: 'paused'; guide: Guide }
  | { kind: 'off' };

export function OnboardingBar({ mode, tuning, strings, inTune, played = false, onTuning, onNext, onFinish, onSkip, onResume, onCloseOff }: {
  mode: BarMode;
  /** 4단계에서 반주가 한 번 재생됨(done 저장됨) → 한 줄 완료 안내로 줄이고 화면 위에 붙여 자동 스크롤에도 보이게 함(검토 중1) */
  played?: boolean;
  tuning: Tuning;
  /** 지금 튜닝의 줄(튜너와 같은 순서, number = 줄 번호) */
  strings: { number: number; name: string }[];
  /** 2단계 맞은 줄 번호(1~4) */
  inTune: ReadonlySet<number>;
  onTuning(t: Tuning): void;
  onNext(): void;
  onFinish(): void;
  onSkip(): void;
  onResume(): void;
  onCloseOff(): void;
}) {
  if (mode.kind === 'off') {
    return (
      <section class="ob-bar" role="region" aria-label="처음 안내" data-testid="ob-bar" data-step="off">
        <div class="ob-off">
          <p class="ob-say" role="status">안내를 닫았습니다. 설정 &gt; 처음 안내 다시 보기에서 다시 볼 수 있습니다.</p>
          <button type="button" class="ob-skip" data-testid="ob-off-close" onClick={onCloseOff}>닫기</button>
        </div>
      </section>
    );
  }
  const g = mode.guide;
  const name = STEP_NAMES[g.step - 1];
  if (mode.kind === 'paused') {
    return (
      <section class="ob-bar" role="region" aria-label="처음 안내" data-testid="ob-bar" data-step="paused">
        <div class="ob-off">
          <p class="ob-say">처음 안내 {g.step}/4 {name}에서 멈췄습니다.</p>
          <button type="button" class="ob-skip" data-testid="ob-resume" onClick={onResume}>이어 하기</button>
          <button type="button" class="ob-skip" data-testid="ob-skip" onClick={onSkip}>끝내기</button>
        </div>
      </section>
    );
  }
  if (g.step === 4 && played) {
    return (
      <section class="ob-bar ob-stick" role="region" aria-label="처음 안내" data-testid="ob-bar" data-step="4" data-played="1">
        <div class="ob-off">
          <p class="ob-say" role="status">첫 곡까지 마쳤습니다. 다 듣고 안내를 마치세요.</p>
          <button type="button" class="btn primary ob-done" data-testid="ob-finish" onClick={onFinish}>안내 마치기</button>
        </div>
      </section>
    );
  }
  const okCount = strings.filter((x) => inTune.has(x.number)).length;
  // 줄 선택 라디오(검토 하7): 선택된 항목만 Tab 대상, 화살표로 선택 이동
  const radioKey = (e: KeyboardEvent) => {
    const t = radioKeyTarget(tuning, e.key);
    if (!t) return;
    e.preventDefault();
    onTuning(t);
    const group = (e.currentTarget as HTMLElement).closest('[role=radiogroup]');
    group?.querySelector<HTMLElement>(`[data-testid="ob-tuning-${t}"]`)?.focus();
  };
  return (
    <section class="ob-bar" role="region" aria-label="처음 안내" data-testid="ob-bar" data-step={g.step}>
      <div class="ob-top">
        <span class="ob-step">{g.step}/4 {name}</span>
        <ol class="ob-prog" aria-hidden="true">
          {[1, 2, 3, 4].map((n) => <li key={n} class={n < g.step ? 'done' : n === g.step ? 'now' : ''} />)}
        </ol>
        <button type="button" class="ob-skip" data-testid="ob-skip" onClick={onSkip}>안내 끝내기</button>
      </div>
      {g.step === 1 ? (
        <>
          <p class="ob-say">내 우쿨렐레의 <span class="nowrap">4번 줄(맨 위 줄)은</span> 어느 쪽입니까?</p>
          <div class="ob-choice" role="radiogroup" aria-label="악기 줄">
            <button type="button" class="ob-opt" role="radio" aria-checked={tuning === 'standard'} tabIndex={tuning === 'standard' ? 0 : -1} onKeyDown={radioKey} data-testid="ob-tuning-standard" onClick={() => onTuning('standard')}>
              <span class="dot" aria-hidden="true" /><span><b>표준 (높은 G)</b><small class="ob-long">4번 줄이 가늘고 3번 줄보다 높은 소리입니다. 대부분의 악기입니다.</small><small class="ob-short">가늘고 높은 4번 줄</small></span>
            </button>
            <button type="button" class="ob-opt" role="radio" aria-checked={tuning === 'lowG'} tabIndex={tuning === 'lowG' ? 0 : -1} onKeyDown={radioKey} data-testid="ob-tuning-lowG" onClick={() => onTuning('lowG')}>
              <span class="dot" aria-hidden="true" /><span><b>로우 G</b><small class="ob-long">4번 줄이 가장 굵고(감은 줄) 가장 낮은 소리입니다.</small><small class="ob-short">굵고 낮은 4번 줄</small></span>
            </button>
          </div>
          <p class="ob-sub">모르면 표준을 고르세요. 설정에서 언제든 바꿀 수 있습니다.</p>
          <div class="ob-acts"><button type="button" class="btn primary" data-testid="ob-next" onClick={onNext}>다음: 줄 맞추기</button></div>
        </>
      ) : g.step === 2 ? (
        <>
          <p class="ob-say">아래 ‘튜너 시작’을 누른 뒤, 줄을 하나씩 튕겨 ‘맞음’이 나오게 줄감개를 돌리세요.</p>
          <p class="ob-sub">{okCount === 4 ? '네 줄이 모두 맞았습니다.' : '네 줄이 다 맞지 않아도 넘어갈 수 있습니다.'}</p>
          <div class="ob-strs" data-testid="ob-strings" data-count={okCount}>
            <span>맞은 줄 {okCount}/4</span>
            {strings.map((x) => {
              const ok = inTune.has(x.number);
              return <span key={x.number} class={`ob-str${ok ? ' ok' : ''}`} data-ok={ok ? '1' : '0'}>{ok ? <Icon id="i-ok" /> : <span class="ob-wait" aria-hidden="true" />}{x.name}<span class="sr">{` ${x.number}번 줄 ${ok ? '맞음' : '아직'}`}</span></span>;
            })}
          </div>
          <div class="ob-acts"><button type="button" class="btn primary" data-testid="ob-next" onClick={onNext}>다음: 첫 코드</button></div>
        </>
      ) : g.step === 3 ? (
        <>
          <p class="ob-say">{g.chord === 'G7' ? 'G7을 그림대로 잡고 네 줄을 한 번에 치세요. (코드 2/2)' : 'C를 그림대로 잡고 네 줄을 한 번에 치세요. (코드 1/2)'}</p>
          <p class="ob-sub">{g.chord === 'G7' ? '결과와 관계없이 넘어갈 수 있습니다.' : '마이크로 코드 소리를 듣습니다. 소리는 휴대폰 안에서만 듣고 밖으로 보내지 않습니다.'}</p>
          <div class="ob-acts"><button type="button" class="btn primary" data-testid="ob-next" onClick={onNext}>{g.chord === 'G7' ? '다음: 첫 곡' : '다음: G7 치기'}</button></div>
        </>
      ) : (
        <>
          <p class="ob-say">아래 재생 단추를 누르고 반주에 맞춰 C와 G7을 쳐 보세요.</p>
          <p class="ob-sub">빠르면 반주 막대를 눌러 속도를 낮추세요.</p>
          <div class="ob-acts"><button type="button" class="btn" data-testid="ob-finish" onClick={onFinish}>안내 마치기</button></div>
        </>
      )}
    </section>
  );
}

/** 기존 사용자 제안 배너(라이브러리 맨 위, 기존 Banner 모양) */
export function OnboardingOffer({ onStart, onClose }: { onStart(): void; onClose(): void }) {
  return (
    <div class="banner info ob-offer" role="status" data-testid="ob-offer">
      <Icon id="i-help" />
      <div>
        <b>처음 안내를 볼 수 있습니다</b>
        <p class="ob-offer-body">줄 맞추기부터 첫 곡까지 4단계, 약 5분입니다.</p>
        <div class="ob-acts">
          <button type="button" class="btn primary" data-testid="ob-offer-start" onClick={onStart}>안내 보기</button>
          <button type="button" class="btn" data-testid="ob-offer-close" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
