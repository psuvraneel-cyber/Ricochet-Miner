import type { EntityKind } from '../config/gameConfig';
import { PHYSICS_CONFIG } from '../config/gameConfig';
import type { BlockEntity } from '../world/Entities';

/**
 * "Make aim matter": every run (from run 2) one block in view becomes a Bullseye Crystal, chosen
 * so the first shot can actually reach it. If the aimed blade's FIRST contact is the crystal:
 *   - direct hit                    -> BULLSEYE   (bonus)
 *   - after one or more wall bounces -> BANK SHOT (bigger bonus)
 * The aim preview already shows the first and second impact, so this rewards reading it.
 */

export const AIM_BONUS_CONFIG = {
  /** Crystals appear once the player has finished this many runs (run 1 keeps the Shot-1 moment). */
  MIN_RUNS_COMPLETED: 1,
  /** Bullseye payout as a share of the player's recent average run haul. */
  BULLSEYE_SHARE_OF_AVG_RUN: 0.35,
  BANK_MULT: 2.2,
  MIN_BULLSEYE_COINS: 12,
  /** Only blocks at least this far (px) from the shaft centre: straight-down shots shouldn't qualify. */
  MIN_OFFSET_FROM_CENTER_PX: 90,
  MIN_ROW: 3,
  MAX_ROW: 11,
  ANGLE_STEP_DEG: 2,
} as const;

const ELIGIBLE: ReadonlySet<EntityKind> = new Set<EntityKind>(['strata', 'granite', 'ore', 'frost']);

export type AimBonusKind = 'bullseye' | 'bank';

export interface PreviewHit {
  impactBlockId: number | null;
  secondImpactBlockId: number | null;
}

/**
 * Pick a crystal the first shot can reach. `preview(angleRad)` returns the aim preview's first and
 * second impacts (a wall counts as an impact with a null block id). Returns null if nothing fits.
 */
export function pickBullseyeTarget(
  entities: readonly BlockEntity[],
  preview: (angleRad: number) => PreviewHit,
  rng: () => number = Math.random
): number | null {
  const byId = new Map<number, BlockEntity>();
  for (const b of entities) {
    if (!b.alive || !ELIGIBLE.has(b.kind)) continue;
    if (b.row < AIM_BONUS_CONFIG.MIN_ROW || b.row > AIM_BONUS_CONFIG.MAX_ROW) continue;
    const cx = b.x + b.width * 0.5;
    if (Math.abs(cx - PHYSICS_CONFIG.SHAFT_WIDTH * 0.5) < AIM_BONUS_CONFIG.MIN_OFFSET_FROM_CENTER_PX) continue;
    byId.set(b.id, b);
  }
  if (byId.size === 0) return null;

  const direct = new Set<number>();
  const bank = new Set<number>();
  const step = (AIM_BONUS_CONFIG.ANGLE_STEP_DEG * Math.PI) / 180;
  const min = (PHYSICS_CONFIG.MIN_AIM_DEG * Math.PI) / 180;
  const max = (PHYSICS_CONFIG.MAX_AIM_DEG * Math.PI) / 180;
  for (let a = min; a <= max + 1e-9; a += step) {
    const hit = preview(a);
    if (hit.impactBlockId !== null && byId.has(hit.impactBlockId)) direct.add(hit.impactBlockId);
    if (hit.impactBlockId === null && hit.secondImpactBlockId !== null && byId.has(hit.secondImpactBlockId)) {
      bank.add(hit.secondImpactBlockId);
    }
  }
  // Prefer crystals reachable both ways (a choice between a safe bullseye and a bank shot)
  const both = [...direct].filter((id) => bank.has(id));
  const pool = both.length > 0 ? both : [...new Set([...direct, ...bank])];
  if (pool.length === 0) return null;
  pool.sort((a, b) => a - b); // deterministic order before the random pick
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

/** Tracks the aimed blade of a launch until its first contact. */
export class AimShotTracker {
  private orbId: number | null = null;
  private walls = 0;
  private resolved = true;

  start(orbId: number): void {
    this.orbId = orbId;
    this.walls = 0;
    this.resolved = false;
  }

  /** True while the aimed blade hasn't touched anything but walls yet. */
  isPending(): boolean {
    return !this.resolved;
  }

  onWall(orbId: number): void {
    if (!this.resolved && orbId === this.orbId) this.walls++;
  }

  /** First non-wall contact (block, bumper, pickup, portal). Returns the bonus earned, if any. */
  onContact(orbId: number, block: BlockEntity | null, bullseyeId: number | null): AimBonusKind | null {
    if (this.resolved || orbId !== this.orbId) return null;
    this.resolved = true;
    if (!block || bullseyeId === null || block.id !== bullseyeId) return null;
    return this.walls > 0 ? 'bank' : 'bullseye';
  }

  cancel(): void {
    this.resolved = true;
  }
}

export function aimBonusCoins(recentRunEarnings: readonly number[], kind: AimBonusKind): number {
  const avg = recentRunEarnings.length
    ? recentRunEarnings.reduce((a, b) => a + b, 0) / recentRunEarnings.length
    : 0;
  const base = Math.max(AIM_BONUS_CONFIG.MIN_BULLSEYE_COINS, Math.round(avg * AIM_BONUS_CONFIG.BULLSEYE_SHARE_OF_AVG_RUN));
  return kind === 'bank' ? Math.round(base * AIM_BONUS_CONFIG.BANK_MULT) : base;
}
