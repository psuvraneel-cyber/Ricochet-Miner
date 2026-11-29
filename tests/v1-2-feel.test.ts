import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/audio/AudioEngine';
import { ENTITY_STATS, GOBLIN_CONFIG, PHYSICS_CONFIG, calcCoinValue } from '../src/config/gameConfig';
import { FAN_MAX_DEG, FAN_STEP_DEG, volleyFanAngle } from '../src/core/volley';
import { PhysicsEngine, TRAIL_CAPACITY } from '../src/physics/PhysicsEngine';
import { JuiceSystem } from '../src/rendering/JuiceSystem';
import { HitChain } from '../src/systems/HitChain';
import type { BlockEntity, CompanionDroneState } from '../src/world/Entities';
import { ShaftGenerator } from '../src/world/ShaftGenerator';

const DT = PHYSICS_CONFIG.FIXED_DT;
const deg = (d: number) => (d * Math.PI) / 180;

function makeGoblin(col = 4, row = 8, start = 2, end = 6): { gen: ShaftGenerator; goblin: BlockEntity } {
  const gen = new ShaftGenerator({ baseRowOffset: 0, luckLevel: 1, bossGateHpByBiome: {}, unlockedBiomeIndex: 0, seed: 3 });
  const goblin = gen.createGoblin(col, row, start, end, GOBLIN_CONFIG.LIFETIME_S, GOBLIN_CONFIG.PATROL_SPEED, GOBLIN_CONFIG.RADIUS);
  return { gen, goblin };
}

describe('v1.2 — volley fan-out', () => {
  it('keeps the first blade on the aim line and fans the rest alternately, capped at 14 degrees', () => {
    const base = Math.PI / 2;
    expect(volleyFanAngle(base, 0)).toBe(base);
    expect(volleyFanAngle(base, 1)).toBeCloseTo(base + deg(FAN_STEP_DEG), 10);
    expect(volleyFanAngle(base, 2)).toBeCloseTo(base - deg(FAN_STEP_DEG), 10);
    expect(volleyFanAngle(base, 3)).toBeCloseTo(base + deg(2 * FAN_STEP_DEG), 10);
    for (let k = 1; k < 20; k++) {
      expect(Math.abs(volleyFanAngle(base, k) - base)).toBeLessThanOrEqual(deg(FAN_MAX_DEG) + 1e-9);
    }
  });

  it('never leaves the legal aim range near the walls', () => {
    const minRad = deg(PHYSICS_CONFIG.MIN_AIM_DEG);
    const maxRad = deg(PHYSICS_CONFIG.MAX_AIM_DEG);
    for (let k = 1; k < 12; k++) {
      expect(volleyFanAngle(minRad, k)).toBeGreaterThanOrEqual(minRad);
      expect(volleyFanAngle(maxRad, k)).toBeLessThanOrEqual(maxRad);
    }
  });
});

describe('v1.2 — hit chain counter', () => {
  it('counts consecutive hits and restarts after the 1.2s window', () => {
    const c = new HitChain(1.2, 5);
    for (let i = 0; i < 6; i++) c.register(i, i, i * 0.5);
    expect(c.count).toBe(6);
    expect(c.isActive(2.5 + 1.0, 5)).toBe(true);
    expect(c.isActive(2.5 + 1.3, 5)).toBe(false);
    c.register(99, 100, 10);
    expect(c.count).toBe(1);
  });

  it('counts a block once per physics tick even when hit/destroy events interleave', () => {
    const c = new HitChain(1.2, 5);
    // Tick 1: blade hits A, TNT destroys B, then A's destroy event arrives
    c.register(1, 1, 0.1);
    c.register(2, 1, 0.1);
    c.register(1, 1, 0.1);
    expect(c.count).toBe(2);
    // Next tick the same block can count again (a new hit)
    c.register(1, 2, 0.11);
    expect(c.count).toBe(3);
  });

  it('flags every 5th hit as a milestone', () => {
    const c = new HitChain(1.2, 5);
    const milestones: number[] = [];
    for (let i = 1; i <= 12; i++) if (c.register(i, i, i * 0.1)) milestones.push(c.count);
    expect(milestones).toEqual([5, 10]);
  });
});

describe('v1.2 — powered trails & camera punch', () => {
  it('keeps up to 28 trail points so strong blades can draw longer trails', () => {
    expect(TRAIL_CAPACITY).toBe(28);
    const engine = new PhysicsEngine();
    const orb = engine.createOrb(270, 100, Math.PI / 3, 14, 50, 10);
    for (let i = 0; i < 120; i++) engine.step(DT, [orb], [], 1, 1, 0);
    expect(orb.trail.length).toBe(TRAIL_CAPACITY);
  });

  it('zoom punch is capped and fully settles within 2 seconds', () => {
    const j = new JuiceSystem();
    j.triggerZoomPunch(0.5);
    expect(j.getZoomScale()).toBeCloseTo(1.12, 5);
    for (let i = 0; i < 240; i++) j.update(DT);
    expect(j.getZoomScale()).toBe(1);
  });

  it('Frenzy music lift toggles safely even before audio is unlocked', () => {
    const audio = new AudioEngine(false, false, false, 'high');
    expect(() => audio.setMusicHype(true)).not.toThrow();
    expect(audio.getMusicEngine().isHypeActive()).toBe(true);
    audio.setMusicHype(false);
    expect(audio.getMusicEngine().isHypeActive()).toBe(false);
  });
});

describe('v1.2 — Treasure Goblin', () => {
  it('pays a jackpot-sized coin value', () => {
    expect(ENTITY_STATS.goblin.coinMult).toBeGreaterThanOrEqual(ENTITY_STATS.vault.coinMult * 3);
  });

  it('patrols strictly inside its empty row span', () => {
    const engine = new PhysicsEngine();
    const { goblin } = makeGoblin();
    goblin.lifeS = 999;
    for (let i = 0; i < 120 * 6; i++) {
      engine.step(DT, [], [goblin], 1, 1, 0);
      expect(goblin.x).toBeGreaterThanOrEqual(goblin.minX! - 1e-6);
      expect(goblin.x + goblin.width).toBeLessThanOrEqual(goblin.maxX! + 1e-6);
    }
  });

  it('sprints away from a nearby blade', () => {
    const engine = new PhysicsEngine();
    const { goblin } = makeGoblin(4, 8, 0, 8);
    const gx = goblin.x + goblin.width / 2;
    const gy = goblin.y + goblin.height / 2;
    const orb = engine.createOrb(gx - 100, gy - 100, -Math.PI / 2, 14, 50, 10); // 141px up-left, inside the 170px flee radius
    orb.vx = 0;
    orb.vy = -1;
    const x0 = goblin.x;
    engine.step(DT, [orb], [goblin], 1, 1, 0);
    expect(goblin.vx!).toBeGreaterThanOrEqual(GOBLIN_CONFIG.FLEE_SPEED);
    expect(goblin.x).toBeGreaterThan(x0);
  });

  it('escapes after its lifetime without paying out', () => {
    const engine = new PhysicsEngine();
    const { goblin } = makeGoblin();
    let escaped = 0;
    let destroyed = 0;
    engine.setEvents({ onGoblinEscaped: () => escaped++, onBlockDestroyed: () => destroyed++ });
    for (let i = 0; i < Math.ceil((GOBLIN_CONFIG.LIFETIME_S + 0.5) / DT); i++) engine.step(DT, [], [goblin], 1, 1, 0);
    expect(goblin.alive).toBe(false);
    expect(escaped).toBe(1);
    expect(destroyed).toBe(0);
  });

  it('is caught by a blade touch: pays its coin value and the blade passes straight through', () => {
    const engine = new PhysicsEngine();
    const { goblin } = makeGoblin(4, 8, 4, 6);
    goblin.vx = 0.0001; // keep it (almost) still for a deterministic hit
    const gx = goblin.x + goblin.width / 2;
    const gy = goblin.y + goblin.height / 2;
    const orb = engine.createOrb(gx, gy - 90, Math.PI / 2, 14, 10, 10);
    orb.vx = 0;
    orb.vy = 600;
    const bounces0 = orb.bouncesLeft;
    let paid = -1;
    engine.setEvents({ onBlockDestroyed: (b, coins) => { if (b.kind === 'goblin') paid = coins; } });
    for (let i = 0; i < 40 && goblin.alive; i++) engine.step(DT, [orb], [goblin], 1, 1, 0);
    expect(goblin.alive).toBe(false);
    expect(paid).toBe(calcCoinValue(goblin.depthMeters, 'goblin', 1, 0, 0));
    expect(orb.vy).toBeGreaterThan(0); // not bounced back up
    expect(orb.bouncesLeft).toBe(bounces0); // no bounce cost
  });

  it('the companion drone never auto-catches it', () => {
    const engine = new PhysicsEngine();
    const { goblin } = makeGoblin(4, 4, 2, 6);
    goblin.lifeS = 999;
    const drone: CompanionDroneState = { active: true, x: 270, y: 150, bobPhase: 0, propRotation: 0, fireCooldown: 0, targetX: null, targetY: null, beamTimer: 0 };
    const stats = { unlocked: true, fireIntervalS: 0.2, beamDamage: 9999, magnetRadiusPx: 100 };
    for (let i = 0; i < 120 * 5; i++) engine.stepCompanionDrone(DT, drone, [goblin], [], 0, stats, 1, 1, 0, 0);
    expect(goblin.alive).toBe(true);
  });

  it('Mag-Pulse steers toward the goblin over ordinary ore', () => {
    const engine = new PhysicsEngine();
    const { goblin } = makeGoblin(6, 6, 5, 8);
    const oreBlock: BlockEntity = { ...goblin, id: 9999, kind: 'ore', x: 62, y: 362, radius: 0, hp: 1e6, maxHp: 1e6 };
    const orb = engine.createOrb(270, 330, Math.PI / 2, 14, 10, 1);
    engine.triggerMagPulseSlam([orb], [oreBlock, goblin], [], 1, 1, 0, 0);
    const gx = goblin.x + goblin.width / 2 - orb.x;
    expect(Math.sign(orb.vx)).toBe(Math.sign(gx)); // heading toward the goblin, not the ore on the left
  });

  it('is ignored by the aiming trajectory preview (it moves)', () => {
    const engine = new PhysicsEngine();
    const { goblin } = makeGoblin(4, 3, 3, 5);
    const preview = engine.computeTrajectoryPreview(270, 60, Math.PI / 2, 14, [goblin]);
    expect(preview.impactBlockId).not.toBe(goblin.id);
  });
});
