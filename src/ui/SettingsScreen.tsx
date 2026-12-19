/** 설정(시안 11): 튜닝, 기준 A4, 손잡이, 화면 스타일·밝기(7차), 기기 보정(자리만), 개인 가져오기(5차), 저장 위치, 저장 데이터 삭제 */
import { currentPlatform } from './device.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppSettings, Calibration, ThemeScheme, ThemeStyle } from '../store/types.ts';
import { calibState, fmtDateTime } from '../practice/calibration-pick.ts';
import { APP_VERSION } from './RecordScreen.tsx';
import { A4_MAX, A4_MIN } from '../store/settings.ts';
import type { PersistState } from '../store/index.ts';
import { Banner, Dialog, Seg, Stepper } from './Common.tsx';
import { Icon } from './Icons.tsx';
import { personalImportOn, schemeOf, sheetSizeOf, SHEET_SIZES, styleOf } from '../store/settings.ts';
import { StylePreview } from './StylePreview.tsx';
import './songbook.css';
import './onboarding/onboarding.css';
import { FEEDBACK_URL } from './onboarding/onboarding-state.ts';
import { CONTACT_EMAIL } from '../config/operator.ts';
import type { AnalyticsChoice } from '../analytics/track.ts';
import type { ComponentChildren } from 'preact';
import { AnalyticsRow } from './AnalyticsConsent.tsx';

/** 7차: 화면 스타일 선택지(순서 = 화살표 키 순서) */
export const STYLE_OPTIONS: { id: ThemeStyle; name: string; desc: string }[] = [
  { id: 'A', name: '모노 계측', desc: '흰 여백과 가는 선, 정밀한 눈금' },
  { id: 'B', name: '공방 노래책', desc: '종이와 나무 질감, 반원 바늘' },
  { id: 'C', name: '무대 조명', desc: '어두운 무대 판과 LED 칸(기본)' },
];
const SCHEME_OPTIONS: { value: ThemeScheme; label: string }[] = [
  { value: 'system', label: '시스템 따름' }, { value: 'light', label: '라이트' }, { value: 'dark', label: '다크' },
];

/** 스타일 카드 화살표 키: 오른쪽·아래 = 다음, 왼쪽·위 = 이전(끝에서 돌아감). 화살표가 아니면 null */
export function styleKeyTarget(cur: ThemeStyle, key: string): ThemeStyle | null {
  const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
  if (!step) return null;
  const i = STYLE_OPTIONS.findIndex((o) => o.id === cur);
  return STYLE_OPTIONS[(i + step + STYLE_OPTIONS.length) % STYLE_OPTIONS.length]!.id;
}

function StyleGroup({ settings, onSettings }: { settings: AppSettings; onSettings: (s: AppSettings) => void }) {
  const style = styleOf(settings);
  const cards = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: KeyboardEvent) => {
    const t = styleKeyTarget(style, e.key);
    if (!t) return;
    e.preventDefault();
    onSettings({ ...settings, style: t });
    cards.current[t]?.focus();
  };
  return (
    <section class="set-group" data-testid="style-group">
      <div class="set-row"><span class="lbl" id="style-label">화면 스타일<small>앱 전체의 색·글꼴·모양이 바뀝니다</small></span></div>
      <div class="set-pad">
        <div class="style-cards" role="radiogroup" aria-labelledby="style-label" data-testid="set-style">
          {STYLE_OPTIONS.map((o) => (
            <button type="button" key={o.id} class="style-card" role="radio" aria-checked={style === o.id} tabIndex={style === o.id ? 0 : -1}
              data-testid={`set-style-${o.id}`} ref={(el) => { cards.current[o.id] = el; }} onKeyDown={onKey}
              onClick={() => { if (style !== o.id) onSettings({ ...settings, style: o.id }); }}>
              <StylePreview id={o.id} />
              <span class="sc-text"><span class="sc-radio" aria-hidden="true" /><b>{o.name}</b></span>
              <small>{o.desc}</small>
            </button>
          ))}
        </div>
      </div>
      <div class="set-row"><span class="lbl">밝기</span></div>
      <div class="set-pad">
        <Seg label="밝기" value={schemeOf(settings)} testid="set-scheme" onChange={(v) => onSettings({ ...settings, scheme: v })} options={SCHEME_OPTIONS} />
      </div>
    </section>
  );
}

export function SettingsScreen({ settings, onSettings, storeKind, persist, calibration, calibrationCount, onClearAll, onCalibrate, onClearCalibrations, onRecordMode, onLicenses, focusPersonal, onRetryImport, onReplayGuide, onPrivacy, onAbout, analytics, onAnalytics, extra }: {
  settings: AppSettings; onSettings: (s: AppSettings) => void;
  storeKind: 'indexeddb' | 'memory'; persist: PersistState | null;
  /** 지금 튜닝의 최근 보정 */
  calibration: Calibration | undefined; calibrationCount: number;
  onClearAll: () => Promise<void>; onCalibrate: () => void; onClearCalibrations: () => Promise<void>; onRecordMode: () => void; onLicenses: () => void;
  /** 5차: 가져오기 안내의 [설정 열기]로 왔으면 개인 가져오기 토글로 스크롤·포커스 */
  focusPersonal?: boolean;
  /** 5차: 개인 가져오기가 꺼져 막혔던 내용이 있으면(켠 뒤) [다시 가져오기] */
  onRetryImport?: () => void;
  /** 6차: 도움말 > 처음 안내 다시 보기 */
  onReplayGuide?: () => void;
  /** D11: 개인정보·이용 안내 */
  onPrivacy?: () => void;
  onAbout?: () => void;
  /** D9: 이용 통계 지금 상태와 바꾸기 */
  analytics?: AnalyticsChoice; onAnalytics?: (c: 'on' | 'off') => void;
  /** 추천안 1차: 연습 기록 옮기기 묶음 */
  extra?: ComponentChildren;
}) {
  const personalRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focusPersonal) return;
    const el = personalRef.current;
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [focusPersonal]);
  const personal = personalImportOn(settings);
  const [confirm, setConfirm] = useState(false);
  const [confirmCal, setConfirmCal] = useState(false);
  const taps = useRef<number[]>([]);
  const cs = calibState(calibration);
  const [cleared, setCleared] = useState(false);
  return (
    <div class="screen" data-testid="settings-screen">
      <header class="appbar"><h1>설정</h1></header>
      <div class="body">
        <section class="set-group">
          <div class="set-row"><span class="lbl">튜닝</span></div>
          <div class="set-pad">
            <Seg label="튜닝" value={settings.tuning} testid="set-tuning" onChange={(v) => onSettings({ ...settings, tuning: v })}
              options={[{ value: 'standard', label: '표준 (높은 G)' }, { value: 'lowG', label: '로우 G' }]} />
          </div>
          <div class="set-row"><span class="lbl">기준음 A4</span>
            <Stepper testid="set-a4" value={settings.a4} unit="Hz" min={A4_MIN} max={A4_MAX} downLabel="기준음 내리기" upLabel="기준음 올리기"
              onChange={(a4) => onSettings({ ...settings, a4 })} />
          </div>
          <div class="set-row"><span class="lbl">손잡이<small>왼손이면 운지 그림을 좌우로 뒤집습니다</small></span></div>
          <div class="set-pad">
            <Seg label="손잡이" value={settings.hand} testid="set-hand" onChange={(v) => onSettings({ ...settings, hand: v })}
              options={[{ value: 'right', label: '오른손' }, { value: 'left', label: '왼손' }]} />
          </div>
        </section>

        <StyleGroup settings={settings} onSettings={onSettings} />

        {/* 무료판 D5: 악보 글자 크기(시니어용). 링크·공유로 받은 곡을 포함해 모든 곡 화면에 적용 */}
        <section class="set-group" data-testid="sheet-size-group">
          <div class="set-row"><span class="lbl">악보 글자 크기<small>곡 화면의 가사와 코드 글자를 키웁니다</small></span></div>
          <div class="set-pad">
            <Seg label="악보 글자 크기" value={sheetSizeOf(settings)} testid="set-sheet-size" onChange={(v) => onSettings({ ...settings, sheetSize: v })} options={SHEET_SIZES} />
          </div>
        </section>

        <section class="set-group" data-testid="calib-group" data-state={cs}>
          <div class="set-row"><span class="lbl">기기 보정<small class="num">{calibration ? `${fmtDateTime(calibration.createdAt)}, 소리 지연 ${Math.round(calibration.latencyMs)}ms` : calibrationCount ? '이 튜닝의 보정 기록이 없습니다' : '연습 평가 전에 한 번 해 주세요(약 30초)'}</small></span>
            {cs === 'ok' ? <span class="jd ok"><Icon id="i-ok" />보정됨</span> : cs === 'stale' ? <span class="jd unsure"><Icon id="i-unsure" />다시 보정 권장</span> : <span class="jd na"><Icon id="i-na" />보정 전</span>}</div>
          <div class="set-row"><button type="button" class="btn block" data-testid="calib-open" onClick={onCalibrate}>{calibration ? '보정 다시 하기' : '보정하기'}</button></div>
          <div class="set-row"><button type="button" class="btn danger block" data-testid="calib-clear" disabled={!calibrationCount} onClick={() => setConfirmCal(true)}>보정 기록 지우기</button></div>
        </section>

        <section class="set-group sb-personal" data-testid="personal-group">
          <div class="set-row">
            <button type="button" class="toggle-row" role="switch" aria-checked={personal} data-testid="set-personal-import" ref={personalRef}
              aria-describedby="personal-import-note"
              onClick={() => { const { personalImport: _p, ...rest } = settings; onSettings(personal ? rest : { ...rest, personalImport: true }); }}>
              <span>개인 가져오기(코드 사이트 악보 읽기)<small>{personal ? (currentPlatform().os === 'android' ? '켜짐 — 공유 메뉴로 보낸 코드 사이트 악보를 가져옵니다' : '켜짐 — 공유 버튼의 단축어로 코드 사이트 악보를 가져옵니다') : '꺼짐 — 직접 붙여 넣은 글·선택한 글만 가져옵니다'}</small></span>
              <span class={`switch${personal ? ' on' : ''}`} aria-hidden="true" />
            </button>
          </div>
          <div class="set-pad">
            <p class="sb-note" id="personal-import-note" data-testid="personal-import-note">개인 연습용입니다. 가져온 악보는 이 기기 안에만 저장되며, 다른 사람과 공유하지 마세요.</p>
            {personal && onRetryImport ? (
              <Banner kind="info" title="방금 받은 악보를 가져올 수 있습니다" testid="retry-banner">
                <button type="button" class="btn primary block" data-testid="retry-import" onClick={onRetryImport}>다시 가져오기</button>
              </Banner>
            ) : null}
          </div>
        </section>

        <section class="set-group" data-testid="help-group">
          <div class="set-row"><span class="lbl">도움말</span></div>
          {onReplayGuide ? <div class="set-row"><button type="button" class="btn block" data-testid="ob-replay" onClick={onReplayGuide}>처음 안내 다시 보기</button></div> : null}
          <div class="set-row">
            <a class="btn block" href={FEEDBACK_URL} data-testid="feedback-link" aria-describedby="feedback-note">의견 보내기</a>
          </div>
          <div class="set-pad">
            <p class="set-help-note" id="feedback-note">누르면 메일 앱이 열립니다. 이름·연락처는 적지 않아도 됩니다.</p>
            <p class="set-help-note">메일 주소: <span class="num" data-testid="feedback-mail">{CONTACT_EMAIL}</span></p>
          </div>
        </section>

        {extra}
        {analytics && onAnalytics ? <AnalyticsRow choice={analytics} onChoose={onAnalytics} onMore={() => onPrivacy?.()} /> : null}

        <section class="set-group">
          <div class="set-row"><span class="lbl">저장 위치<small data-testid="storage-note">
            {storeKind === 'memory'
              ? '이 브라우저에서는 저장되지 않습니다. 앱을 닫으면 가져온 곡이 사라집니다.'
              : persist === 'denied'
                ? `곡과 연습 기록은 이 기기에만 저장됩니다. ${currentPlatform().os === 'ios' ? '아이폰' : '휴대폰'} 공간이 부족하면 지울 수 있습니다.`
                : '곡과 연습 기록은 이 기기에만 저장됩니다.'}
          </small></span></div>
          <div class="set-row"><button type="button" class="btn danger block" data-testid="clear-all" onClick={() => setConfirm(true)}>저장 데이터 모두 지우기</button></div>
          {onAbout ? <div class="set-row"><button type="button" class="btn block" data-testid="open-about" onClick={onAbout}>이 앱에 대해</button></div> : null}
          {onPrivacy ? <div class="set-row"><button type="button" class="btn block" data-testid="open-privacy" onClick={onPrivacy}>개인정보·이용 안내</button></div> : null}
          <div class="set-row"><button type="button" class="btn block" data-testid="open-licenses" onClick={onLicenses}>오픈소스 라이선스</button></div>
          <div class="set-row"><button type="button" class="btn ghost block num" data-testid="version" aria-label={`버전 ${APP_VERSION}`}
            onClick={() => { const now = Date.now(); taps.current = [...taps.current.filter((t) => now - t < 3000), now]; if (taps.current.length >= 7) { taps.current = []; onRecordMode(); } }}>버전 {APP_VERSION}</button></div>
          {cleared ? <div class="set-pad"><Banner kind="ok" title="모두 지웠습니다" testid="cleared">가져온 곡, 연습 기록, 보정, 설정을 지웠습니다.</Banner></div> : null}
        </section>
      </div>
      {confirmCal ? (
        <Dialog title="보정 기록 지우기" onClose={() => setConfirmCal(false)} testid="calib-clear-dialog">
          <Banner kind="unsure" title="보정 기록을 모두 지울까요?">연습 평가 전에 다시 보정해야 합니다.</Banner>
          <div class="btns2">
            <button type="button" class="btn danger" data-testid="confirm-calib-clear" onClick={async () => { await onClearCalibrations(); setConfirmCal(false); }}>지우기</button>
            <button type="button" class="btn" onClick={() => setConfirmCal(false)}>취소</button>
          </div>
        </Dialog>
      ) : null}
      {confirm ? (
        <Dialog title="저장 데이터 지우기" onClose={() => setConfirm(false)} testid="clear-dialog">
          <Banner kind="unsure" title="가져온 곡과 연습 기록, 보정, 설정을 모두 지울까요?">되돌릴 수 없습니다. 기본곡은 남습니다.</Banner>
          <div class="btns2">
            <button type="button" class="btn danger" data-testid="confirm-clear" onClick={async () => { await onClearAll(); setConfirm(false); setCleared(true); }}>모두 지우기</button>
            <button type="button" class="btn" onClick={() => setConfirm(false)}>취소</button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
