import { Icon } from './Icons.tsx';

export type Tab = 'tuner' | 'library' | 'settings';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'tuner', label: '튜너', icon: 'i-tuner' },
  { id: 'library', label: '라이브러리', icon: 'i-library' },
  { id: 'settings', label: '설정', icon: 'i-settings' },
];

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav class="tabbar" aria-label="화면">
      {TABS.map((t) => (
        <button type="button" key={t.id} class="tab" data-testid={`tab-${t.id}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => onChange(t.id)}>
          <Icon id={t.icon} />{t.label}
        </button>
      ))}
    </nav>
  );
}
