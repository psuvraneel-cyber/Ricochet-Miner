import { describe, expect, it } from 'vitest';
import { AD_CONFIG } from '../src/config/adConfig';
import {
  BIOMES,
  BOSS_CORE_HP_SCALE_BY_BIOME,
  UPGRADES,
  calcBlockHP,
  calcDrillDamage,
  calcOrbRadius,
} from '../src/config/gameConfig';
import { createDefaultSave } from '../src/sdk/SaveManager';
import { EconomySystem } from '../src/systems/EconomySystem';
import { MonetizationSystem } from '../src/systems/MonetizationSystem';
import { bossGateDestroyedFraction, computeNextGoal } from '../src/systems/NextGoal';
import { pickCoreUpgrades, pickQuickUpgrades } from '../src/systems/QuickUpgrades';
import type { BlockEntity } from '../src/world/Entities';
import { ShaftGenerator } from '../src/world/ShaftGenerator';

const economy = new EconomySystem();

function layout(opts: { seed?: number; ftueCluster?: boolean; rows?: number }): BlockEntity[] {
  const gen = new ShaftGenerator({
    baseRowOffset: 0,
    luckLevel: 1,
    bossGateHpByBiome: {},
    unlockedBiomeIndex: 0,
    seed: opts.seed,
    ftueCluster: opts.ftueCluster,
  });
  const entities: BlockEntity[] = [];
  gen.ensureChunksUpToRow(opts.rows ?? 24, entities);
  return entities;
}
const sig = (e: BlockEntity[]) => e.map((b) => `${b.kind}@${b.col},${b.row}`).join('|');

describe('v1.1 Tier 2 — economy curve', () => {
  it('makes the 2nd blade the first big spike and the first damage upgrade affordable after run 1', () => {
    const save = createDefaultSave(1);
    expect(economy.getUpgradeCost(save, 'multiorb')).toBe(105);
    expect(economy.getUpgradeCost(save, 'damage')).toBe(30); // v2: early levels x2 (run 1 pays 40+)
    expect(economy.getEffectiveMaxBounces(save)).toBe(10);
  });

  it('gives visible early blade growth that fades back to the original curve by Lv21', () => {
    const old = (lv: number) => 14 + 0.75 * (lv - 1);
    expect(calcOrbRadius(1)).toBe(14);
    expect(calcOrbRadius(7) - old(7)).toBeCloseTo(6, 5);
    for (const lv of [21, 30, 44]) expect(calcOrbRadius(lv)).toBeCloseTo(old(lv), 5);
    for (let lv = 1; lv < 44; lv++) expect(calcOrbRadius(lv + 1)).toBeGreaterThan(calcOrbRadius(lv));
  });

  it('keeps midgame ads out of the first 8 minutes and off short runs', () => {
    expect(AD_CONFIG.MIDGAME_GRACE_PERIOD_S).toBe(480);
    expect(AD_CONFIG.MIDGAME_MIN_RUN_S).toBe(20);
    const m = new MonetizationSystem();
    m.updateSessionTime(479);
    expect(m.canShowMidgameAd()).toBe(false);
    m.updateSessionTime(2);
    expect(m.canShowMidgameAd()).toBe(true);
  });
});

describe('v1.1 Tier 2 — shaft variety', () => {
  it('different run seeds produce different Quarry layouts', () => {
    expect(sig(layout({ seed: 111, ftueCluster: false }))).not.toBe(sig(layout({ seed: 222, ftueCluster: false })));
  });

  it('the TNT starter cluster only appears when requested (first run)', () => {
    const hasCluster = (e: BlockEntity[]) =>
      e.some((b) => b.kind === 'tnt' && b.row === 5 && b.col === 4) &&
      e.some((b) => b.kind === 'bumper' && b.row === 6 && b.col === 4);
    expect(hasCluster(layout({}))).toBe(true);
    // Rows 4-6 are procedural when the cluster is off: across seeds it isn't always rebuilt
    const seedsWithCluster = [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => hasCluster(layout({ seed: s, ftueCluster: false })));
    expect(seedsWithCluster.length).toBeLessThan(8);
  });

  it('places vaults every 50m starting at 50m (the first Relic Draft has to be earned)', () => {
    const vaults = layout({ seed: 42, ftueCluster: false, rows: 44 }).filter((b) => b.kind === 'vault');
    expect(vaults.some((v) => v.depthMeters < 50)).toBe(false);
    expect(vaults.some((v) => v.depthMeters >= 50 && v.depthMeters < 52.5)).toBe(true);
    expect(vaults.some((v) => v.depthMeters >= 100 && v.depthMeters < 102.5)).toBe(true);
  });

  it('scales Biome-1 boss cores to 60% HP and clamps old saved HP to the new max', () => {
    const gateDepth = BIOMES[1].startDepthM;
    const fullMax = Math.floor(calcBlockHP(gateDepth, 'boss_core', 0) * BOSS_CORE_HP_SCALE_BY_BIOME[0]);
    const gen = new ShaftGenerator({
      baseRowOffset: 0,
      luckLevel: 1,
      bossGateHpByBiome: { 0: [999999, -1, 10] },
      unlockedBiomeIndex: 0,
      seed: 7,
    });
    const entities: BlockEntity[] = [];
    gen.ensureChunksUpToRow(70, entities);
    const cores = entities.filter((b) => b.kind === 'boss_core').sort((a, b) => (a.bossCoreIndex ?? 0) - (b.bossCoreIndex ?? 0));
    expect(cores).toHaveLength(3);
    expect(cores[0].maxHp).toBe(fullMax);
    expect(cores[0].hp).toBe(fullMax); // 999999 clamped
    expect(cores[2].hp).toBe(10);
  });
});

describe('v1.1 Tier 2 — quick upgrades', () => {
  it('offers at most 3 chips: the Multi-Orb spike plus affordable buys first', () => {
    const save = createDefaultSave(1);
    save.coins = 60;
    const chips = pickQuickUpgrades(save, economy);
    expect(chips.length).toBe(3);
    expect(chips.some((c) => c.id === 'multiorb' && c.role === 'spike')).toBe(true);
    const firstUnaffordable = chips.findIndex((c) => !c.affordable);
    if (firstUnaffordable >= 0) expect(chips.slice(firstUnaffordable).every((c) => !c.affordable)).toBe(true);
    for (const c of chips) expect(c.affordable).toBe(save.coins >= c.cost);
  });

  it('shows a correct before -> after stat delta and progress toward unaffordable chips', () => {
    const save = createDefaultSave(1);
    save.coins = 45;
    const chips = pickQuickUpgrades(save, economy);
    const dmg = chips.find((c) => c.id === 'damage');
    if (dmg) expect(dmg.delta).toBe(`${calcDrillDamage(1)} → ${Math.round(calcDrillDamage(2) * 10) / 10}`);
    const spike = chips.find((c) => c.id === 'multiorb')!;
    expect(spike.affordable).toBe(false);
    expect(spike.progress).toBeCloseTo(45 / 105, 5);
  });

  it('desktop strip lists the 6 core upgrades in shop order with 1-6 hotkeys', () => {
    const chips = pickCoreUpgrades(createDefaultSave(1), economy);
    expect(chips.map((c) => c.id)).toEqual(UPGRADES.slice(0, 6).map((u) => u.id));
    expect(chips.map((c) => c.hotkey)).toEqual(['1', '2', '3', '4', '5', '6']);
  });
});

describe('v1.1 Tier 2 — next goal', () => {
  it('prioritises finishing a damaged boss gate', () => {
    const save = createDefaultSave(1);
    const coreMax = Math.floor(calcBlockHP(BIOMES[1].startDepthM, 'boss_core', 0) * BOSS_CORE_HP_SCALE_BY_BIOME[0]);
    save.bossGateHpByBiome[0] = [0, coreMax, -1]; // one core destroyed, two untouched
    expect(bossGateDestroyedFraction(save)).toBeCloseTo(1 / 3, 3);
    const goal = computeNextGoal(save, economy);
    expect(goal.kind).toBe('boss');
    expect(goal.text).toContain('33%');
  });

  it('then dangles the next blade, then depth to the next biome', () => {
    const save = createDefaultSave(1);
    save.coins = 30;
    const blades = computeNextGoal(save, economy);
    expect(blades.kind).toBe('blades');
    expect(blades.text).toContain('75');
    expect(blades.progress).toBeCloseTo(30 / 105, 5);

    save.coins = 500; // can already afford the next blade -> fall through to depth
    save.maxDepthMeters = 112;
    const depth = computeNextGoal(save, economy);
    expect(depth.kind).toBe('depth');
    expect(depth.text).toContain('38m');
  });
});
