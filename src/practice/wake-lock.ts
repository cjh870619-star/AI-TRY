/**
 * 화면 꺼짐 방지(Screen Wake Lock). 연습 평가·보정·검증 기록 중 iOS 자동 잠금으로 연습이 끊기지 않게 한다(QA 중3).
 * 화면이 다시 보이면 다시 잡는다(브라우저가 숨김 때 자동 해제). 미지원·거부면 상태로 알리고 화면이 안내한다.
 */
export type WakeState = 'off' | 'on' | 'unsupported' | 'denied';

interface SentinelLike { release(): Promise<void>; released?: boolean; addEventListener?(t: 'release', f: () => void): void }
interface NavLike { wakeLock?: { request(type: 'screen'): Promise<SentinelLike> } }
interface DocLike { visibilityState: string; addEventListener(t: 'visibilitychange', f: () => void): void; removeEventListener(t: 'visibilitychange', f: () => void): void }

export class ScreenWake {
  state: WakeState = 'off';
  private sentinel: SentinelLike | null = null;
  private active = false;
  private onVis = () => { if (this.active && this.doc.visibilityState === 'visible' && !this.sentinel) void this.request(); };

  constructor(private readonly nav: NavLike = globalThis.navigator as NavLike, private readonly doc: DocLike = globalThis.document, private readonly onChange?: (s: WakeState) => void) {}

  private set(s: WakeState) { if (s !== this.state) { this.state = s; this.onChange?.(s); } }

  private async request(): Promise<void> {
    if (!this.nav?.wakeLock?.request) { this.set('unsupported'); return; }
    try {
      const s = await this.nav.wakeLock.request('screen');
      if (!this.active) { await s.release().catch(() => undefined); return; }
      this.sentinel = s;
      s.addEventListener?.('release', () => { this.sentinel = null; if (this.active) this.set('off'); });
      this.set('on');
    } catch {
      this.set('denied');
    }
  }

  async acquire(): Promise<WakeState> {
    if (this.active) return this.state;
    this.active = true;
    this.doc.addEventListener('visibilitychange', this.onVis);
    await this.request();
    return this.state;
  }

  async release(): Promise<void> {
    this.active = false;
    this.doc.removeEventListener('visibilitychange', this.onVis);
    const s = this.sentinel;
    this.sentinel = null;
    if (s && !s.released) await s.release().catch(() => undefined);
    this.set('off');
  }
}
