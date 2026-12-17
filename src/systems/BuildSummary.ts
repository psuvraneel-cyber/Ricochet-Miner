import {
  calcDrillDamage,
  calcLuckWeights,
  calcMaxBounces,
  calcMultiOrbCount,
  calcOrbRadius,
  calcOreValueMultiplier,
  getAscensionCoinMultiplier,
  type SkinSpec,
} from '../config/gameConfig';
import type { SaveData } from '../sdk/SaveManager';
import type { ArtifactSynergyTag, ArtifactSystem } from './ArtifactSystem';

export interface RigBuildSummary {
  damage: number;
  bounces: number;
  blades: number;
  orbRadiusPx: number;
  critPct: number;
  coinMult: number;
  tntPct: number;
  relicCount: number;
  synergies: Record<ArtifactSynergyTag, number>;
}

/** Computes effective combat & economy stats from save upgrades, ascension tier, equipped skin, and active run relics. */
export function computeRigBuildSummary(
  save: SaveData,
  artifacts: ArtifactSystem,
  skin: SkinSpec
): RigBuildSummary {
  const passiveId = skin.passiveId;
  const damage = calcDrillDamage(save.upgrades.damage, save.prestigeLevel, save.ascensionTier);
  const bounces = calcMaxBounces(save.upgrades.bounces);
  const blades = calcMultiOrbCount(save.upgrades.multiorb);
  const orbRadiusPx = Math.round(calcOrbRadius(save.upgrades.orbsize));
  const potency = artifacts.getPotencyMultiplier(save.upgrades.relicforge ?? 1);
  const lensStacks = artifacts.getStack('precision_lens');
  const crit = lensStacks > 0 ? Math.min(0.65, lensStacks * 0.2 * potency) : 0;

  let coinMult =
    calcOreValueMultiplier(save.upgrades.orevalue) * getAscensionCoinMultiplier(save.ascensionTier);
  if (passiveId === 'prospectors_teeth') coinMult *= 1.2;
  else if (passiveId === 'midas_magnetism') coinMult *= 1.15;

  const tntPct = Math.round(calcLuckWeights(save.upgrades.luck).tntChance * 100);
  const synergies = artifacts.getActiveSynergyCounts();
  const relicCount = Object.values(artifacts.getAllStacks()).reduce((acc, n) => acc + (n ?? 0), 0);

  return {
    damage: Math.round(damage),
    bounces: Math.max(1, bounces),
    blades,
    orbRadiusPx,
    critPct: Math.min(100, Math.round(crit * 100)),
    coinMult: Math.round(coinMult * 10) / 10,
    tntPct,
    relicCount,
    synergies,
  };
}
