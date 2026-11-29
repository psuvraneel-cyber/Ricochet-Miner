import { describe, expect, it, vi } from 'vitest';
import { RETENTION_CONFIG, SKINS } from '../src/config/gameConfig';
import { PlatformSDKManager, type IPortalAdapter } from '../src/sdk/PlatformSDK';
import { createDefaultSave, resolveSaveConflict } from '../src/sdk/SaveManager';
import { RetentionSystem, formatCountdown, msUntilNextUtcDay } from '../src/systems/RetentionSystem';
import { SkinSystem } from '../src/systems/SkinSystem';
import type { BlockEntity } from '../src/world/Entities';
import { ShaftGenerator } from '../src/world/ShaftGenerator';

function lateAdapter(calls: string[], resolveInit: { fn: (() => void) | null }): IPortalAdapter {
  return {
    name: 'late',
    supportsBanners: false,
    hideFullscreenButton: false,
    init: () => new Promise<void>((resolve) => {
      resolveInit.fn = resolve;
    }),
    loadingStart: () => calls.push('loadingStart'),
    loadingStop: () => calls.push('loadingStop'),
    gameplayStart: () => calls.push('gameplayStart'),
    gameplayStop: () => calls.push('gameplayStop'),
    happytime: () => {},
    showMidgameAd: async () => ({ rewarded: true }),
    showRewardedAd: async () => ({ rewarded: true }),
    requestBanner: () => {},
    clearBanner: () => {},
    saveCloudData: async () => {
      calls.push('saveCloud');
    },
    loadCloudData: async () => null,
    getLocale: () => 'en',
    getDeviceType: () => 'mobile',
    getServerTimeMs: () => 0,
  };
}

describe('v1.1 Tier 3 — save sync hardening', () => {
  it('breaks equal-earnings ties by biome progress, then depth, then recency', () => {
    const a = createDefaultSave(1);
    const b = createDefaultSave(1);
    a.totalCoinsEarned = b.totalCoinsEarned = 500;
    a.saveTimestamp = 10;
    b.saveTimestamp = 5;
    b.unlockedBiomeIndex = 1;
    expect(resolveSaveConflict(a, b)).toBe(b); // further biome wins despite being older
    b.unlockedBiomeIndex = 0;
    b.maxDepthMeters = 90;
    a.maxDepthMeters = 40;
    expect(resolveSaveConflict(a, b)).toBe(b);
    b.maxDepthMeters = 40;
    expect(resolveSaveConflict(a, b)).toBe(a); // newest wins only when progress is equal
  });

  it('recovers from the offline fallback when the portal SDK finishes after the timeout', async () => {
    vi.useFakeTimers();
    try {
      const calls: string[] = [];
      const pending: { fn: (() => void) | null } = { fn: null };
      const sdk = new PlatformSDKManager(lateAdapter(calls, pending));
      let lateReady = 0;
      sdk.onLateReady(() => lateReady++);

      const init = sdk.init();
      await vi.advanceTimersByTimeAsync(3100);
      await init;
      expect(sdk.isOfflineFallback).toBe(true);
      sdk.gameplayStart(); // player starts playing while offline: not forwarded yet
      expect(calls).not.toContain('gameplayStart');

      pending.fn!(); // SDK finally initialises
      await vi.advanceTimersByTimeAsync(10);
      expect(sdk.isOfflineFallback).toBe(false);
      expect(lateReady).toBe(1);
      expect(calls).toContain('gameplayStart'); // missed lifecycle reported
      await sdk.saveCloudData('{}');
      expect(calls).toContain('saveCloud'); // cloud sync works again
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('v1.1 Tier 3 — daily hooks', () => {
  it('Day 2 now grants +1 Damage Level AND 500 coins', () => {
    const r = new RetentionSystem();
    const d1 = Date.UTC(2026, 10, 1, 12);
    const d2 = Date.UTC(2026, 10, 2, 12);
    const save = createDefaultSave(d1);
    r.claimDailyLoginReward(save, d1);
    const coins = save.coins;
    expect(r.claimDailyLoginReward(save, d2)).toBe(true);
    expect(save.upgrades.damage).toBe(2);
    expect(save.coins - coins).toBe(500);
  });

  it("previews tomorrow's reward and wraps Day 7 back to Day 1", () => {
    const r = new RetentionSystem();
    const save = createDefaultSave(1);
    save.loginStreak.day = 1;
    expect(r.getTomorrowLoginReward(save)).toEqual({ day: 2, labelKey: 'reward_day2_bundle' });
    save.loginStreak.day = 7;
    expect(r.getTomorrowLoginReward(save).day).toBe(1);
  });

  it('counts down to the next UTC midnight', () => {
    const t = Date.UTC(2026, 10, 29, 23, 59, 30);
    expect(msUntilNextUtcDay(t)).toBe(30_000);
    expect(formatCountdown(msUntilNextUtcDay(Date.UTC(2026, 10, 29, 16, 47, 16)))).toBe('07:12:44');
  });
});

describe('v1.1 Tier 3 — offline haul inflation guard', () => {
  it('caps an offline haul at half of lifetime earnings (min 300)', () => {
    const r = new RetentionSystem();
    const t0 = 1_000_000;
    const save = createDefaultSave(t0);
    save.runsCompleted = 3;
    save.recentRunCoinsPerMin = 300; // optimistic rate from short early runs
    save.totalCoinsEarned = 2500;
    save.lastActiveTimestamp = t0;
    expect(r.calculateOfflineEarnings(save, t0 + 8 * 3600_000)).toBe(1250);
    expect(r.getOfflineHaulEstimate(save)).toBe(1250);
    save.totalCoinsEarned = 100;
    expect(r.calculateOfflineEarnings(save, t0 + 8 * 3600_000)).toBe(300);
    save.totalCoinsEarned = 10_000_000; // veterans are bound by the time-based rate instead
    expect(r.calculateOfflineEarnings(save, t0 + 8 * 3600_000)).toBe(Math.floor(8 * 60 * 300 * 0.15));
  });
});

describe('v1.1 Tier 3 — Daily Gold Rush', () => {
  it('is available once per UTC day after the first run', () => {
    const r = new RetentionSystem();
    const day = Date.UTC(2026, 10, 29, 10);
    const save = createDefaultSave(day);
    expect(r.isGoldRushAvailable(save, day)).toBe(false); // FTUE player
    save.runsCompleted = 1;
    expect(r.isGoldRushAvailable(save, day)).toBe(true);
    r.markGoldRushPlayed(save, day);
    expect(r.isGoldRushAvailable(save, day + 3600_000)).toBe(false);
    expect(r.isGoldRushAvailable(save, Date.UTC(2026, 10, 30, 0, 1))).toBe(true);
  });

  it('uses the same ore-rich shaft for everyone on a given day', () => {
    const r = new RetentionSystem();
    const d = Date.UTC(2026, 10, 29, 8);
    expect(r.goldRushSeed(d)).toBe(r.goldRushSeed(d + 5 * 3600_000));
    expect(r.goldRushSeed(d)).not.toBe(r.goldRushSeed(Date.UTC(2026, 10, 30, 8)));

    const ores = (oreBoost: number) => {
      const gen = new ShaftGenerator({
        baseRowOffset: 0,
        luckLevel: 1,
        bossGateHpByBiome: {},
        unlockedBiomeIndex: 0,
        seed: r.goldRushSeed(d),
        ftueCluster: false,
        oreBoost,
      });
      const e: BlockEntity[] = [];
      gen.ensureChunksUpToRow(48, e);
      return e.filter((b) => b.kind === 'ore').length;
    };
    expect(ores(RETENTION_CONFIG.GOLD_RUSH_ORE_BOOST)).toBeGreaterThan(ores(0) * 1.5);
  });
});

describe('v1.1 Tier 3 — collection pull', () => {
  const skins = new SkinSystem();
  const save = createDefaultSave(1);
  save.maxDepthMeters = 75;
  save.coins = 200;
  save.stats.maxBounceCombo = 10;
  const byId = (id: string) => SKINS.find((s) => s.id === id)!;

  it('shows depth progress for biome-milestone blades', () => {
    expect(skins.getUnlockProgress(save, byId('emerald_buzzsaw'))).toMatchObject({ current: 75, target: 150, unit: 'm' });
  });

  it('shows stat progress for mastery blades and coin progress for shop blades', () => {
    expect(skins.getUnlockProgress(save, byId('tesla_rotor'))).toMatchObject({ current: 10, target: 40, unit: 'stat' });
    expect(skins.getUnlockProgress(save, byId('copper_gear'))?.progress).toBeCloseTo(200 / 450, 5);
  });

  it('returns nothing for blades already owned', () => {
    expect(skins.getUnlockProgress(save, byId('steel_sawblade'))).toBeNull();
  });
});
