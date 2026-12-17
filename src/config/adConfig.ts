export type RewardedPlacementId =
  | 'rv_double_run'
  | 'rv_extra_launch'
  | 'rv_free_upgrade'
  | 'rv_overdrive_trial'
  | 'rv_offline_double'
  | 'rv_skin_progress'
  | 'rv_relic_reroll'
  | 'rv_free_shards'
  | 'rv_biome_bonus';

export const AD_CONFIG = {
  /**
   * First interstitial no earlier than 8 min into the session on web portals. CrazyGames' next
   * desktop playtime score starts at 5m30s; an ad at 5:00 interrupted players right before that threshold.
   */
  MIDGAME_GRACE_PERIOD_S: 480,
  MIDGAME_COOLDOWN_S: 240,
  /** Mobile Android sessions are shorter: start interstitial eligibility at 180s and cooldown 180s. */
  ANDROID_MIDGAME_GRACE_PERIOD_S: 180,
  ANDROID_MIDGAME_COOLDOWN_S: 180,
  /** Never interrupt right after a short run (keeps interstitials off the early loop). */
  MIDGAME_MIN_RUN_S: 20,
  PRE_AD_CUE_S: 0.4,
  RV_DOUBLE_RUN_RATIO: 1.2,
  RV_DOUBLE_RUN_COOLDOWN_RUNS: 2,
  /** Offer extra launch whenever Boss Gate core reaches <= 35% HP to maximize high-intent opt-ins. */
  RV_EXTRA_LAUNCH_HP_THRESHOLD: 0.35,
  RV_FREE_UPGRADE_MIN_GAP: 0.1,
  RV_FREE_UPGRADE_MAX_GAP: 0.35,
  RV_FREE_UPGRADE_COOLDOWN_RUNS: 4,
  RV_OVERDRIVE_COOLDOWN_RUNS: 6,
  RV_FREE_SHARDS_AMOUNT: 2,
  RV_FREE_SHARDS_COOLDOWN_RUNS: 3,
} as const;

/** Live Google AdMob IDs registered for Ricochet Miner (Android). */
export const PRODUCTION_ANDROID_AD_UNITS = {
  appId: 'ca-app-pub-4491880979711157~3601264156',
  bannerId: 'ca-app-pub-4491880979711157/8632284894',
  interstitialId: 'ca-app-pub-4491880979711157/6006121554',
  rewardedId: 'ca-app-pub-4491880979711157/9286891018',
  rewardedInterstitialId: 'ca-app-pub-4491880979711157/8470447450',
} as const;

/**
 * Google Mobile Ads official Android test Ad Unit IDs (automatically active in debug / test APK builds).
 * Never click live ads on your own test devices.
 */
export const GOOGLE_TEST_ANDROID_AD_UNITS = {
  appId: 'ca-app-pub-3940256099942544~3347511713',
  bannerId: 'ca-app-pub-3940256099942544/6300978111',
  interstitialId: 'ca-app-pub-3940256099942544/1033173712',
  rewardedId: 'ca-app-pub-3940256099942544/5224354917',
  rewardedInterstitialId: 'ca-app-pub-3940256099942544/5354046379',
} as const;

export interface AndroidAdUnitConfig {
  bannerId: string;
  interstitialId: string;
  rewardedId: string;
  rewardedInterstitialId: string;
  isTestUnits: boolean;
  testingDevices: string[];
}

export function resolveAndroidAdUnits(): AndroidAdUnitConfig {
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : undefined;
  const forceTest =
    (typeof __DEV_MODE__ !== 'undefined' && __DEV_MODE__) ||
    env?.VITE_ADMOB_USE_TEST_UNITS === 'true';

  const devicesRaw = env?.VITE_ADMOB_TEST_DEVICES?.trim() ?? '';
  const testingDevices = devicesRaw
    ? devicesRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  if (forceTest) {
    return {
      bannerId: GOOGLE_TEST_ANDROID_AD_UNITS.bannerId,
      interstitialId: GOOGLE_TEST_ANDROID_AD_UNITS.interstitialId,
      rewardedId: GOOGLE_TEST_ANDROID_AD_UNITS.rewardedId,
      rewardedInterstitialId: GOOGLE_TEST_ANDROID_AD_UNITS.rewardedInterstitialId,
      isTestUnits: true,
      testingDevices,
    };
  }

  return {
    bannerId: env?.VITE_ADMOB_BANNER_ID?.trim() || PRODUCTION_ANDROID_AD_UNITS.bannerId,
    interstitialId:
      env?.VITE_ADMOB_INTERSTITIAL_ID?.trim() || PRODUCTION_ANDROID_AD_UNITS.interstitialId,
    rewardedId: env?.VITE_ADMOB_REWARDED_ID?.trim() || PRODUCTION_ANDROID_AD_UNITS.rewardedId,
    rewardedInterstitialId:
      env?.VITE_ADMOB_REWARDED_INTERSTITIAL_ID?.trim() ||
      PRODUCTION_ANDROID_AD_UNITS.rewardedInterstitialId,
    isTestUnits: false,
    testingDevices,
  };
}

export function getMidgameGracePeriodS(platform?: string): number {
  const resolved = platform ?? (typeof __PLATFORM__ !== 'undefined' ? __PLATFORM__ : 'mock');
  return resolved === 'android' ? AD_CONFIG.ANDROID_MIDGAME_GRACE_PERIOD_S : AD_CONFIG.MIDGAME_GRACE_PERIOD_S;
}

export function getMidgameCooldownS(platform?: string): number {
  const resolved = platform ?? (typeof __PLATFORM__ !== 'undefined' ? __PLATFORM__ : 'mock');
  return resolved === 'android' ? AD_CONFIG.ANDROID_MIDGAME_COOLDOWN_S : AD_CONFIG.MIDGAME_COOLDOWN_S;
}
