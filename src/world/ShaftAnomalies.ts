import type { TranslationKey } from '../i18n/translations';

export type ShaftAnomalyId =
  | 'tnt_frenzy'
  | 'rich_vein'
  | 'pinball_mania'
  | 'low_gravity'
  | 'prism_surge';

export interface ShaftAnomalySpec {
  id: ShaftAnomalyId;
  nameKey: TranslationKey;
  descKey: TranslationKey;
  accentColor: string;
  tntBonus: number;
  tntRadiusMult: number;
  oreBoost: number;
  bumperBonus: number;
  ringBonus: number;
  geodeBonus: number;
  splitterBonus: number;
  gravityMult: number;
  bonusBounces: number;
}

export const SHAFT_ANOMALIES: readonly ShaftAnomalySpec[] = [
  {
    id: 'tnt_frenzy',
    nameKey: 'anomaly_tnt_name',
    descKey: 'anomaly_tnt_desc',
    accentColor: '#fb923c',
    tntBonus: 0.08,
    tntRadiusMult: 1.18,
    oreBoost: 0,
    bumperBonus: 0,
    ringBonus: 0,
    geodeBonus: 0,
    splitterBonus: 0,
    gravityMult: 1,
    bonusBounces: 0,
  },
  {
    id: 'rich_vein',
    nameKey: 'anomaly_vein_name',
    descKey: 'anomaly_vein_desc',
    accentColor: '#fbbf24',
    tntBonus: 0,
    tntRadiusMult: 1,
    oreBoost: 0.16,
    bumperBonus: 0,
    ringBonus: 0,
    geodeBonus: 0.04,
    splitterBonus: 0,
    gravityMult: 1,
    bonusBounces: 0,
  },
  {
    id: 'pinball_mania',
    nameKey: 'anomaly_pinball_name',
    descKey: 'anomaly_pinball_desc',
    accentColor: '#22d3ee',
    tntBonus: 0,
    tntRadiusMult: 1,
    oreBoost: 0,
    bumperBonus: 0.07,
    ringBonus: 0.05,
    geodeBonus: 0,
    splitterBonus: 0,
    gravityMult: 1,
    bonusBounces: 0,
  },
  {
    id: 'low_gravity',
    nameKey: 'anomaly_lowgrav_name',
    descKey: 'anomaly_lowgrav_desc',
    accentColor: '#a78bfa',
    tntBonus: 0,
    tntRadiusMult: 1,
    oreBoost: 0.05,
    bumperBonus: 0.03,
    ringBonus: 0.03,
    geodeBonus: 0,
    splitterBonus: 0,
    gravityMult: 0.62,
    bonusBounces: 0,
  },
  {
    id: 'prism_surge',
    nameKey: 'anomaly_prism_name',
    descKey: 'anomaly_prism_desc',
    accentColor: '#e879f9',
    tntBonus: 0,
    tntRadiusMult: 1,
    oreBoost: 0,
    bumperBonus: 0,
    ringBonus: 0,
    geodeBonus: 0.03,
    splitterBonus: 0.06,
    gravityMult: 1,
    bonusBounces: 2,
  },
];

/**
 * Picks a deterministic Shaft Anomaly for a run (starts after onboarding runs so new players
 * learn the base shaft first). ~65% of eligible runs roll an anomaly; 35% stay classic.
 */
export function rollShaftAnomaly(
  runsCompleted: number,
  seed: number | undefined,
  isGoldRush: boolean
): ShaftAnomalySpec | null {
  if (isGoldRush || runsCompleted < 3 || seed === undefined) return null;
  // Mix seed with golden ratio constant
  const h = (Math.imul(seed ^ 0x9e3779b9, 2246822519) >>> 0) % 100;
  if (h >= 65) return null;
  const idx = ((seed >>> 3) + runsCompleted) % SHAFT_ANOMALIES.length;
  return SHAFT_ANOMALIES[idx] ?? null;
}
