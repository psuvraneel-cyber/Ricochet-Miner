import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AD_CONFIG,
  GOOGLE_TEST_ANDROID_AD_UNITS,
  PRODUCTION_ANDROID_AD_UNITS,
  getMidgameCooldownS,
  getMidgameGracePeriodS,
  resolveAndroidAdUnits,
} from '../src/config/adConfig';
import { PlatformSDKManager } from '../src/sdk/PlatformSDK';
import { AdMobAdapter, type AdMobClient } from '../src/sdk/adapters/AdMobAdapter';
import { BillingService } from '../src/native/BillingService';
import { PlayGamesService } from '../src/native/PlayGamesService';
import { MonetizationSystem } from '../src/systems/MonetizationSystem';

type ListenerMap = Map<string, Array<(arg?: unknown) => void>>;

function createFakeAdMobClient(opts: {
  consentStatus?: 'NOT_REQUIRED' | 'REQUIRED' | 'OBTAINED';
  consentFormAvailable?: boolean;
  rewardMode?: 'complete' | 'early-dismiss' | 'fail-show' | 'fail-prepare' | 'hang';
  rewardInterstitialMode?: 'complete' | 'early-dismiss' | 'fail-prepare';
  interstitialMode?: 'complete' | 'fail-show';
} = {}) {
  const listeners: ListenerMap = new Map();
  const calls: string[] = [];

  const emit = (event: string, arg?: unknown) => {
    for (const cb of listeners.get(event) ?? []) {
      cb(arg);
    }
  };

  const client: AdMobClient = {
    async initialize(initOpts) {
      calls.push(`initialize:test=${Boolean(initOpts?.initializeForTesting)}`);
    },
    async requestConsentInfo() {
      calls.push('requestConsentInfo');
      return {
        status: (opts.consentStatus ?? 'NOT_REQUIRED') as never,
        isConsentFormAvailable: opts.consentFormAvailable ?? false,
      };
    },
    async showConsentForm() {
      calls.push('showConsentForm');
      return {
        status: 'OBTAINED' as never,
        isConsentFormAvailable: true,
      };
    },
    async resetConsentInfo() {
      calls.push('resetConsentInfo');
    },
    async prepareInterstitial(adOpts) {
      calls.push(`prepareInterstitial:${adOpts.adId}:npa=${Boolean(adOpts.npa)}`);
      emit('interstitialAdLoaded', { adUnitId: adOpts.adId });
      return { adUnitId: adOpts.adId };
    },
    async showInterstitial() {
      calls.push('showInterstitial');
      if (opts.interstitialMode === 'fail-show') {
        emit('interstitialAdFailedToShow', { code: 1, message: 'no fill' });
        return;
      }
      emit('interstitialAdShowed');
      emit('interstitialAdDismissed');
    },
    async prepareRewardVideoAd(adOpts) {
      calls.push(`prepareRewardVideoAd:${adOpts.adId}:npa=${Boolean(adOpts.npa)}`);
      if (opts.rewardMode === 'fail-prepare') {
        throw new Error('no inventory');
      }
      emit('onRewardedVideoAdLoaded', { adUnitId: adOpts.adId });
      return { adUnitId: adOpts.adId };
    },
    async showRewardVideoAd() {
      calls.push('showRewardVideoAd');
      if (opts.rewardMode === 'hang') return { type: 'coins', amount: 1 };
      if (opts.rewardMode === 'fail-show') {
        emit('onRewardedVideoAdFailedToShow', { code: 3, message: 'failed' });
        return { type: 'coins', amount: 1 };
      }
      emit('onRewardedVideoAdShowed');
      if (opts.rewardMode !== 'early-dismiss') {
        emit('onRewardedVideoAdReward', { type: 'coins', amount: 1 });
      }
      emit('onRewardedVideoAdDismissed');
      return { type: 'coins', amount: 1 };
    },
    async prepareRewardInterstitialAd(adOpts) {
      calls.push(`prepareRewardInterstitialAd:${adOpts.adId}:npa=${Boolean(adOpts.npa)}`);
      if (opts.rewardInterstitialMode === 'fail-prepare') {
        throw new Error('no reward-interstitial inventory');
      }
      emit('onRewardedInterstitialAdLoaded', { adUnitId: adOpts.adId });
      return { adUnitId: adOpts.adId };
    },
    async showRewardInterstitialAd() {
      calls.push('showRewardInterstitialAd');
      emit('onRewardedInterstitialAdShowed');
      if (opts.rewardInterstitialMode !== 'early-dismiss') {
        emit('onRewardedInterstitialAdReward', { type: 'coins', amount: 1 });
      }
      emit('onRewardedInterstitialAdDismissed');
      return { type: 'coins', amount: 1 };
    },
    async showBanner(bannerOpts) {
      calls.push(`showBanner:${bannerOpts.adId}:npa=${Boolean(bannerOpts.npa)}`);
      emit('bannerAdSizeChanged', { width: 360, height: 60 });
    },
    async hideBanner() {
      calls.push('hideBanner');
    },
    async resumeBanner() {
      calls.push('resumeBanner');
    },
    async removeBanner() {
      calls.push('removeBanner');
    },
    async addListener(eventName: unknown, cb: unknown) {
      const key = String(eventName);
      if (!listeners.has(key)) listeners.set(key, []);
      listeners.get(key)!.push(cb as (arg?: unknown) => void);
      return { remove: async () => {} };
    },
  };

  return { client, calls, emit };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Android AdMob Adapter & Mobile Pacing', () => {
  it('initializes with UMP consent and preloads interstitial + rewarded video', async () => {
    const { client, calls } = createFakeAdMobClient({
      consentStatus: 'REQUIRED',
      consentFormAvailable: true,
    });
    const adapter = new AdMobAdapter({
      loadClient: async () => client,
      units: {
        bannerId: GOOGLE_TEST_ANDROID_AD_UNITS.bannerId,
        interstitialId: GOOGLE_TEST_ANDROID_AD_UNITS.interstitialId,
        rewardedId: GOOGLE_TEST_ANDROID_AD_UNITS.rewardedId,
        rewardedInterstitialId: GOOGLE_TEST_ANDROID_AD_UNITS.rewardedInterstitialId,
        isTestUnits: true,
        testingDevices: [],
      },
    });

    await adapter.init();
    expect(adapter.isDisabled()).toBe(false);
    expect(adapter.hasPrivacyOptions()).toBe(true);
    expect(calls).toContain('initialize:test=true');
    expect(calls).toContain('requestConsentInfo');
    expect(calls).toContain('showConsentForm');
    expect(calls.some((c) => c.startsWith('prepareInterstitial:'))).toBe(true);
    expect(calls.some((c) => c.startsWith('prepareRewardVideoAd:'))).toBe(true);
    expect(calls.some((c) => c.startsWith('prepareRewardInterstitialAd:'))).toBe(true);
  });

  it('grants reward only when Rewarded event fires, and treats early dismiss as skipped', async () => {
    const completeMock = createFakeAdMobClient({ rewardMode: 'complete' });
    const completeAdapter = new AdMobAdapter({ loadClient: async () => completeMock.client });
    await completeAdapter.init();
    const okRes = await completeAdapter.showRewardedAd('rv_double_run');
    expect(okRes).toEqual({ rewarded: true, reason: 'finished' });

    const skippedMock = createFakeAdMobClient({ rewardMode: 'early-dismiss' });
    const skippedAdapter = new AdMobAdapter({ loadClient: async () => skippedMock.client });
    await skippedAdapter.init();
    const skipRes = await skippedAdapter.showRewardedAd('rv_double_run');
    expect(skipRes).toEqual({ rewarded: false, reason: 'skipped' });
  });

  it('keeps transient Android rewarded no-fill from permanently disabling ads for the session', async () => {
    const { client } = createFakeAdMobClient({ rewardMode: 'fail-prepare' });
    const adapter = new AdMobAdapter({
      loadClient: async () => client,
      prepareWaitMs: 50,
    });
    const sdk = new PlatformSDKManager(adapter);
    await sdk.init();
    const failRes = await sdk.showRewardedAd('rv_free_upgrade');
    expect(failRes).toEqual({ rewarded: false, reason: 'error' });
    expect(sdk.canShowRewardedAds()).toBe(true);
  });

  it('releases the game on ad show timeout instead of hanging indefinitely', async () => {
    vi.useFakeTimers();
    const { client } = createFakeAdMobClient({ rewardMode: 'hang' });
    const adapter = new AdMobAdapter({
      loadClient: async () => client,
      adTimeoutMs: 5000,
    });
    await adapter.init();

    let endedCount = 0;
    adapter.setAdCallbacks({ onAdEnded: () => endedCount++ });
    const pending = adapter.showRewardedAd('rv_offline_double');
    await vi.advanceTimersByTimeAsync(5100);
    await expect(pending).resolves.toEqual({ rewarded: false, reason: 'error' });
    expect(endedCount).toBe(1);
  });

  it('reserves non-overlapping banner height and respects adsSuppressed state', async () => {
    const { client, calls } = createFakeAdMobClient();
    const heights: number[] = [];
    const adapter = new AdMobAdapter({
      loadClient: async () => client,
      onBannerHeightChange: (h) => heights.push(h),
    });
    await adapter.init();

    adapter.requestBanner('android-bottom-dock');
    await Promise.resolve();
    expect(heights[heights.length - 1]).toBe(60);

    adapter.setAdsSuppressed(true);
    expect(heights[heights.length - 1]).toBe(0);
    expect(calls).toContain('hideBanner');

    const suppressedMidgame = await adapter.showMidgameAd();
    expect(suppressedMidgame).toEqual({ rewarded: false, reason: 'skipped' });

    // Optional rewarded video offers stay active even after remove_ads suppresses banner/interstitials
    const rewardedOffer = await adapter.showRewardedAd('shop_free_shards');
    expect(rewardedOffer).toEqual({ rewarded: true, reason: 'finished' });
  });

  it('uses 180s Android midgame grace/cooldown and exposes safe non-native fallbacks for Billing and Play Games', async () => {
    expect(AD_CONFIG.ANDROID_MIDGAME_GRACE_PERIOD_S).toBe(180);
    expect(AD_CONFIG.ANDROID_MIDGAME_COOLDOWN_S).toBe(180);

    await expect(BillingService.getRemoveAdsInfo()).resolves.toMatchObject({
      available: false,
      owned: false,
      checked: false,
      priceString: '$1.99',
    });
    await expect(BillingService.purchaseRemoveAds()).resolves.toMatchObject({
      purchased: false,
    });
    await expect(BillingService.restoreRemoveAds()).resolves.toMatchObject({
      owned: false,
      checked: false,
    });

    await expect(PlayGamesService.getStatus()).resolves.toEqual({
      available: false,
      configured: false,
      signedIn: false,
    });
    await expect(PlayGamesService.loadSnapshot()).resolves.toBeNull();
    await expect(PlayGamesService.saveSnapshot('{}', 'test')).resolves.toBe(false);
  });

  it('applies tighter interstitial pacing on Android while keeping web pacing untouched', () => {
    expect(getMidgameGracePeriodS('crazygames')).toBe(AD_CONFIG.MIDGAME_GRACE_PERIOD_S);
    expect(getMidgameCooldownS('crazygames')).toBe(AD_CONFIG.MIDGAME_COOLDOWN_S);
    expect(getMidgameGracePeriodS('android')).toBe(AD_CONFIG.ANDROID_MIDGAME_GRACE_PERIOD_S);
    expect(getMidgameCooldownS('android')).toBe(AD_CONFIG.ANDROID_MIDGAME_COOLDOWN_S);

    const mobileMon = new MonetizationSystem('android');
    mobileMon.updateSessionTime(150);
    expect(mobileMon.canShowMidgameAd()).toBe(false);
    mobileMon.updateSessionTime(40);
    expect(mobileMon.canShowMidgameAd()).toBe(true);

    expect(mobileMon.canOfferFreeShards(2)).toBe(true);
    mobileMon.markFreeShardsOffered(2);
    expect(mobileMon.canOfferFreeShards(3)).toBe(false);
    expect(mobileMon.canOfferFreeShards(5)).toBe(true);
  });

  it('handles rewarded interstitial reward, early dismiss, and fallback to standard rewarded video', async () => {
    const completeMock = createFakeAdMobClient({ rewardInterstitialMode: 'complete' });
    const completeAdapter = new AdMobAdapter({ loadClient: async () => completeMock.client });
    await completeAdapter.init();
    await expect(completeAdapter.showRewardedInterstitialAd('rv_biome_bonus')).resolves.toEqual({
      rewarded: true,
      reason: 'finished',
    });

    const fallbackMock = createFakeAdMobClient({
      rewardInterstitialMode: 'fail-prepare',
      rewardMode: 'complete',
    });
    const fallbackAdapter = new AdMobAdapter({
      loadClient: async () => fallbackMock.client,
      prepareWaitMs: 30,
    });
    await fallbackAdapter.init();
    await expect(fallbackAdapter.showRewardedInterstitialAd('rv_biome_bonus')).resolves.toEqual({
      rewarded: true,
      reason: 'finished',
    });
    expect(fallbackMock.calls).toContain('showRewardVideoAd');
  });

  it('resolves live production AdMob IDs in production mode and test IDs when VITE_ADMOB_USE_TEST_UNITS=true', () => {
    vi.stubEnv('VITE_ADMOB_USE_TEST_UNITS', 'true');
    expect(resolveAndroidAdUnits()).toMatchObject({
      bannerId: GOOGLE_TEST_ANDROID_AD_UNITS.bannerId,
      interstitialId: GOOGLE_TEST_ANDROID_AD_UNITS.interstitialId,
      rewardedId: GOOGLE_TEST_ANDROID_AD_UNITS.rewardedId,
      rewardedInterstitialId: GOOGLE_TEST_ANDROID_AD_UNITS.rewardedInterstitialId,
      isTestUnits: true,
    });

    vi.stubEnv('VITE_ADMOB_USE_TEST_UNITS', 'false');
    expect(resolveAndroidAdUnits()).toMatchObject({
      bannerId: PRODUCTION_ANDROID_AD_UNITS.bannerId,
      interstitialId: PRODUCTION_ANDROID_AD_UNITS.interstitialId,
      rewardedId: PRODUCTION_ANDROID_AD_UNITS.rewardedId,
      rewardedInterstitialId: PRODUCTION_ANDROID_AD_UNITS.rewardedInterstitialId,
      isTestUnits: false,
    });
    vi.unstubAllEnvs();
  });
});
