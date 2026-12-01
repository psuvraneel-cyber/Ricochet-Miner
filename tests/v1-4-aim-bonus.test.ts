import { describe, expect, it } from 'vitest';
import { SAMPLE_GAIN_DB, sampleGainMultiplier } from '../src/audio/AudioEngine';
import { PHYSICS_CONFIG, calcOrbRadius, getMuzzlePosition } from '../src/config/gameConfig';
import { PhysicsEngine } from '../src/physics/PhysicsEngine';
import { TRANSLATIONS } from '../src/i18n/translations';
import { createDefaultSave } from '../src/sdk/SaveManager';
import { AIM_BONUS_CONFIG, AimShotTracker, aimBonusCoins, pickBullseyeTarget } from '../src/systems/AimBonus';
import type { BlockEntity } from '../src/world/Entities';
import { ShaftGenerator } from '../src/world/ShaftGenerator';

function shaft(seed: number): BlockEntity[] {
  const gen = new ShaftGenerator({ baseRowOffset: 0, luckLevel: 1, bossGateHpByBiome: {}, unlockedBiomeIndex: 0, seed, ftueCluster: false });
  const entities: BlockEntity[] = [];
  gen.ensureChunksUpToRow(24, entities);
  return entities;
}

const physics = new PhysicsEngine();
const previewFor = (entities: BlockEntity[]) => (a: number) => {
  const m = getMuzzlePosition(PHYSICS_CONFIG.SHAFT_WIDTH * 0.5, PHYSICS_CONFIG.LAUNCHER_Y, a);
  const p = physics.computeTrajectoryPreview(m.x, m.y, a, calcOrbRadius(1), entities);
  return { impactBlockId: p.impactBlockId, secondImpactBlockId: p.secondImpactBlockId };
};

describe('v1.4 aim bonus: Bullseye Crystal', () => {
  it('always picks an off-centre ore/stone block the first shot can reach', () => {
    for (const seed of [11, 222, 3333, 44444, 555555]) {
      const entities = shaft(seed);
      const id = pickBullseyeTarget(entities, previewFor(entities), () => 0.5);
      expect(id, `seed ${seed}`).not.toBeNull();
      const b = entities.find((e) => e.id === id)!;
      expect(['strata', 'granite', 'ore', 'frost']).toContain(b.kind);
      expect(Math.abs(b.x + b.width / 2 - PHYSICS_CONFIG.SHAFT_WIDTH / 2)).toBeGreaterThanOrEqual(AIM_BONUS_CONFIG.MIN_OFFSET_FROM_CENTER_PX);
      // reachable: some aim angle makes it the first or post-wall contact
      const prev = previewFor(entities);
      let reachable = false;
      for (let d = PHYSICS_CONFIG.MIN_AIM_DEG; d <= PHYSICS_CONFIG.MAX_AIM_DEG && !reachable; d += 1) {
        const h = prev((d * Math.PI) / 180);
        reachable = h.impactBlockId === id || (h.impactBlockId === null && h.secondImpactBlockId === id);
      }
      expect(reachable, `seed ${seed}`).toBe(true);
    }
  });

  it('returns null when nothing qualifies', () => {
    expect(pickBullseyeTarget([], () => ({ impactBlockId: null, secondImpactBlockId: null }))).toBeNull();
  });

  it('pays a bullseye for a direct first contact and a bank shot after a wall; nothing otherwise', () => {
    const crystal = { id: 7 } as BlockEntity;
    const other = { id: 8 } as BlockEntity;
    const t = new AimShotTracker();

    t.start(1);
    expect(t.onContact(1, crystal, 7)).toBe('bullseye');
    expect(t.onContact(1, crystal, 7)).toBeNull(); // only the first contact counts

    t.start(2);
    t.onWall(2);
    expect(t.onContact(2, crystal, 7)).toBe('bank');

    t.start(3);
    t.onWall(99); // another blade's wall hit doesn't count
    expect(t.onContact(99, crystal, 7)).toBeNull(); // nor its contact
    expect(t.onContact(3, crystal, 7)).toBe('bullseye');

    t.start(4);
    expect(t.onContact(4, other, 7)).toBeNull(); // first contact elsewhere: no bonus
    expect(t.onContact(4, crystal, 7)).toBeNull();

    t.start(5);
    expect(t.onContact(5, null, null)).toBeNull(); // bumper / pickup first
    expect(t.isPending()).toBe(false);
  });

  it('sizes the bonus from the recent average run (bank = 2.2x), with a floor', () => {
    expect(aimBonusCoins([], 'bullseye')).toBe(AIM_BONUS_CONFIG.MIN_BULLSEYE_COINS);
    expect(aimBonusCoins([100, 200, 300], 'bullseye')).toBe(70);
    expect(aimBonusCoins([100, 200, 300], 'bank')).toBe(154);
  });

  it('has short, translated hints in every locale (toasts are one line on phones)', () => {
    for (const [locale, t] of Object.entries(TRANSLATIONS)) {
      for (const key of ['bullseye', 'bank_shot', 'bullseye_hint', 'bank_hint'] as const) {
        expect(t[key], `${locale}.${key}`).toBeTruthy();
        expect(t[key].length, `${locale}.${key}`).toBeLessThanOrEqual(44);
      }
    }
  });

  it('save files carry the new aim-bonus counters', () => {
    const s = createDefaultSave(1);
    expect(s.stats.bullseyes).toBe(0);
    expect(s.stats.bankShots).toBe(0);
  });
});

describe('v1.4 sound pass: sample loudness table', () => {
  it('boosts the quiet ore and granite hits and keeps every correction modest', () => {
    expect(SAMPLE_GAIN_DB.sfx_hit_ore_2).toBeGreaterThan(SAMPLE_GAIN_DB.sfx_hit_ore_1);
    expect(SAMPLE_GAIN_DB.sfx_hit_granite_2).toBeGreaterThan(SAMPLE_GAIN_DB.sfx_hit_granite_1);
    for (const db of Object.values(SAMPLE_GAIN_DB)) expect(Math.abs(db)).toBeLessThanOrEqual(12);
    expect(sampleGainMultiplier('not_in_table')).toBe(1);
    expect(sampleGainMultiplier('sfx_hit_ore_2')).toBeCloseTo(Math.pow(10, SAMPLE_GAIN_DB.sfx_hit_ore_2 / 20), 10);
  });
});
