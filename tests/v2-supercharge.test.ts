import { describe, expect, it } from 'vitest';
import { PHYSICS_CONFIG } from '../src/config/gameConfig';
import { PhysicsEngine } from '../src/physics/PhysicsEngine';
import { JuiceSystem } from '../src/rendering/JuiceSystem';
import { ParticlePool } from '../src/rendering/ParticlePool';
import type { BlockEntity } from '../src/world/Entities';
import { rollShaftAnomaly, SHAFT_ANOMALIES } from '../src/world/ShaftAnomalies';
import { ShaftGenerator } from '../src/world/ShaftGenerator';

function makeBlock(
  id: number,
  kind: BlockEntity['kind'],
  col: number,
  row: number,
  hp: number,
  radius: number = 0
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
    radius,
    hp,
    maxHp: hp,
    depthMeters: row * PHYSICS_CONFIG.METERS_PER_ROW,
    biomeIndex: 0,
    hitFlashTimer: 0,
    alive: true,
    hitsRemaining: kind === 'bumper' ? 5 : undefined,
  };
}

describe('V2 Supercharge Mechanics', () => {
  it('rolls ShaftAnomalies deterministically and gates them out of onboarding & Gold Rush', () => {
    expect(SHAFT_ANOMALIES.length).toBeGreaterThanOrEqual(5);
    expect(rollShaftAnomaly(0, 123, false)).toBeNull();
    expect(rollShaftAnomaly(1, 123, false)).toBeNull();
    expect(rollShaftAnomaly(2, 123, false)).toBeNull();
    expect(rollShaftAnomaly(10, 123, true)).toBeNull();

    let sawAnomaly = false;
    for (let s = 1; s <= 25; s++) {
      const a = rollShaftAnomaly(5, s * 997, false);
      const b = rollShaftAnomaly(5, s * 997, false);
      expect(a).toEqual(b);
      if (a) {
        sawAnomaly = true;
        expect(a.accentColor.startsWith('#')).toBe(true);
      }
    }
    expect(sawAnomaly).toBe(true);
  });

  it('spawns curated setpieces, power_ring, and geode only after onboarding and never over Boss Gates', () => {
    const onboardingGen = new ShaftGenerator({
      baseRowOffset: 0,
      luckLevel: 1,
      bossGateHpByBiome: {},
      unlockedBiomeIndex: 0,
      seed: 4242,
      introStage: 2,
    });
    const ftueEntities: BlockEntity[] = [];
    onboardingGen.ensureChunksUpToRow(40, ftueEntities);
    expect(ftueEntities.some((e) => e.kind === 'power_ring' || e.kind === 'geode')).toBe(false);

    const v2Gen = new ShaftGenerator({
      baseRowOffset: 0,
      luckLevel: 2,
      bossGateHpByBiome: {},
      unlockedBiomeIndex: 1,
      seed: 4242,
      ringBonus: 0.08,
      geodeBonus: 0.08,
      enableSetpieces: true,
    });
    const deepEntities: BlockEntity[] = [];
    v2Gen.ensureChunksUpToRow(90, deepEntities);

    expect(deepEntities.some((e) => e.kind === 'power_ring')).toBe(true);
    expect(deepEntities.some((e) => e.kind === 'geode')).toBe(true);

    // Ensure no power_ring or geode spawned on any boss_core row
    const bossRows = new Set(
      deepEntities.filter((e) => e.kind === 'boss_core' || e.kind === 'boss_armor').map((e) => e.row)
    );
    for (const e of deepEntities) {
      if (e.kind === 'power_ring' || e.kind === 'geode') {
        expect(bossRows.has(e.row)).toBe(false);
      }
    }
  });

  it('threads orbs cleanly through power_ring for +25% damageMult, +1 bounce (first 2), and trajectory preview match', () => {
    let ringHits = 0;
    const engine = new PhysicsEngine({
      onPowerRingHit: () => {
        ringHits++;
      },
    });
    const ring = makeBlock(1, 'power_ring', 4, 4, Number.POSITIVE_INFINITY, 26);
    const rx = ring.x + ring.width * 0.5;
    const ry = ring.y + ring.height * 0.5;

    // Preview straight down through ring
    const preview = engine.computeTrajectoryPreview(rx, ry - 80, Math.PI / 2, 14, [ring], 2, 1);
    expect(preview.passedRingIds).toContain(ring.id);

    // Live flight straight through ring without deflecting horizontally
    const orb = engine.createOrb(rx, ry - 60, Math.PI / 2, 14, 6, 10);
    const initialBounces = orb.bouncesLeft;
    for (let i = 0; i < 30; i++) {
      engine.step(PHYSICS_CONFIG.FIXED_DT, [orb], [ring], 1, 1, 0);
    }

    expect(ringHits).toBe(1);
    expect(orb.damageMult).toBeCloseTo(1.25, 4);
    expect(orb.bouncesLeft).toBe(initialBounces + 1);
    expect(Math.abs(orb.vx)).toBeLessThan(1e-3);
    expect(orb.y).toBeGreaterThan(ry);
  });

  it('shatters geode into crystal bolts hitting up to 4 nearest blocks within 240px', () => {
    const shatteredTargets: Array<{ x: number; y: number }> = [];
    const engine = new PhysicsEngine({
      onGeodeShatter: (_g, targets) => {
        shatteredTargets.push(...targets);
      },
    });

    const geode = makeBlock(10, 'geode', 4, 4, 5);
    const n1 = makeBlock(11, 'strata', 3, 4, 50);
    const n2 = makeBlock(12, 'strata', 5, 4, 50);
    const n3 = makeBlock(13, 'strata', 4, 5, 50);
    const n4 = makeBlock(14, 'ore', 3, 5, 50);
    const n5 = makeBlock(15, 'strata', 5, 5, 50);
    const entities = [geode, n1, n2, n3, n4, n5];

    const orb = engine.createOrb(geode.x + geode.width * 0.5, geode.y - 18, Math.PI / 2, 14, 6, 20);
    for (let i = 0; i < 12; i++) {
      engine.step(PHYSICS_CONFIG.FIXED_DT, [orb], entities, 1, 1, 0);
    }

    expect(geode.alive).toBe(false);
    expect(shatteredTargets.length).toBe(4);
    const damagedCount = [n1, n2, n3, n4, n5].filter((b) => b.hp < 50).length;
    expect(damagedCount).toBe(4);
  });

  it('triggers Bumper Resonance Nova on every 3rd bumper hit in flight', () => {
    let novaCount = 0;
    const engine = new PhysicsEngine({
      onBumperNova: () => {
        novaCount++;
      },
    });
    const bumper = makeBlock(20, 'bumper', 4, 4, Number.POSITIVE_INFINITY, 24);
    const target = makeBlock(21, 'strata', 3, 4, 40);
    const orb = engine.createOrb(bumper.x + bumper.width * 0.5, bumper.y - 18, Math.PI / 2, 14, 12, 16);
    orb.bumperHitsInFlight = 2; // next bumper hit is the 3rd

    for (let i = 0; i < 15; i++) {
      engine.step(PHYSICS_CONFIG.FIXED_DT, [orb], [bumper, target], 1, 1, 0);
    }

    expect(novaCount).toBeGreaterThanOrEqual(1);
    expect(target.hp).toBeLessThan(40);
  });

  it('steers Mag-Pulse Slam toward tapped world targetPoint when provided', () => {
    const engine = new PhysicsEngine();
    const leftBlock = makeBlock(30, 'ore', 1, 6, 30);
    const rightBlock = makeBlock(31, 'ore', 7, 6, 30);
    const orb = engine.createOrb(
      PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
      leftBlock.y - 60,
      Math.PI / 2,
      14,
      6,
      10
    );

    const pulses = engine.triggerMagPulseSlam(
      [orb],
      [leftBlock, rightBlock],
      [],
      1,
      1,
      0,
      0,
      {},
      { x: rightBlock.x + rightBlock.width * 0.5, y: rightBlock.y + rightBlock.height * 0.5 }
    );

    expect(pulses.length).toBe(1);
    expect(orb.vx).toBeGreaterThan(50);
  });

  it('tracks SlashArcs, CrystalBolts, RingSparks, and Confetti cleanly across update, render, and clear', () => {
    const counts = { arcs: 0, curves: 0, fillRects: 0, lines: 0 };
    const mockCtx = {
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      beginPath() {},
      closePath() {},
      arc() {
        counts.arcs++;
      },
      moveTo() {},
      lineTo() {
        counts.lines++;
      },
      quadraticCurveTo() {
        counts.curves++;
      },
      stroke() {},
      fill() {},
      fillRect() {
        counts.fillRects++;
      },
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
    } as unknown as CanvasRenderingContext2D;

    const juice = new JuiceSystem();
    juice.addSlashArc(120, 200, 0.5, 42, '#67e8f9');
    juice.addCrystalBolt(100, 100, 220, 240, '#e879f9');
    juice.update(0.05);
    juice.renderWorldEffects(mockCtx, 540);
    expect(counts.arcs).toBeGreaterThanOrEqual(2);
    expect(counts.curves).toBe(1);

    counts.arcs = 0;
    counts.curves = 0;
    juice.update(0.5);
    juice.renderWorldEffects(mockCtx, 540);
    expect(counts.arcs).toBe(0);
    expect(counts.curves).toBe(0);
    juice.clear();

    const particles = new ParticlePool();
    particles.emitRingSparks(160, 180, 26, 12, '#67e8f9');
    particles.emitConfetti(200, 220, 16);
    particles.update(0.05);
    particles.render(mockCtx);
    expect(counts.lines).toBeGreaterThanOrEqual(16);
    particles.clear();
  });
});
