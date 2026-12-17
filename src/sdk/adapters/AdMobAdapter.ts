import type {
  AdLoadInfo,
  AdMobBannerSize,
  AdMobError,
  AdMobPlugin,
  AdMobRewardInterstitialItem,
  AdMobRewardItem,
} from '@capacitor-community/admob';
import {
  resolveAndroidAdUnits,
  type AndroidAdUnitConfig,
} from '../../config/adConfig';
import { loadNativePreference, saveNativePreference } from '../../native/AndroidBridge';
import { PlayGamesService } from '../../native/PlayGamesService';
import { LOCAL_SAVE_KEY, parseAndMigrateSave, resolveSaveConflict } from '../SaveManager';
import type { AdResult, IPortalAdapter } from '../PlatformSDK';

export type AdMobClient = Pick<
  AdMobPlugin,
  | 'initialize'
  | 'requestConsentInfo'
  | 'showConsentForm'
  | 'resetConsentInfo'
  | 'prepareInterstitial'
  | 'showInterstitial'
  | 'prepareRewardVideoAd'
  | 'showRewardVideoAd'
  | 'prepareRewardInterstitialAd'
  | 'showRewardInterstitialAd'
  | 'showBanner'
  | 'hideBanner'
  | 'resumeBanner'
  | 'removeBanner'
  | 'addListener'
>;

export interface AdMobAdapterOptions {
  loadClient?: () => Promise<AdMobClient | null>;
  units?: AndroidAdUnitConfig;
  onBannerHeightChange?: (heightPx: number) => void;
  adTimeoutMs?: number;
  prepareWaitMs?: number;
}

const AD_SHOW_TIMEOUT_MS = 60000;
const PREPARE_WAIT_MS = 3500;

export class AdMobAdapter implements IPortalAdapter {
  readonly name = 'android';
  readonly supportsBanners = true;
  readonly hideFullscreenButton = true;

  private client: AdMobClient | null = null;
  private readonly loadClient: () => Promise<AdMobClient | null>;
  private readonly units: AndroidAdUnitConfig;
  private onBannerHeightChange?: (heightPx: number) => void;
  private readonly adTimeoutMs: number;
  private readonly prepareWaitMs: number;

  private disabled = false;
  private listenersBound = false;
  private initialized = false;
  private adsSuppressed = false;

  private consentStatus: string = 'UNKNOWN';
  private consentFormAvailable = false;

  private interstitialReady = false;
  private interstitialPreparing: Promise<boolean> | null = null;
  private rewardedReady = false;
  private rewardedPreparing: Promise<boolean> | null = null;
  private rewardInterstitialReady = false;
  private rewardInterstitialPreparing: Promise<boolean> | null = null;

  private bannerShown = false;
  private bannerPaused = false;
  private currentBannerHeightPx = 0;

  private adCallbacks: { onAdStarted?: () => void; onAdEnded?: () => void } = {};

  private pendingInterstitial: ((res: AdResult) => void) | null = null;
  private pendingRewarded: ((res: AdResult) => void) | null = null;
  private currentRewardEarned = false;
  private pendingRewardInterstitial: ((res: AdResult) => void) | null = null;
  private currentRewardInterstitialEarned = false;

  constructor(options: AdMobAdapterOptions = {}) {
    this.units = options.units ?? resolveAndroidAdUnits();
    this.onBannerHeightChange = options.onBannerHeightChange;
    this.adTimeoutMs = options.adTimeoutMs ?? AD_SHOW_TIMEOUT_MS;
    this.prepareWaitMs = options.prepareWaitMs ?? PREPARE_WAIT_MS;
    this.loadClient = options.loadClient ?? AdMobAdapter.defaultLoadClient;
  }

  private static async defaultLoadClient(): Promise<AdMobClient | null> {
    if (typeof __PLATFORM__ !== 'undefined' && __PLATFORM__ !== 'android') {
      return null;
    }
    try {
      const capMod = await import('@capacitor/core');
      if (!capMod.Capacitor.isNativePlatform()) {
        return null;
      }
      const mod = await import('@capacitor-community/admob');
      return mod.AdMob;
    } catch {
      return null;
    }
  }

  setOnBannerHeightChange(cb: (heightPx: number) => void): void {
    this.onBannerHeightChange = cb;
    cb(this.currentBannerHeightPx);
  }

  setAdsSuppressed(suppressed: boolean): void {
    this.adsSuppressed = suppressed;
    if (suppressed && this.bannerShown) {
      this.clearAllBanners();
    }
  }

  setAdCallbacks(callbacks: { onAdStarted?: () => void; onAdEnded?: () => void }): void {
    this.adCallbacks = callbacks;
  }

  private usesNpa(): boolean {
    return this.consentStatus === 'REQUIRED' || this.consentStatus === 'UNKNOWN';
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    try {
      this.client = await this.loadClient();
      if (!this.client) {
        this.disabled = true;
        this.initialized = true;
        return;
      }

      await this.bindListeners(this.client);

      await this.client.initialize({
        initializeForTesting: this.units.isTestUnits,
        testingDevices:
          this.units.testingDevices.length > 0 ? this.units.testingDevices : undefined,
        maxAdContentRating: 'ParentalGuidance' as never,
      });

      // UMP consent flow (GDPR/EEA compliance); degrades cleanly when offline
      try {
        const reqOpts =
          this.units.testingDevices.length > 0
            ? { testDeviceIdentifiers: this.units.testingDevices }
            : undefined;
        const info = await this.client.requestConsentInfo(reqOpts);
        this.consentStatus = info.status;
        this.consentFormAvailable = Boolean(info.isConsentFormAvailable);
        if (info.status === 'REQUIRED' && info.isConsentFormAvailable) {
          const updated = await this.client.showConsentForm();
          this.consentStatus = updated.status;
        }
      } catch {
        // Offline or UMP unconfigured: allow non-personalized fallback safely
      }

      this.initialized = true;
      void this.preloadInterstitial();
      void this.preloadRewarded();
      void this.preloadRewardInterstitial();
    } catch {
      this.disabled = true;
      this.initialized = true;
    }
  }

  hasPrivacyOptions(): boolean {
    return (
      !this.disabled &&
      this.consentFormAvailable &&
      (this.consentStatus === 'OBTAINED' || this.consentStatus === 'REQUIRED')
    );
  }

  async showPrivacyOptions(): Promise<void> {
    if (!this.client || this.disabled) return;
    try {
      await this.client.resetConsentInfo();
      const info = await this.client.requestConsentInfo();
      this.consentStatus = info.status;
      this.consentFormAvailable = Boolean(info.isConsentFormAvailable);
      if (info.isConsentFormAvailable) {
        const updated = await this.client.showConsentForm();
        this.consentStatus = updated.status;
      }
    } catch {
      // ignore UMP dialog failure cleanly
    }
  }

  private async bindListeners(client: AdMobClient): Promise<void> {
    if (this.listenersBound) return;
    this.listenersBound = true;

    const add = client.addListener.bind(client) as (
      eventName: string,
      cb: (arg?: unknown) => void
    ) => Promise<unknown>;

    await Promise.all([
      add('interstitialAdLoaded', (_info?: unknown) => {
        const _typed = _info as AdLoadInfo | undefined;
        void _typed;
        this.interstitialReady = true;
      }),
      add('interstitialAdFailedToLoad', (_err?: unknown) => {
        const _typed = _err as AdMobError | undefined;
        void _typed;
        this.interstitialReady = false;
      }),
      add('interstitialAdShowed', () => {
        this.adCallbacks.onAdStarted?.();
      }),
      add('interstitialAdDismissed', () => {
        const resolve = this.pendingInterstitial;
        this.pendingInterstitial = null;
        this.interstitialReady = false;
        resolve?.({ rewarded: true, reason: 'finished' });
        void this.preloadInterstitial();
      }),
      add('interstitialAdFailedToShow', () => {
        const resolve = this.pendingInterstitial;
        this.pendingInterstitial = null;
        this.interstitialReady = false;
        resolve?.({ rewarded: false, reason: 'error' });
        void this.preloadInterstitial();
      }),

      add('onRewardedVideoAdLoaded', () => {
        this.rewardedReady = true;
      }),
      add('onRewardedVideoAdFailedToLoad', () => {
        this.rewardedReady = false;
      }),
      add('onRewardedVideoAdShowed', () => {
        this.adCallbacks.onAdStarted?.();
      }),
      add('onRewardedVideoAdReward', (item?: unknown) => {
        const _reward = item as AdMobRewardItem | undefined;
        void _reward;
        this.currentRewardEarned = true;
      }),
      add('onRewardedVideoAdDismissed', () => {
        const resolve = this.pendingRewarded;
        const earned = this.currentRewardEarned;
        this.pendingRewarded = null;
        this.currentRewardEarned = false;
        this.rewardedReady = false;
        resolve?.({ rewarded: earned, reason: earned ? 'finished' : 'skipped' });
        void this.preloadRewarded();
      }),
      add('onRewardedVideoAdFailedToShow', () => {
        const resolve = this.pendingRewarded;
        this.pendingRewarded = null;
        this.currentRewardEarned = false;
        this.rewardedReady = false;
        resolve?.({ rewarded: false, reason: 'error' });
        void this.preloadRewarded();
      }),

      add('onRewardedInterstitialAdLoaded', () => {
        this.rewardInterstitialReady = true;
      }),
      add('onRewardedInterstitialAdFailedToLoad', () => {
        this.rewardInterstitialReady = false;
      }),
      add('onRewardedInterstitialAdShowed', () => {
        this.adCallbacks.onAdStarted?.();
      }),
      add('onRewardedInterstitialAdReward', (item?: unknown) => {
        const _reward = item as AdMobRewardInterstitialItem | undefined;
        void _reward;
        this.currentRewardInterstitialEarned = true;
      }),
      add('onRewardedInterstitialAdDismissed', () => {
        const resolve = this.pendingRewardInterstitial;
        const earned = this.currentRewardInterstitialEarned;
        this.pendingRewardInterstitial = null;
        this.currentRewardInterstitialEarned = false;
        this.rewardInterstitialReady = false;
        resolve?.({ rewarded: earned, reason: earned ? 'finished' : 'skipped' });
        void this.preloadRewardInterstitial();
      }),
      add('onRewardedInterstitialAdFailedToShow', () => {
        const resolve = this.pendingRewardInterstitial;
        this.pendingRewardInterstitial = null;
        this.currentRewardInterstitialEarned = false;
        this.rewardInterstitialReady = false;
        resolve?.({ rewarded: false, reason: 'error' });
        void this.preloadRewardInterstitial();
      }),

      add('bannerAdSizeChanged', (info?: unknown) => {
        const size = info as AdMobBannerSize | undefined;
        const h =
          this.bannerShown && !this.bannerPaused && typeof size?.height === 'number'
            ? Math.max(0, size.height)
            : 0;
        this.setBannerReserveHeight(h);
      }),
      add('bannerAdFailedToLoad', () => {
        this.bannerShown = false;
        this.bannerPaused = false;
        this.setBannerReserveHeight(0);
      }),
    ]);
  }

  private hasAnyAdInFlight(): boolean {
    return Boolean(
      this.pendingInterstitial || this.pendingRewarded || this.pendingRewardInterstitial
    );
  }

  private setBannerReserveHeight(heightPx: number): void {
    const clean = Math.max(0, Math.round(heightPx));
    if (clean === this.currentBannerHeightPx) return;
    this.currentBannerHeightPx = clean;
    this.onBannerHeightChange?.(clean);
  }

  private async preloadInterstitial(): Promise<boolean> {
    if (!this.client || this.disabled || this.adsSuppressed) return false;
    if (this.interstitialReady) return true;
    if (this.interstitialPreparing) return this.interstitialPreparing;

    this.interstitialPreparing = this.client
      .prepareInterstitial({
        adId: this.units.interstitialId,
        isTesting: this.units.isTestUnits,
        npa: this.usesNpa(),
      })
      .then(() => {
        this.interstitialReady = true;
        return true;
      })
      .catch(() => {
        this.interstitialReady = false;
        return false;
      })
      .finally(() => {
        this.interstitialPreparing = null;
      });

    return this.interstitialPreparing;
  }

  private async preloadRewarded(): Promise<boolean> {
    if (!this.client || this.disabled) return false;
    if (this.rewardedReady) return true;
    if (this.rewardedPreparing) return this.rewardedPreparing;

    this.rewardedPreparing = this.client
      .prepareRewardVideoAd({
        adId: this.units.rewardedId,
        isTesting: this.units.isTestUnits,
        npa: this.usesNpa(),
      })
      .then(() => {
        this.rewardedReady = true;
        return true;
      })
      .catch(() => {
        this.rewardedReady = false;
        return false;
      })
      .finally(() => {
        this.rewardedPreparing = null;
      });

    return this.rewardedPreparing;
  }

  private async preloadRewardInterstitial(): Promise<boolean> {
    if (!this.client || this.disabled || !this.units.rewardedInterstitialId) return false;
    if (this.rewardInterstitialReady) return true;
    if (this.rewardInterstitialPreparing) return this.rewardInterstitialPreparing;

    this.rewardInterstitialPreparing = this.client
      .prepareRewardInterstitialAd({
        adId: this.units.rewardedInterstitialId,
        isTesting: this.units.isTestUnits,
        npa: this.usesNpa(),
      })
      .then(() => {
        this.rewardInterstitialReady = true;
        return true;
      })
      .catch(() => {
        this.rewardInterstitialReady = false;
        return false;
      })
      .finally(() => {
        this.rewardInterstitialPreparing = null;
      });

    return this.rewardInterstitialPreparing;
  }

  isDisabled(): boolean {
    return this.disabled;
  }

  async hasAdblock(): Promise<boolean> {
    return false;
  }

  loadingStart(): void {}
  loadingStop(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  happytime(): void {}

  async showMidgameAd(): Promise<AdResult> {
    if (this.adsSuppressed || this.disabled || !this.client || this.hasAnyAdInFlight()) {
      return { rewarded: false, reason: 'skipped' };
    }

    if (!this.interstitialReady) {
      const prepared = await Promise.race<boolean>([
        this.preloadInterstitial(),
        new Promise<boolean>((r) => setTimeout(() => r(false), this.prepareWaitMs)),
      ]);
      if (!prepared) {
        return { rewarded: false, reason: 'error' };
      }
    }

    return new Promise((resolve) => {
      let settled = false;
      const settle = (res: AdResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.pendingInterstitial === settle) this.pendingInterstitial = null;
        this.adCallbacks.onAdEnded?.();
        resolve(res);
      };

      this.pendingInterstitial = settle;
      const timer = setTimeout(() => {
        this.interstitialReady = false;
        settle({ rewarded: false, reason: 'error' });
        void this.preloadInterstitial();
      }, this.adTimeoutMs);

      this.client!.showInterstitial().catch(() => {
        this.interstitialReady = false;
        settle({ rewarded: false, reason: 'error' });
        void this.preloadInterstitial();
      });
    });
  }

  async showRewardedAd(_placementId: string): Promise<AdResult> {
    if (this.disabled || !this.client) {
      return { rewarded: false, reason: 'error' };
    }
    if (this.hasAnyAdInFlight()) {
      return { rewarded: false, reason: 'skipped' };
    }

    if (!this.rewardedReady) {
      const prepared = await Promise.race<boolean>([
        this.preloadRewarded(),
        new Promise<boolean>((r) => setTimeout(() => r(false), this.prepareWaitMs)),
      ]);
      if (!prepared) {
        return { rewarded: false, reason: 'error' };
      }
    }

    this.currentRewardEarned = false;

    return new Promise((resolve) => {
      let settled = false;
      const settle = (res: AdResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.pendingRewarded === settle) this.pendingRewarded = null;
        this.adCallbacks.onAdEnded?.();
        resolve(res);
      };

      this.pendingRewarded = settle;
      const timer = setTimeout(() => {
        this.rewardedReady = false;
        this.currentRewardEarned = false;
        settle({ rewarded: false, reason: 'error' });
        void this.preloadRewarded();
      }, this.adTimeoutMs);

      this.client!.showRewardVideoAd()
        .then((reward) => {
          if (reward && typeof reward.amount === 'number' && reward.amount > 0) {
            this.currentRewardEarned = true;
          }
        })
        .catch(() => {
          this.rewardedReady = false;
          this.currentRewardEarned = false;
          settle({ rewarded: false, reason: 'error' });
          void this.preloadRewarded();
        });
    });
  }

  async showRewardedInterstitialAd(placementId: string): Promise<AdResult> {
    if (this.disabled || !this.client) {
      return { rewarded: false, reason: 'error' };
    }
    if (this.hasAnyAdInFlight()) {
      return { rewarded: false, reason: 'skipped' };
    }

    if (!this.rewardInterstitialReady) {
      const prepared = await Promise.race<boolean>([
        this.preloadRewardInterstitial(),
        new Promise<boolean>((r) => setTimeout(() => r(false), this.prepareWaitMs)),
      ]);
      if (!prepared) {
        // Fallback smoothly to regular Rewarded Video so user still gets their bonus
        return this.showRewardedAd(placementId);
      }
    }

    this.currentRewardInterstitialEarned = false;

    return new Promise((resolve) => {
      let settled = false;
      const settle = (res: AdResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.pendingRewardInterstitial === settle) this.pendingRewardInterstitial = null;
        this.adCallbacks.onAdEnded?.();
        resolve(res);
      };

      this.pendingRewardInterstitial = settle;
      const timer = setTimeout(() => {
        this.rewardInterstitialReady = false;
        this.currentRewardInterstitialEarned = false;
        settle({ rewarded: false, reason: 'error' });
        void this.preloadRewardInterstitial();
      }, this.adTimeoutMs);

      this.client!.showRewardInterstitialAd()
        .then((reward) => {
          if (reward && typeof reward.amount === 'number' && reward.amount > 0) {
            this.currentRewardInterstitialEarned = true;
          }
        })
        .catch(() => {
          this.rewardInterstitialReady = false;
          this.currentRewardInterstitialEarned = false;
          settle({ rewarded: false, reason: 'error' });
          void this.preloadRewardInterstitial();
        });
    });
  }

  requestBanner(_containerId: string, _size?: string): void {
    if (!this.client || this.disabled || this.adsSuppressed) return;
    if (this.bannerShown) {
      if (this.bannerPaused) {
        this.bannerPaused = false;
        this.setBannerReserveHeight(60);
        void this.client.resumeBanner().catch(() => {});
      }
      return;
    }
    this.bannerShown = true;
    this.bannerPaused = false;
    this.setBannerReserveHeight(60);
    this.client
      .showBanner({
        adId: this.units.bannerId,
        adSize: 'ADAPTIVE_BANNER' as never,
        position: 'BOTTOM_CENTER' as never,
        margin: 0,
        isTesting: this.units.isTestUnits,
        npa: this.usesNpa(),
      })
      .catch(() => {
        this.bannerShown = false;
        this.bannerPaused = false;
        this.setBannerReserveHeight(0);
      });
  }

  clearBanner(_containerId: string): void {
    this.clearAllBanners();
  }

  clearAllBanners(): void {
    if (!this.client) return;
    if (this.bannerShown && !this.bannerPaused) {
      this.bannerPaused = true;
      this.setBannerReserveHeight(0);
      void this.client.hideBanner().catch(() => {
        this.bannerShown = false;
        this.bannerPaused = false;
        void this.client?.removeBanner().catch(() => {});
      });
    }
  }

  async getUser(): Promise<{ username: string; avatarUrl?: string } | null> {
    const status = await PlayGamesService.getStatus();
    if (status.signedIn && status.playerName) {
      return { username: status.playerName };
    }
    return null;
  }

  async saveCloudData(json: string): Promise<void> {
    await saveNativePreference(LOCAL_SAVE_KEY, json);
    let desc = 'Ricochet Miner Cloud Save';
    let playedMs = 0;
    try {
      const parsed = JSON.parse(json) as { maxDepthMeters?: number; runsCompleted?: number };
      const depth = Math.floor(parsed.maxDepthMeters ?? 0);
      const runs = Math.floor(parsed.runsCompleted ?? 0);
      desc = `Best Depth ${depth}m · ${runs} Runs`;
      playedMs = runs * 45_000;
    } catch {
      // ignore metadata parse failure
    }
    await PlayGamesService.saveSnapshot(json, desc, playedMs);
  }

  async loadCloudData(): Promise<string | null> {
    const [prefRaw, pgsRaw] = await Promise.all([
      loadNativePreference(LOCAL_SAVE_KEY),
      Promise.race<string | null>([
        PlayGamesService.loadSnapshot(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
      ]),
    ]);
    if (!prefRaw && !pgsRaw) return null;
    if (!prefRaw) return pgsRaw;
    if (!pgsRaw) return prefRaw;
    const now = Date.now();
    const prefSave = parseAndMigrateSave(prefRaw, now);
    const pgsSave = parseAndMigrateSave(pgsRaw, now);
    return JSON.stringify(resolveSaveConflict(prefSave, pgsSave));
  }

  getLocale(): string {
    return typeof navigator !== 'undefined' ? navigator.language : 'en';
  }

  getDeviceType(): 'desktop' | 'mobile' | 'tablet' {
    if (typeof window === 'undefined') return 'mobile';
    return Math.min(window.innerWidth, window.innerHeight) >= 700 ? 'tablet' : 'mobile';
  }

  getServerTimeMs(): number {
    return Date.now();
  }
}
