// 아이콘: 13_design/mockups.html 의 SVG symbol을 그대로 옮김(판정은 모양+글자, 색만으로 구분하지 않음).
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
      <symbol id="i-tuner" viewBox="0 0 28 28"><path d="M4 20a10 10 0 0120 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M14 20l5-8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="14" cy="20" r="2.4" fill="currentColor"/></symbol>
      <symbol id="i-library" viewBox="0 0 28 28"><path d="M6 5h4v18H6zM12 5h4v18h-4z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M18.5 6.2l3.6-1 4 17-3.6 1z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></symbol>
      <symbol id="i-settings" viewBox="0 0 28 28"><path d="M4 8h20M4 20h20" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="8" r="3.2" fill="var(--c-surface)" stroke="currentColor" stroke-width="2.2"/><circle cx="18" cy="20" r="3.2" fill="var(--c-surface)" stroke="currentColor" stroke-width="2.2"/></symbol>
      <symbol id="i-chord" viewBox="0 0 28 28"><path d="M5 4.5h18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M6 5v19M11.3 5v19M16.7 5v19M22 5v19M6 11h16M6 17.5h16M6 24h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="16.7" cy="14.2" r="3.4" fill="currentColor"/></symbol>
      <symbol id="i-import" viewBox="0 0 28 28"><path d="M14 3v13M8.5 11l5.5 5.5 5.5-5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17v6h20v-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></symbol>
      <symbol id="i-clip" viewBox="0 0 28 28"><rect x="6" y="5" width="16" height="20" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="10" y="3" width="8" height="5" rx="1.5" fill="var(--c-bg)" stroke="currentColor" stroke-width="2.2"/><path d="M10 14h8M10 19h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></symbol>
      <symbol id="i-text" viewBox="0 0 28 28"><path d="M5 7h18M5 13h18M5 19h11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></symbol>
      <symbol id="i-help" viewBox="0 0 28 28"><circle cx="14" cy="14" r="11" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M10.5 11a3.5 3.5 0 116 2.4c-1 1-2.5 1.4-2.5 3.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="14" cy="21" r="1.5" fill="currentColor"/></symbol>
      <symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></symbol>
      <symbol id="i-more" viewBox="0 0 24 24"><circle cx="5" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="19" cy="12" r="2.2" fill="currentColor"/></symbol>
      <symbol id="i-back" viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></symbol>
      <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></symbol>
      <symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></symbol>
      <symbol id="i-play" viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></symbol>
      <symbol id="i-pause" viewBox="0 0 24 24"><rect x="5.5" y="4.5" width="4.5" height="15" rx="1.2" fill="currentColor"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.2" fill="currentColor"/></symbol>
      <symbol id="i-stop" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor"/></symbol>
      <symbol id="i-restart" viewBox="0 0 24 24"><path d="M5 5v6h6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.6 15a7 7 0 101.6-7.4L5 11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></symbol>
      <symbol id="i-expand" viewBox="0 0 24 24"><path d="M5 15l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></symbol>
      <symbol id="i-mic-off" viewBox="0 0 48 48"><rect x="17" y="5" width="14" height="24" rx="7" fill="none" stroke="currentColor" stroke-width="4"/><path d="M10 23a14 14 0 0028 0M24 37v6" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M7 6l34 36" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/></symbol>
      <symbol id="i-mic" viewBox="0 0 48 48"><rect x="17" y="5" width="14" height="24" rx="7" fill="none" stroke="currentColor" stroke-width="4"/><path d="M10 23a14 14 0 0028 0M24 37v6" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></symbol>
      <symbol id="i-wait" viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="4"/><path d="M24 13v12l7 5" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></symbol>
    </svg>
  );
}

export function Icon({ id, class: cls }: { id: string; class?: string }) {
  return <svg class={`icon ${cls ?? ''}`} aria-hidden="true"><use href={`#${id}`} /></svg>;
}
