import { describe, expect, it } from 'vitest';
import {
  SaveManager,
  createDefaultSave,
  parseAndMigrateSave,
  resolveSaveConflict,
} from '../src/sdk/SaveManager';

describe('SaveManager & Cloud Conflict Resolution', () => {
  it('recovers gracefully from corrupted JSON in localStorage', () => {
    const mem = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    mem.set('ricochet_miner_save_v1', '{broken-json!!!');
    const mgr = new SaveManager(fakeStorage);
    const loaded = mgr.loadLocal(5000);
    expect(loaded.version).toBe(1);
    expect(loaded.coins).toBe(0);
    expect(loaded.unlockedSkins).toContain('steel_sawblade');
  });

  it('migrates partial saves and fills missing fields', () => {
    const partial = JSON.stringify({ coins: 420, upgrades: { damage: 5 } });
    const migrated = parseAndMigrateSave(partial, 1000);
    expect(migrated.coins).toBe(420);
    expect(migrated.upgrades.damage).toBe(5);
    expect(migrated.upgrades.bounces).toBe(1);
  });

  it('resolves local vs cloud conflicts in favor of furthest progress', () => {
    const local = createDefaultSave(1000);
    local.totalCoinsEarned = 500;
    const cloud = createDefaultSave(900);
    cloud.totalCoinsEarned = 1200;

    const winner = resolveSaveConflict(local, cloud);
    expect(winner.totalCoinsEarned).toBe(1200);
  });

  it('resetProgress wipes all progress cleanly back to Run 1 defaults', () => {
    const mem = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    const mgr = new SaveManager(fakeStorage);
    const save = createDefaultSave(1000);
    save.coins = 50000;
    save.maxDepthMeters = 450;
    save.upgrades.damage = 12;
    save.unlockedSkins.push('void_reaper');
    mgr.saveLocal(save);

    const reset = mgr.resetProgress(2000);
    expect(reset.coins).toBe(0);
    expect(reset.maxDepthMeters).toBe(0);
    expect(reset.upgrades.damage).toBe(1);
    expect(reset.unlockedSkins).toEqual(['steel_sawblade']);

    const reloaded = mgr.loadLocal(3000);
    expect(reloaded.coins).toBe(0);
    expect(reloaded.maxDepthMeters).toBe(0);
  });

  it('preserves adsRemoved across local and cloud save conflicts regardless of coin lead', () => {
    const localPurchased = createDefaultSave(1000);
    localPurchased.totalCoinsEarned = 200;
    localPurchased.adsRemoved = true;

    const richerCloud = createDefaultSave(2000);
    richerCloud.totalCoinsEarned = 9000;
    richerCloud.adsRemoved = false;

    const mergedFromCloudWin = resolveSaveConflict(localPurchased, richerCloud);
    expect(mergedFromCloudWin.totalCoinsEarned).toBe(9000);
    expect(mergedFromCloudWin.adsRemoved).toBe(true);

    const richerLocal = createDefaultSave(2000);
    richerLocal.totalCoinsEarned = 12000;
    richerLocal.adsRemoved = false;

    const cloudPurchased = createDefaultSave(1500);
    cloudPurchased.totalCoinsEarned = 500;
    cloudPurchased.adsRemoved = true;

    const mergedFromLocalWin = resolveSaveConflict(richerLocal, cloudPurchased);
    expect(mergedFromLocalWin.totalCoinsEarned).toBe(12000);
    expect(mergedFromLocalWin.adsRemoved).toBe(true);
  });
});
