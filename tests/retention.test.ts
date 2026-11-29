import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/sdk/SaveManager';
import { RetentionSystem } from '../src/systems/RetentionSystem';

describe('RetentionSystem', () => {
  it('enforces Run 1 unlock, 10m minimum, 10h cap, and negative clock guard on Offline Idle Drill (v1.1)', () => {
    const retention = new RetentionSystem();
    const save = createDefaultSave(1000000);
    save.recentRunCoinsPerMin = 200;

    // Before the first completed run -> 0
    save.runsCompleted = 0;
    expect(retention.calculateOfflineEarnings(save, 1000000 + 3600000)).toBe(0);

    // After Run 1, < 10 mins -> 0
    save.runsCompleted = 1;
    expect(retention.calculateOfflineEarnings(save, 1000000 + 9 * 60000)).toBe(0);
    expect(retention.calculateOfflineEarnings(save, 1000000 + 11 * 60000)).toBeGreaterThan(0);

    // Negative clock tampering -> 0
    expect(retention.calculateOfflineEarnings(save, 500000)).toBe(0);

    // 10 hours vs 16 hours must cap identically at 10 hours (an overnight absence pays in full)
    const at10h = retention.calculateOfflineEarnings(save, 1000000 + 10 * 3600000);
    const at16h = retention.calculateOfflineEarnings(save, 1000000 + 16 * 3600000);
    expect(at10h).toBeGreaterThan(0);
    expect(at16h).toBe(at10h);
    expect(retention.getOfflineHaulEstimate(save)).toBe(at10h);
  });

  it('rotates 3 daily quests and awards Mega Chest after all 3 are claimed', () => {
    const retention = new RetentionSystem();
    const save = createDefaultSave(Date.UTC(2026, 5, 10));
    retention.refreshDailyQuestsIfNeeded(save, Date.UTC(2026, 5, 10));

    expect(save.dailyQuests.quests.length).toBe(3);
    expect(retention.canClaimMegaChest(save)).toBe(false);

    for (const q of save.dailyQuests.quests) {
      q.progress = q.target;
      expect(retention.claimQuest(save, q.id)).toBeGreaterThan(0);
    }

    expect(retention.canClaimMegaChest(save)).toBe(true);
    expect(retention.claimMegaChest(save)).toBe(true);
    expect(save.shards).toBe(5);
  });

  it('advances 7-day login streak cleanly across consecutive days', () => {
    const retention = new RetentionSystem();
    const day1 = Date.UTC(2026, 5, 10, 12, 0, 0);
    const day2 = Date.UTC(2026, 5, 11, 12, 0, 0);
    const save = createDefaultSave(day1);

    expect(retention.claimDailyLoginReward(save, day1)).toBe(true);
    expect(save.coins).toBe(300);
    expect(retention.claimDailyLoginReward(save, day1)).toBe(false);

    expect(retention.claimDailyLoginReward(save, day2)).toBe(true);
    expect(save.loginStreak.day).toBe(2);
    expect(save.upgrades.damage).toBe(2);
  });
});
