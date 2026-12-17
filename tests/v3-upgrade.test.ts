import { describe, expect, it } from 'vitest';
import { PHYSICS_CONFIG, SKINS } from '../src/config/gameConfig';
import { TRANSLATIONS, type SupportedLocale, type TranslationKey } from '../src/i18n/translations';
import { PhysicsEngine } from '../src/physics/PhysicsEngine';
import { FloatingTextPool } from '../src/rendering/FloatingTextPool';
import { JuiceSystem } from '../src/rendering/JuiceSystem';
import { createDefaultSave, parseAndMigrateSave } from '../src/sdk/SaveManager';
import { ArtifactSystem, getArtifactSynergy } from '../src/systems/ArtifactSystem';
import { computeRigBuildSummary } from '../src/systems/BuildSummary';
import { EconomySystem } from '../src/systems/EconomySystem';
import { FirstSessionDirector } from '../src/systems/FirstSession';
import { pickQuickUpgrades } from '../src/systems/QuickUpgrades';
import { SkinSystem } from '../src/systems/SkinSystem';
import type { BlockEntity } from '../src/world/Entities';

function makeBlock(
  id: number,
  kind: BlockEntity['kind'],
  col: number,
  row: number,
  hp: number
): BlockEntity {
  const tile = PHYSICS_CONFIG.TILE_SIZE;
  return {
    id,
    kind,
    col,
    row,
    colSpan: 1,
    x: col * tile + 2,
    y: row * tile + 2,
    width: tile - 4,
    height: tile - 4,
    radius: 0,
    hp,
    maxHp: hp,
    depthMeters: row * PHYSICS_CONFIG.METERS_PER_ROW,
    biomeIndex: 0,
    hitFlashTimer: 0,
    alive: true,
  };
}

describe('V3 Flagship Upgrade Suite', () => {
  it('supports spending Shards to unlock & equip locked skins', () => {
    const skins = new SkinSystem();
    const save = createDefaultSave();
    save.shards = 20;

    expect(skins.unlockWithShards(save, 'steel_sawblade')).toBe(false);
    const copper = SKINS.find((s) => s.id === 'copper_gear')!;
    const cost = skins.getShardUnlockCost(copper);
    expect(cost).toBe(8);
    expect(skins.canUnlockWithShards(save, 'copper_gear')).toBe(true);

    expect(skins.unlockWithShards(save, 'copper_gear')).toBe(true);
    expect(save.shards).toBe(12);
    expect(save.unlockedSkins).toContain('copper_gear');
    expect(save.equippedSkin).toBe('copper_gear');

    const voidReaper = SKINS.find((s) => s.id === 'void_reaper')!;
    expect(skins.getShardUnlockCost(voidReaper)).toBe(15);
    expect(skins.unlockWithShards(save, 'void_reaper')).toBe(false);
  });

  it('rerolls Relic drafts excluding previously offered IDs and tracks synergy counts', () => {
    const artifacts = new ArtifactSystem();
    artifacts.addArtifact('volatile_gold');
    artifacts.addArtifact('overclock_surge');
    const counts = artifacts.getActiveSynergyCounts();
    expect(counts.explosive).toBe(2);
    expect(getArtifactSynergy('volatile_gold')).toBe('explosive');
    expect(getArtifactSynergy('kinetic_ramp')).toBe('ricochet');

    const first = artifacts.rollDraftChoicesExcluding(3);
    expect(first).toHaveLength(3);
    const second = artifacts.rollDraftChoicesExcluding(
      3,
      first.map((a) => a.id),
      () => 0.42
    );
    expect(second).toHaveLength(3);
    const overlap = second.filter((b) => first.some((a) => a.id === b.id));
    expect(overlap.length).toBe(0);
  });

  it('unlocks full rig pacing early upon reaching Biome 2 or 6 completed runs', () => {
    const fs = new FirstSessionDirector(0);
    expect(fs.isFocus(60)).toBe(true);
    expect(fs.isFocusForRun(60, 1, 0)).toBe(true);
    expect(fs.isFocusForRun(60, 5, 1)).toBe(false);
    expect(fs.isFocusForRun(60, 6, 0)).toBe(false);
  });

  it('computes accurate Rig Build Summary and quick upgrade stat tags', () => {
    const save = createDefaultSave();
    save.coins = 500;
    save.upgrades.damage = 4;
    save.upgrades.multiorb = 3;
    save.upgrades.bounces = 2;
    save.equippedSkin = 'copper_gear';
    const artifacts = new ArtifactSystem();
    artifacts.addArtifact('precision_lens');
    const skins = new SkinSystem();
    const skin = skins.getEquippedSkin(save);

    const summary = computeRigBuildSummary(save, artifacts, skin);
    expect(summary.blades).toBe(3);
    expect(summary.bounces).toBe(12);
    expect(summary.critPct).toBe(20);
    expect(summary.coinMult).toBeCloseTo(1.2, 1);

    const chips = pickQuickUpgrades(save, new EconomySystem(), 3);
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.every((c) => c.statTag.length > 0)).toBe(true);
  });

  it('predicts wall bank shots, TNT blast chains, and triggers Mag-Pulse Slamsurge', () => {
    let slamCallbackCalls = 0;
    const physics = new PhysicsEngine({
      onMagPulseSlam: () => {
        slamCallbackCalls++;
      },
    });

    const bankBlocks = [makeBlock(1, 'strata', 4, 8, 25)];
    const bankPreview = physics.computeTrajectoryPreview(
      PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
      80,
      Math.PI - 0.35, // steep left-wall bank angle
      14,
      bankBlocks,
      2
    );
    expect(bankPreview.firstBounceIsWall).toBe(true);

    const tntCenter = makeBlock(10, 'tnt', 4, 4, 10);
    const neighbor1 = makeBlock(11, 'ore', 3, 4, 10);
    const neighbor2 = makeBlock(12, 'tnt', 5, 4, 10);
    const neighbor3 = makeBlock(13, 'strata', 6, 4, 10);
    const tntPreview = physics.computeTrajectoryPreview(
      PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
      80,
      Math.PI * 0.5,
      14,
      [tntCenter, neighbor1, neighbor2, neighbor3],
      2
    );
    expect(tntPreview.impactBlockId).toBe(10);
    expect(tntPreview.predictedBlastIds).toContain(11);
    expect(tntPreview.predictedBlastIds).toContain(12);
    expect(tntPreview.predictedBlastIds).toContain(13);

    const orb = physics.createOrb(270, 200, Math.PI * 0.5, 14, 10, 20);
    physics.triggerMagPulseSlam(
      [orb],
      [tntCenter],
      [],
      1,
      1,
      0,
      0,
      {},
      { x: 270, y: 260 }
    );
    expect(slamCallbackCalls).toBe(1);
    expect(orb.slamSurgeTimer).toBeCloseTo(0.75, 1);
  });

  it('coalesces nearby numeric floating coin popups and enforces motion preferences', () => {
    const floatPool = new FloatingTextPool();
    floatPool.spawn(120, 200, '+5', '#fbbf24', 1);
    floatPool.spawn(130, 205, '+7', '#fbbf24', 1);
    const poolInternal = (floatPool as unknown as { pool: Array<{ active: boolean; text: string }> }).pool;
    const active = poolInternal.filter((p) => p.active);
    expect(active).toHaveLength(1);
    expect(active[0].text).toBe('+12');

    const juice = new JuiceSystem();
    juice.setMotionPrefs(false, true);
    juice.triggerShake(8);
    juice.triggerZoomPunch(0.08);
    juice.update(0.016);
    expect(juice.getShakeOffset().x).toBe(0);
    expect(juice.getShakeOffset().y).toBe(0);
    expect(juice.getZoomScale()).toBe(1);
  });

  it('persists screenShake and reducedMotion settings cleanly across save migration', () => {
    const save = createDefaultSave();
    save.settings.screenShake = false;
    save.settings.reducedMotion = true;
    const migrated = parseAndMigrateSave(JSON.stringify(save));
    expect(migrated.settings.screenShake).toBe(false);
    expect(migrated.settings.reducedMotion).toBe(true);

    const legacy = parseAndMigrateSave(JSON.stringify({ version: 1, coins: 100 }));
    expect(legacy.settings.screenShake).toBe(true);
    expect(legacy.settings.reducedMotion).toBe(false);
  });

  it('has complete non-empty translations across all 9 supported locales', () => {
    const enKeys = Object.keys(TRANSLATIONS.en) as TranslationKey[];
    const locales: SupportedLocale[] = ['en', 'ru', 'es', 'pt', 'fr', 'de', 'tr', 'ja', 'ko'];
    for (const loc of locales) {
      const table = TRANSLATIONS[loc];
      for (const k of enKeys) {
        expect(typeof table[k]).toBe('string');
        expect(table[k].trim().length, `Missing translation ${loc}.${k}`).toBeGreaterThan(0);
      }
    }
  });
});
