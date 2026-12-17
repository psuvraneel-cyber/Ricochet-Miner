import {
  ARTIFACTS,
  type ArtifactId,
  type ArtifactSpec,
  calcRelicPotencyMult,
} from '../config/gameConfig';

export type ArtifactSynergyTag = 'explosive' | 'ricochet' | 'precision' | 'greed';

export const RELIC_REROLL_SHARDS = 1;

const ARTIFACT_SYNERGIES: Record<ArtifactId, ArtifactSynergyTag> = {
  chain_fork: 'precision',
  volatile_gold: 'explosive',
  twin_emitter: 'ricochet',
  kinetic_ramp: 'ricochet',
  vampiric_bounces: 'ricochet',
  prism_multiply: 'ricochet',
  boss_breaker: 'precision',
  magnetic_wake: 'greed',
  overclock_surge: 'explosive',
  precision_lens: 'precision',
};

export function getArtifactSynergy(id: ArtifactId): ArtifactSynergyTag {
  return ARTIFACT_SYNERGIES[id];
}

export class ArtifactSystem {
  private stacks = new Map<ArtifactId, number>();

  resetRun(): void {
    this.stacks.clear();
  }

  getStack(id: ArtifactId): number {
    return this.stacks.get(id) ?? 0;
  }

  addArtifact(id: ArtifactId): number {
    const spec = ARTIFACTS.find((a) => a.id === id);
    const max = spec?.maxStacks ?? 4;
    const next = Math.min(max, this.getStack(id) + 1);
    this.stacks.set(id, next);
    return next;
  }

  getAllStacks(): Partial<Record<ArtifactId, number>> {
    const out: Partial<Record<ArtifactId, number>> = {};
    for (const [id, count] of this.stacks.entries()) {
      if (count > 0) out[id] = count;
    }
    return out;
  }

  getActiveEntries(): Array<{ spec: ArtifactSpec; stacks: number }> {
    const list: Array<{ spec: ArtifactSpec; stacks: number }> = [];
    for (const spec of ARTIFACTS) {
      const count = this.getStack(spec.id);
      if (count > 0) list.push({ spec, stacks: count });
    }
    return list;
  }

  rollDraftChoices(count: number = 3, rng: () => number = Math.random): ArtifactSpec[] {
    return this.rollDraftChoicesExcluding(count, undefined, rng);
  }

  /** Rolls `count` choices avoiding `excludeIds` when enough alternatives exist (used for Shard rerolls). */
  rollDraftChoicesExcluding(
    count: number = 3,
    excludeIds?: readonly ArtifactId[],
    rng: () => number = Math.random
  ): ArtifactSpec[] {
    const eligible = ARTIFACTS.filter((a) => this.getStack(a.id) < a.maxStacks);
    const basePool = eligible.length >= count ? [...eligible] : [...ARTIFACTS];
    const excluded = excludeIds && excludeIds.length > 0 ? new Set(excludeIds) : null;
    const filtered = excluded ? basePool.filter((a) => !excluded.has(a.id)) : basePool;
    const pool = filtered.length >= count ? filtered : basePool;
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(count, pool.length));
  }

  /** Returns matching synergy tags already active from picked relics this run. */
  getActiveSynergyCounts(): Record<ArtifactSynergyTag, number> {
    const counts: Record<ArtifactSynergyTag, number> = {
      explosive: 0,
      ricochet: 0,
      precision: 0,
      greed: 0,
    };
    for (const [id, count] of this.stacks.entries()) {
      if (count > 0) {
        counts[ARTIFACT_SYNERGIES[id]] += count;
      }
    }
    return counts;
  }

  getPotencyMultiplier(relicForgeLevel: number): number {
    return calcRelicPotencyMult(relicForgeLevel);
  }
}
