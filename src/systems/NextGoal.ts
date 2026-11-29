import {
  ASCENSION_CONFIG,
  BIOMES,
  BOSS_CORE_HP_SCALE_BY_BIOME,
  calcBlockHP,
} from '../config/gameConfig';
import { i18n, type TranslationKey } from '../i18n/translations';
import type { SaveData } from '../sdk/SaveManager';
import { formatCompact } from '../utils/format';
import type { EconomySystem } from './EconomySystem';

export interface NextGoal {
  kind: 'boss' | 'blades' | 'depth';
  text: string;
  /** 0..1 completion. */
  progress: number;
}

/** Fraction of the active Boss Gate already destroyed (0 when untouched / no gate). */
export function bossGateDestroyedFraction(save: SaveData): number {
  const gateBiome = save.unlockedBiomeIndex;
  const saved = save.bossGateHpByBiome[gateBiome];
  if (!saved || saved.length === 0) return 0;
  const gateDepth = BIOMES[gateBiome + 1]?.startDepthM ?? ASCENSION_CONFIG.FINAL_GATE_DEPTH_M;
  const coreMax = Math.max(
    1,
    Math.floor(calcBlockHP(gateDepth, 'boss_core', save.ascensionTier) * (BOSS_CORE_HP_SCALE_BY_BIOME[gateBiome] ?? 1))
  );
  let left = 0;
  for (let i = 0; i < 3; i++) {
    const hp = saved[i];
    // -1 = core never hit this session (full HP)
    left += typeof hp === 'number' && hp >= 0 ? Math.min(hp, coreMax) : coreMax;
  }
  return Math.max(0, Math.min(1, 1 - left / (coreMax * 3)));
}

/**
 * The single most compelling "one more run" goal (Zeigarnik hook): finish a damaged boss,
 * then reach the next blade, then push toward the next biome.
 */
export function computeNextGoal(save: SaveData, economy: EconomySystem): NextGoal {
  const destroyed = bossGateDestroyedFraction(save);
  if (destroyed > 0.01) {
    const pct = Math.min(99, Math.floor(destroyed * 100));
    return { kind: 'boss', text: i18n.t('goal_boss_fmt').replace('{pct}', String(pct)), progress: destroyed };
  }
  if (!economy.isMaxLevel(save, 'multiorb')) {
    const cost = economy.getUpgradeCost(save, 'multiorb');
    const missing = Math.max(0, Math.ceil(cost - save.coins));
    const blades = economy.getLevel(save, 'multiorb') + 1;
    if (missing > 0) {
      return {
        kind: 'blades',
        text: i18n.t('goal_blades_fmt').replace('{n}', formatCompact(missing)).replace('{k}', String(blades)),
        progress: Math.max(0, Math.min(1, save.coins / Math.max(1, cost))),
      };
    }
  }
  const next = BIOMES[save.unlockedBiomeIndex + 1];
  const target = next?.startDepthM ?? ASCENSION_CONFIG.FINAL_GATE_DEPTH_M;
  const name = next ? i18n.t(next.nameKey as TranslationKey) : i18n.t('boss_gate');
  const remaining = Math.max(0, Math.ceil(target - save.maxDepthMeters));
  return {
    kind: 'depth',
    text: i18n.t('goal_depth_fmt').replace('{m}', String(remaining)).replace('{biome}', name),
    progress: Math.max(0, Math.min(1, save.maxDepthMeters / Math.max(1, target))),
  };
}
