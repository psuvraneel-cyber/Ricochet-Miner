import type { AdResult, IPortalAdapter } from '../PlatformSDK';

interface CrazyGamesSDKGlobal {
  SDK?: {
    init?: () => Promise<void>;
    environment?: 'crazygames' | 'local' | 'disabled' | { locale?: string; device?: { type?: string } };
    user?: {
      systemInfo?: {
        countryCode?: string;
        locale?: string;
        device?: { type?: string };
      };
      getUser?: () => Promise<{ username?: string; profilePictureUrl?: string } | null>;
    };
    leaderboards?: {
      submitScore?: (score: number) => void;
      showLeaderboard?: () => void;
    };
    game?: {
      loadingStart?: () => void;
      loadingStop?: () => void;
      gameplayStart?: () => void;
      gameplayStop?: () => void;
      happytime?: () => void;
      settings?: {
        muteAudio?: boolean;
      };
      addSettingsChangeListener?: (listener: (settings: { muteAudio?: boolean }) => void) => void;
      removeSettingsChangeListener?: (listener: (settings: { muteAudio?: boolean }) => void) => void;
    };
    ad?: {
      hasAdblock?: () => Promise<boolean>;
      requestAd?: (
        type: 'midgame' | 'rewarded',
        callbacks: {
          adStarted?: () => void;
          adFinished?: () => void;
          adError?: (error: unknown) => void;
        }
      ) => void | Promise<void>;
    };
    banner?: {
      requestResponsiveBanner?: (containerId: string) => void;
      clearBanner?: (containerId: string) => void;
      clearAllBanners?: () => void;
    };
    data?: {
      setItem?: (key: string, value: string) => void;
      getItem?: (key: string) => string | null;
    };
  };
}

const BANNER_COOLDOWN_MS = 60_000;

function readQueryMuteAudio(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const search = window.location?.search;
    if (typeof search !== 'string' || !search) return false;
    return new URLSearchParams(search).get('muteAudio') === 'true';
  } catch {
    return false;
  }
}

export class CrazyGamesAdapter implements IPortalAdapter {
  readonly name = 'crazygames';
  readonly supportsBanners = true;
  readonly hideFullscreenButton = true;

  private disabled = false;
  private lastBannerRequestMs = new Map<string, number>();
  private platformMuted = readQueryMuteAudio();
  private muteListeners = new Set<(muted: boolean) => void>();
  private settingsListener: ((settings: { muteAudio?: boolean }) => void) | null = null;
  private adCallbacks: { onAdStarted?: () => void; onAdEnded?: () => void } = {};

  private get sdk() {
    return (window as unknown as { CrazyGames?: CrazyGamesSDKGlobal }).CrazyGames?.SDK;
  }

  private setPlatformMuted(muted: boolean): void {
    const effective = Boolean(muted) || readQueryMuteAudio();
    if (effective === this.platformMuted) return;
    this.platformMuted = effective;
    for (const cb of this.muteListeners) {
      try {
        cb(effective);
      } catch {
        // ignore listener failure
      }
    }
  }

  isPlatformMuted(): boolean {
    if (this.settingsListener) {
      return this.platformMuted || readQueryMuteAudio();
    }
    return this.platformMuted || readQueryMuteAudio() || Boolean(this.sdk?.game?.settings?.muteAudio);
  }

  onPlatformMuteChange(cb: (muted: boolean) => void): () => void {
    this.muteListeners.add(cb);
    return () => {
      this.muteListeners.delete(cb);
    };
  }

  setAdCallbacks(callbacks: { onAdStarted?: () => void; onAdEnded?: () => void }): void {
    this.adCallbacks = callbacks;
  }

  isDisabled(): boolean {
    if (this.disabled) return true;
    const env = this.sdk?.environment;
    return env === 'disabled';
  }

  async init(): Promise<void> {
    this.setPlatformMuted(readQueryMuteAudio());
    try {
      const sdk = this.sdk;
      if (!sdk || sdk.environment === 'disabled' || !sdk.init) {
        this.disabled = true;
        return;
      }
      await sdk.init();
      if (this.sdk?.environment === 'disabled') {
        this.disabled = true;
        return;
      }
      this.setPlatformMuted(Boolean(this.sdk?.game?.settings?.muteAudio));
      if (!this.settingsListener && typeof this.sdk?.game?.addSettingsChangeListener === 'function') {
        this.settingsListener = (settings) => {
          this.setPlatformMuted(Boolean(settings?.muteAudio));
        };
        this.sdk.game.addSettingsChangeListener(this.settingsListener);
      }
    } catch {
      this.disabled = true;
    }
  }

  async hasAdblock(): Promise<boolean> {
    if (this.isDisabled()) return true;
    try {
      // Call as a method: the SDK's ad module reads `this` (an unbound call rejects)
      const ad = this.sdk?.ad;
      if (!ad?.hasAdblock) return false;
      const timerPromise = new Promise<boolean>((resolve) => {
        setTimeout(() => resolve(false), 1500);
      });
      return await Promise.race([ad.hasAdblock(), timerPromise]);
    } catch {
      return false;
    }
  }

  loadingStart(): void {
    if (this.isDisabled()) return;
    try {
      this.sdk?.game?.loadingStart?.();
    } catch {
      // ignore
    }
  }

  loadingStop(): void {
    if (this.isDisabled()) return;
    try {
      this.sdk?.game?.loadingStop?.();
    } catch {
      // ignore
    }
  }

  gameplayStart(): void {
    if (this.isDisabled()) return;
    try {
      this.sdk?.game?.gameplayStart?.();
    } catch {
      // ignore
    }
  }

  gameplayStop(): void {
    if (this.isDisabled()) return;
    try {
      this.sdk?.game?.gameplayStop?.();
    } catch {
      // ignore
    }
  }

  happytime(): void {
    if (this.isDisabled()) return;
    try {
      this.sdk?.game?.happytime?.();
    } catch {
      // ignore
    }
  }

  private requestAd(type: 'midgame' | 'rewarded'): Promise<AdResult> {
    if (this.isDisabled()) {
      return Promise.resolve({ rewarded: false, reason: 'error' });
    }
    return new Promise((resolve) => {
      const ad = this.sdk?.ad;
      if (!ad?.requestAd) {
        resolve({ rewarded: false, reason: 'error' });
        return;
      }
      let settled = false;
      const settle = (result: AdResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.adCallbacks.onAdEnded?.();
        resolve(result);
      };
      // Last-resort guard so the ad shield can never stay up forever
      const timer = setTimeout(() => settle({ rewarded: false, reason: 'error' }), 60000);

      try {
        // Must be called as a method: SDK v3's requestAd is an async class method that reads
        // `this`. A detached call rejects before any callback fires, freezing the game behind
        // the ad shield until the timeout.
        const ret = ad.requestAd(type, {
          adStarted: () => {
            // A late start after we already released the game would pause audio with no resume
            if (!settled) this.adCallbacks.onAdStarted?.();
          },
          adFinished: () => settle({ rewarded: true, reason: 'finished' }),
          adError: (err) => {
            const msg = String((err as { code?: string; message?: string })?.code ?? err ?? '').toLowerCase();
            settle({ rewarded: false, reason: msg.includes('adblock') ? 'adblock' : 'error' });
          },
        });
        // SDK v3 returns a promise; a rejection without adError must still release the game
        if (ret && typeof (ret as Promise<void>).then === 'function') {
          (ret as Promise<void>).then(undefined, () => settle({ rewarded: false, reason: 'error' }));
        }
      } catch {
        settle({ rewarded: false, reason: 'error' });
      }
    });
  }

  showMidgameAd(): Promise<AdResult> {
    return this.requestAd('midgame');
  }

  showRewardedAd(_placementId: string): Promise<AdResult> {
    return this.requestAd('rewarded');
  }

  requestBanner(containerId: string): void {
    if (this.isDisabled()) return;
    const now = Date.now();
    const last = this.lastBannerRequestMs.get(containerId) ?? 0;
    if (now - last < BANNER_COOLDOWN_MS) {
      return;
    }
    this.lastBannerRequestMs.set(containerId, now);
    try {
      this.sdk?.banner?.requestResponsiveBanner?.(containerId);
    } catch {
      // ignore
    }
  }

  clearBanner(containerId: string): void {
    try {
      this.sdk?.banner?.clearBanner?.(containerId);
    } catch {
      // ignore
    }
  }

  clearAllBanners(): void {
    try {
      this.sdk?.banner?.clearAllBanners?.();
    } catch {
      // ignore
    }
  }

  async saveCloudData(json: string): Promise<void> {
    if (this.isDisabled()) return;
    try {
      this.sdk?.data?.setItem?.('ricochet_miner_save', json);
    } catch {
      // ignore
    }
  }

  async loadCloudData(): Promise<string | null> {
    if (this.isDisabled()) return null;
    try {
      return this.sdk?.data?.getItem?.('ricochet_miner_save') ?? null;
    } catch {
      return null;
    }
  }

  getLocale(): string {
    const sysLocale = this.sdk?.user?.systemInfo?.locale;
    const envObj = typeof this.sdk?.environment === 'object' ? this.sdk.environment : undefined;
    return sysLocale ?? envObj?.locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
  }

  getDeviceType(): 'desktop' | 'mobile' | 'tablet' {
    const sysType = this.sdk?.user?.systemInfo?.device?.type;
    const envObj = typeof this.sdk?.environment === 'object' ? this.sdk.environment : undefined;
    const t = sysType ?? envObj?.device?.type;
    if (t === 'mobile' || t === 'tablet' || t === 'desktop') return t;
    if (typeof window === 'undefined') return 'desktop';
    if (window.innerWidth <= 640) return 'mobile';
    if (window.innerWidth <= 1024 && window.innerHeight > window.innerWidth) return 'tablet';
    return 'desktop';
  }

  getServerTimeMs(): number {
    return Date.now();
  }

  supportsLeaderboards(): boolean {
    return !this.isDisabled() && Boolean(this.sdk?.leaderboards?.submitScore);
  }

  async getUser(): Promise<{ username: string; avatarUrl?: string } | null> {
    if (this.isDisabled()) return null;
    try {
      const user = await this.sdk?.user?.getUser?.();
      if (user && typeof user.username === 'string' && user.username.trim().length > 0) {
        return { username: user.username.trim(), avatarUrl: user.profilePictureUrl };
      }
    } catch {
      // guest / blocked
    }
    return null;
  }

  submitLeaderboardScore(score: number): void {
    if (this.isDisabled()) return;
    try {
      this.sdk?.leaderboards?.submitScore?.(Math.floor(Math.max(0, score)));
    } catch {
      // ignore
    }
  }

  showLeaderboard(): void {
    if (this.isDisabled()) return;
    try {
      this.sdk?.leaderboards?.showLeaderboard?.();
    } catch {
      // ignore
    }
  }
}
