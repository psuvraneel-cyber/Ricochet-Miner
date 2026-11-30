import { describe, expect, it } from 'vitest';
import {
  BLOCK_HP_MULT,
  BLOCK_HP_RAMP_END_M,
  BLOCK_HP_RAMP_START_M,
  ENTITY_STATS,
  MAX_VAULT_DRAFTS_PER_RUN,
  PHYSICS_CONFIG,
  blockHpDepthMult,
  calcBlockHP,
} from '../src/config/gameConfig';
import { PhysicsEngine } from '../src/physics/PhysicsEngine';
import { VaultDraftGate } from '../src/systems/VaultDraftGate';
import type { BlockEntity } from '../src/world/Entities';

/** HP formula without the v1.2.1 depth multiplier (reference for the surface / boss checks). */
function rawHp(d: number, hpMult: number): number {
  const deepRamp = d > 150 ? Math.pow(1 + (d - 150) / 146, 1.36) : 1;
  return Math.max(1, Math.floor(13 * Math.pow(1 + 0.0155 * d, 1.38) * deepRamp * hpMult));
}

function strataAt(hp: number): BlockEntity {
  return {
    id: 1, kind: 'strata', col: 4, row: 3, colSpan: 1, x: 242, y: 182, width: 56, height: 56, radius: 0,
    hp, maxHp: hp, depthMeters: 80, biomeIndex: 0, hitFlashTimer: 0, alive: true,
  } as BlockEntity;
}

describe('v1.2.1 — difficulty', () => {
  it('leaves surface blocks untouched so Run 1 and the Shot-1 TNT chain play exactly as before', () => {
    for (const d of [0, 5, BLOCK_HP_RAMP_START_M]) {
      expect(calcBlockHP(d, 'strata')).toBe(rawHp(d, 1));
      expect(calcBlockHP(d, 'tnt')).toBe(rawHp(d, 0.5));
    }
  });

  it('ramps ordinary blocks to full toughness by the end of the ramp, monotonically', () => {
    expect(blockHpDepthMult(BLOCK_HP_RAMP_END_M)).toBeCloseTo(BLOCK_HP_MULT, 10);
    expect(blockHpDepthMult(400)).toBeCloseTo(BLOCK_HP_MULT, 10);
    let prev = 0;
    for (let d = 0; d <= 200; d += 2.5) {
      const hp = calcBlockHP(d, 'strata');
      expect(hp).toBeGreaterThanOrEqual(prev);
      prev = hp;
    }
    expect(calcBlockHP(100, 'strata')).toBe(Math.floor(13 * Math.pow(1 + 1.55, 1.38) * BLOCK_HP_MULT));
  });

  it('keeps boss cores on their own tuning (no block multiplier)', () => {
    expect(calcBlockHP(150, 'boss_core')).toBe(rawHp(150, 30));
  });

  it('a blade only slices straight through when it deals 3.5x the block HP', () => {
    expect(PHYSICS_CONFIG.CLEAVE_RATIO).toBe(3.5);
    const fire = (damage: number) => {
      const engine = new PhysicsEngine();
      const block = strataAt(30);
      const orb = engine.createOrb(270, 100, Math.PI / 2, 14, 10, damage);
      orb.vx = 0;
      orb.vy = 700;
      let cleaved: boolean | null = null;
      engine.setEvents({ onBlockHit: (_o, _b, _d, c) => { if (cleaved === null) cleaved = c; } });
      for (let i = 0; i < 30 && cleaved === null; i++) engine.step(PHYSICS_CONFIG.FIXED_DT, [orb], [block], 1, 1, 0);
      return { cleaved, bouncesLeft: orb.bouncesLeft };
    };
    const weak = fire(100); // 3.33x: kills, but bounces (costs a bounce)
    expect(weak.cleaved).toBe(false);
    expect(weak.bouncesLeft).toBe(9);
    const strong = fire(110); // 3.67x: slices through for free
    expect(strong.cleaved).toBe(true);
    expect(strong.bouncesLeft).toBe(10);
  });
});

describe('v1.2.1 — relic drafts', () => {
  it('opens one vault Relic Draft per shaft, across every launch on that shaft', () => {
    expect(MAX_VAULT_DRAFTS_PER_RUN).toBe(1);
    const gate = new VaultDraftGate(MAX_VAULT_DRAFTS_PER_RUN);
    let opened = 0;
    const open = () => { opened++; return true; };
    expect(gate.onVaultBroken(open)).toBe(true); // first vault: draft
    expect(gate.onVaultBroken(open)).toBe(false); // second vault, same launch
    expect(gate.onVaultBroken(open)).toBe(false); // vault on a rewarded extra launch (same shaft)
    expect(opened).toBe(1);
    gate.reset(); // new shaft
    expect(gate.onVaultBroken(open)).toBe(true);
    expect(opened).toBe(2);
  });

  it('does not use up the draft when it could not open (e.g. a boss draft was already showing)', () => {
    const gate = new VaultDraftGate(1);
    expect(gate.onVaultBroken(() => false)).toBe(false);
    expect(gate.openedCount).toBe(0);
    expect(gate.onVaultBroken(() => true)).toBe(true);
    expect(gate.openedCount).toBe(1);
  });
});

describe('v1.2.1 — Treasure Goblin', () => {
  it('keeps goblin HP off the depth ramp so Mag-Pulse / TNT catches behave as before', () => {
    for (const d of [0, 40, BLOCK_HP_RAMP_END_M, 150]) {
      expect(calcBlockHP(d, 'goblin')).toBe(rawHp(d, ENTITY_STATS.goblin.hpMult));
    }
  });
});
