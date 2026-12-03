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
