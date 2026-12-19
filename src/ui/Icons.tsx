// 아이콘: 판정 기호(i-ok·i-bad·i-unsure·i-na·i-early·i-late·i-up·i-down)는 13_design 모양 그대로(모양+글자, 색만으로 구분하지 않음).
// 7차 D2-0: 탐색·동작 아이콘은 24 격자 선 아이콘 한 벌로 통일, 문자 기호(☆ ⇄ › ✕) 대신 쓴다.
export function IconDefs() {
  return (
    <svg width="0" height="0" style="position:absolute" aria-hidden="true">
      <symbol id="i-ok" viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="currentColor"/><path d="M13 25l7 7 15-16" fill="none" class="ic-stroke-inner" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></symbol>
      <symbol id="i-bad" viewBox="0 0 48 48"><rect x="3" y="3" width="42" height="42" rx="7" fill="currentColor"/><path d="M15 15l18 18M33 15L15 33" class="ic-stroke-inner" stroke-width="5" stroke-linecap="round"/></symbol>
      <symbol id="i-unsure" viewBox="0 0 48 48"><path d="M24 3L46 43H2z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M19.5 22a4.6 4.6 0 119 1.4c-.8 2-4.5 2.6-4.5 6" fill="none" class="ic-stroke-inner" stroke-width="3.6" stroke-linecap="round"/><circle cx="24" cy="36" r="2.4" class="ic-inner"/></symbol>
      <symbol id="i-na" viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="6 5"/><path d="M15 20h18M15 28h18" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></symbol>
      <symbol id="i-early" viewBox="0 0 48 48"><path d="M24 3L46 43H2z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M29 22l-8 8 8 8" fill="none" class="ic-stroke-inner" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" transform="translate(-1 -3)"/></symbol>
      <symbol id="i-late" viewBox="0 0 48 48"><path d="M24 3L46 43H2z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M19 22l8 8-8 8" fill="none" class="ic-stroke-inner" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" transform="translate(1 -3)"/></symbol>
      <symbol id="i-up" viewBox="0 0 48 48"><path d="M24 40V10M12 21l12-12 12 12" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></symbol>
      <symbol id="i-down" viewBox="0 0 48 48"><path d="M24 8v30M12 27l12 12 12-12" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></symbol>

      {/* ---- 7차: 선 아이콘 한 벌(24 격자). 굵기는 .icon의 stroke-width: var(--ic-w)를 물려받는다(A 1.6 · B 1.9 · C 2.1) ---- */}
      <symbol id="i-tuner" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M3.5 17a8.5 8.5 0 0 1 17 0"/><path d="M12 17l4-6"/></g><circle cx="12" cy="17" r="1.4" fill="currentColor"/></symbol>
      <symbol id="i-library" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M5 4v16M9.5 4v16"/><path d="M14 5.2l3.4-.9 3.4 14.6-3.4.9z"/></g></symbol>
      <symbol id="i-chord" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M6 9h12M6 15h12M10 3v18M14 3v18"/></g><circle cx="14" cy="12" r="2.2" fill="currentColor"/></symbol>
      <symbol id="i-settings" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.4" fill="var(--ic-fill)"/><circle cx="15" cy="17" r="2.4" fill="var(--ic-fill)"/></g></symbol>
      <symbol id="i-import" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></g></symbol>
      <symbol id="i-clip" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><rect x="5.5" y="4.5" width="13" height="16" rx="2.5"/><rect x="9" y="3" width="6" height="3.5" rx="1" fill="var(--ic-fill)"/><path d="M9 11.5h6M9 15.5h4"/></g></symbol>
      <symbol id="i-text" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M4.5 6.5h15M4.5 12h15M4.5 17.5h9"/></g></symbol>
      <symbol id="i-help" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9"/><path d="M9.3 9.6a2.8 2.8 0 1 1 4.6 2.1c-.9.7-1.9 1.2-1.9 2.6"/></g><circle cx="12" cy="17.4" r="1.15" fill="currentColor"/></symbol>
      <symbol id="i-search" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></g></symbol>
      <symbol id="i-more" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.9" fill="currentColor"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="19" cy="12" r="1.9" fill="currentColor"/></symbol>
      <symbol id="i-back" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M15 5l-7 7 7 7"/></g></symbol>
      <symbol id="i-chev" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M9 5l7 7-7 7"/></g></symbol>
      <symbol id="i-plus" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></g></symbol>
      <symbol id="i-calendar" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><rect x="4" y="5.5" width="16" height="14.5" rx="2.2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></g></symbol>
      <symbol id="i-minus" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M5 12h14"/></g></symbol>
      <symbol id="i-close" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M6 6l12 12M18 6L6 18"/></g></symbol>
      <symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></symbol>
      <symbol id="i-pause" viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></symbol>
      <symbol id="i-stop" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor"/></symbol>
      <symbol id="i-restart" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M4 12a7 7 0 1 0 2.1-5"/><path d="M4 4v4h4"/></g></symbol>
      <symbol id="i-expand" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M6 15l6-6 6 6"/></g></symbol>
      <symbol id="i-swap" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/></g></symbol>
      <symbol id="i-star" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z"/></g></symbol>
      <symbol id="i-star-fill" viewBox="0 0 24 24"><path d="M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/></symbol>
      <symbol id="i-mic" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/></g></symbol>
      <symbol id="i-mic-off" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M4 4l16 16"/></g></symbol>
      <symbol id="i-wait" viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></g></symbol>
    </svg>
  );
}

export function Icon({ id, class: cls }: { id: string; class?: string }) {
  return <svg class={`icon ${cls ?? ''}`} aria-hidden="true"><use href={`#${id}`} /></svg>;
}
