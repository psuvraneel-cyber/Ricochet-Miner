import { describe, expect, it } from 'vitest';
import { TRANSLATIONS } from '../src/i18n/translations';
import {
  FIRST_SESSION,
  FirstSessionDirector,
  bossAheadRemaining,
  isBladeUpgradeLaunch,
} from '../src/systems/FirstSession';
import type { BlockEntity } from '../src/world/Entities';
import { ShaftGenerator } from '../src/world/ShaftGenerator';

function vaultDepths(earlyVaultDepthM?: number): number[] {
  const gen = new ShaftGenerator({ baseRowOffset: 0, luckLevel: 1, bossGateHpByBiome: {}, unlockedBiomeIndex: 0, seed: 99, ftueCluster: false, earlyVaultDepthM });
  const entities: BlockEntity[] = [];
  gen.ensureChunksUpToRow(44, entities);
  return entities.filter((e) => e.kind === 'vault').map((e) => e.depthMeters).sort((a, b) => a - b);
}

describe('v1.5 first-session script', () => {
  it('only applies to players who start the session new', () => {
    expect(new FirstSessionDirector(0).isActive()).toBe(true);
    expect(new FirstSessionDirector(FIRST_SESSION.MAX_RUNS_AT_BOOT - 1).isActive()).toBe(true);
    const veteran = new FirstSessionDirector(FIRST_SESSION.MAX_RUNS_AT_BOOT);
    expect(veteran.isActive()).toBe(false);
    expect(veteran.isQuiet(0)).toBe(false);
    expect(veteran.shouldForceGoblin(5)).toBe(false);
    expect(veteran.earlyVaultDepthM(8, 0)).toBeUndefined();
  });

  it('keeps ad offers quiet for the first 3 minutes', () => {
    const d = new FirstSessionDirector(0);
    expect(d.isQuiet(0)).toBe(true);
    expect(d.isQuiet(FIRST_SESSION.QUIET_S - 1)).toBe(true);
    expect(d.isQuiet(FIRST_SESSION.QUIET_S)).toBe(false);
  });

  it('guarantees the goblin from run 4 until it has appeared once', () => {
    const d = new FirstSessionDirector(0);
    expect(d.shouldForceGoblin(FIRST_SESSION.GOBLIN_FROM_RUN - 1)).toBe(false);
    expect(d.shouldForceGoblin(FIRST_SESSION.GOBLIN_FROM_RUN)).toBe(true);
    expect(d.shouldForceGoblin(FIRST_SESSION.GOBLIN_FROM_RUN + 2)).toBe(true); // retried if it couldn't spawn
    d.markGoblinShown();
    expect(d.shouldForceGoblin(FIRST_SESSION.GOBLIN_FROM_RUN + 3)).toBe(false);
  });

  it('adds an early vault from run 7 until the first vault is broken', () => {
    const d = new FirstSessionDirector(0);
    expect(d.earlyVaultDepthM(FIRST_SESSION.EARLY_VAULT_FROM_RUN - 1, 0)).toBeUndefined();
    expect(d.earlyVaultDepthM(FIRST_SESSION.EARLY_VAULT_FROM_RUN, 0)).toBe(FIRST_SESSION.EARLY_VAULT_DEPTH_M);
    expect(d.earlyVaultDepthM(FIRST_SESSION.EARLY_VAULT_FROM_RUN + 4, 1)).toBeUndefined();
  });

  it('the generator places that vault at 25m while keeping the normal 50m schedule', () => {
    const normal = vaultDepths();
    expect(normal.some((d) => d < 50)).toBe(false);
    const withEarly = vaultDepths(FIRST_SESSION.EARLY_VAULT_DEPTH_M);
    expect(withEarly.some((d) => d >= 25 && d < 27.5)).toBe(true);
    expect(withEarly.filter((d) => d >= 50).length).toBe(normal.filter((d) => d >= 50).length);
  });

  it('skips empty run summaries only during the quiet window, never on run 1 or a biome unlock', () => {
    const d = new FirstSessionDirector(0);
    expect(d.shouldSkipEmptySummary(60, 3, 0, false)).toBe(true);
    expect(d.shouldSkipEmptySummary(60, 1, 0, false)).toBe(false); // first summary = guided upgrade
    expect(d.shouldSkipEmptySummary(60, 3, 2, false)).toBe(false); // something to buy
    expect(d.shouldSkipEmptySummary(60, 3, 0, true)).toBe(false); // biome unlock
    expect(d.shouldSkipEmptySummary(FIRST_SESSION.QUIET_S + 1, 3, 0, false)).toBe(false);
  });

  it('celebrates a launch with more blades than the last one', () => {
    expect(isBladeUpgradeLaunch(null, 2)).toBe(false); // first launch of the session: baseline only
    expect(isBladeUpgradeLaunch(1, 2)).toBe(true);
    expect(isBladeUpgradeLaunch(2, 2)).toBe(false);
  });

  it('announces the boss gate once, when the record first crosses 100m in the first biome', () => {
    expect(bossAheadRemaining(80, 105, 0)).toBe(45);
    expect(bossAheadRemaining(105, 120, 0)).toBeNull(); // already past the line
    expect(bossAheadRemaining(80, 95, 0)).toBeNull();
    expect(bossAheadRemaining(80, 105, 1)).toBeNull(); // boss already beaten
  });

  it('has the new strings in every locale', () => {
    for (const [locale, t] of Object.entries(TRANSLATIONS)) {
      expect(t.blades_up_fmt, locale).toContain('{n}');
      expect(t.boss_ahead_fmt, locale).toContain('{m}');
    }
  });
});

import { pickCoreUpgrades, pickQuickUpgrades } from '../src/systems/QuickUpgrades';
import { CORE_UPGRADES } from '../src/systems/FirstSession';
import { createDefaultSave } from '../src/sdk/SaveManager';
import { EconomySystem } from '../src/systems/EconomySystem';

function kindsFor(opts: { introStage?: number; noOverclockPickups?: boolean; seeds?: number[] }): Set<string> {
  const kinds = new Set<string>();
  for (const seed of opts.seeds ?? [3, 17, 91, 404, 777]) {
    const gen = new ShaftGenerator({ baseRowOffset: 0, luckLevel: 1, bossGateHpByBiome: {}, unlockedBiomeIndex: 0, seed, ftueCluster: false, introStage: opts.introStage, noOverclockPickups: opts.noOverclockPickups });
    const entities: BlockEntity[] = [];
    gen.ensureChunksUpToRow(48, entities);
    for (const e of entities) kinds.add(e.kind);
  }
  return kinds;
}

describe('v2 first 3 minutes: one new thing at a time', () => {
  it('run 1: stone, gold and TNT only; run 2 opens bumpers + curated pockets without pickups/granite; run 3+ is the full shaft', () => {
    const s0 = kindsFor({ introStage: 0 });
    expect(s0.has('tnt') && s0.has('ore') && s0.has('strata')).toBe(true);
    for (const banned of ['bumper', 'granite', 'pickup_split', 'pickup_magnet', 'pickup_overclock']) {
      expect(s0.has(banned), `stage 0 ${banned}`).toBe(false);
    }

    const s1 = kindsFor({ introStage: 1 });
    expect(s1.has('bumper')).toBe(true);
    expect(s1.has('granite')).toBe(false);
    for (const banned of ['pickup_split', 'pickup_magnet', 'pickup_overclock']) {
      expect(s1.has(banned), `stage 1 ${banned}`).toBe(false);
    }

    const full = kindsFor({});
    expect(full.has('bumper') && full.has('granite')).toBe(true);
    expect([...full].some((x) => x.startsWith('pickup_'))).toBe(true);
  });

  it('turns Overclock pickups into magnets while new players have no Overclock', () => {
    expect(kindsFor({ seeds: Array.from({ length: 30 }, (_, i) => i + 1) }).has('pickup_overclock')).toBe(true);
    expect(kindsFor({ noOverclockPickups: true, seeds: Array.from({ length: 30 }, (_, i) => i + 1) }).has('pickup_overclock')).toBe(false);
  });

  it('intro stage unlocks full shaft by Run 3 (runsCompleted >= 2) and full rig by Run 3 / 120s', () => {
    const d = new FirstSessionDirector(0);
    expect([0, 1].map((r) => d.introStage(r))).toEqual([0, 1]);
    expect(d.introStage(FIRST_SESSION.INTRO.PICKUPS_FROM_RUN)).toBeUndefined();
    expect(new FirstSessionDirector(50).introStage(0)).toBeUndefined();
    expect(d.isFocusForRun(30, 1, 0)).toBe(true);
    expect(d.isFocusForRun(30, 2, 0)).toBe(false);
    expect(d.isFocusForRun(120, 0, 0)).toBe(false);
  });

  it('focus window: 120 seconds for new players only', () => {
    expect(new FirstSessionDirector(0).isFocus(FIRST_SESSION.FOCUS_S - 1)).toBe(true);
    expect(new FirstSessionDirector(0).isFocus(FIRST_SESSION.FOCUS_S)).toBe(false);
    expect(new FirstSessionDirector(50).isFocus(0)).toBe(false);
  });

  it('upgrade chips and the desktop strip offer only the core upgrades during focus', () => {
    const save = createDefaultSave(1);
    save.coins = 1e9;
    const economy = new EconomySystem();
    const allowed = CORE_UPGRADES as readonly import('../src/config/gameConfig').UpgradeId[];
    for (const c of pickQuickUpgrades(save, economy, 3, allowed)) expect(allowed).toContain(c.id);
    const strip = pickCoreUpgrades(save, economy, allowed);
    expect(strip.map((c) => c.id)).toEqual(['damage', 'bounces', 'multiorb', 'orbsize', 'orevalue']);
    expect(strip.map((c) => c.hotkey)).toEqual(['1', '2', '3', '4', '5']);
  });
});

import { EARLY_COST_FADE_LEVELS, EARLY_COST_MULT, UPGRADES, calcUpgradeCost } from '../src/config/gameConfig';

describe('v2 pacing: early levels cost more, late game unchanged', () => {
  const spec = (id: string) => UPGRADES.find((u) => u.id === id)!;
  const plain = (id: string, lvl: number) => Math.floor(spec(id).baseCost * Math.pow(spec(id).growthRate, lvl - 1));

  it('level 1 costs EARLY_COST_MULT x the base, fading to 1x by the fade level', () => {
    expect(calcUpgradeCost(spec('damage'), 1)).toBe(Math.floor(spec('damage').baseCost * EARLY_COST_MULT));
    expect(calcUpgradeCost(spec('damage'), EARLY_COST_FADE_LEVELS)).toBe(plain('damage', EARLY_COST_FADE_LEVELS));
    expect(calcUpgradeCost(spec('damage'), 30)).toBe(plain('damage', 30));
    for (let l = 1; l < 40; l++) expect(calcUpgradeCost(spec('bounces'), l + 1)).toBeGreaterThan(calcUpgradeCost(spec('bounces'), l));
  });

  it('the 2nd blade keeps its own price (no early multiplier)', () => {
    expect(calcUpgradeCost(spec('multiorb'), 1)).toBe(105);
    expect(calcUpgradeCost(spec('multiorb'), 3)).toBe(plain('multiorb', 3));
  });
});
