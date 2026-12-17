import {
  UPGRADES,
  calcDrillDamage,
  calcLuckWeights,
  calcMaxBounces,
  calcOrbRadius,
  calcOreValueMultiplier,
  type UpgradeId,
} from '../config/gameConfig';
import type { SaveData } from '../sdk/SaveManager';
import type { EconomySystem } from './EconomySystem';

export type QuickChipRole = 'spike' | 'value' | 'cheap' | 'fill';

export interface QuickUpgradeChip {
  id: UpgradeId;
  role: QuickChipRole;
  level: number;
  cost: number;
  affordable: boolean;
  /** 0..1 progress of current coins toward the cost (1 when affordable). */
  progress: number;
  /** Short localized stat label, e.g. "DMG", "BNC". */
  statTag: string;
  /** Compact before -> after stat text, e.g. "20 → 34". */
  delta: string;
  /** Keyboard shortcut shown on the chip (desktop strip). */
  hotkey?: string;
}

export function getUpgradeShortTag(id: UpgradeId): string {
  switch (id) {
    case 'damage':
      return 'DMG';
    case 'bounces':
      return 'BNC';
    case 'multiorb':
      return 'BLD';
    case 'orbsize':
      return 'SIZE';
    case 'luck':
      return 'TNT%';
    case 'orevalue':
      return 'COIN';
    case 'dronebay':
      return 'DRONE';
    case 'relicforge':
      return 'RELIC';
    case 'overclockcore':
      return 'OC';
  }
}

/** Relative value weights (lower = better buy for its cost); mirrors the playtest bot's priorities. */
const VALUE_WEIGHT: Partial<Record<UpgradeId, number>> = {
  multiorb: 0.55,
  damage: 0.65,
  orevalue: 0.72,
  bounces: 0.85,
  dronebay: 0.95,
  overclockcore: 0.95,
};

function fmt(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}K`;
  return n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
}

export function describeUpgradeDelta(save: SaveData, id: UpgradeId, level: number): string {
  const next = level + 1;
  switch (id) {
    case 'damage':
      return `${fmt(calcDrillDamage(level, save.prestigeLevel, save.ascensionTier))} → ${fmt(
        calcDrillDamage(next, save.prestigeLevel, save.ascensionTier)
      )}`;
    case 'bounces':
      return `${calcMaxBounces(level)} → ${calcMaxBounces(next)}`;
    case 'multiorb':
      return `${level} → ${next}`;
    case 'orbsize':
      return `${Math.round(calcOrbRadius(level))} → ${Math.round(calcOrbRadius(next))}`;
    case 'orevalue':
      return `×${calcOreValueMultiplier(level).toFixed(1)} → ×${calcOreValueMultiplier(next).toFixed(1)}`;
    case 'luck':
      return `${Math.round(calcLuckWeights(level).tntChance * 100)}% → ${Math.round(calcLuckWeights(next).tntChance * 100)}%`;
    default:
      return `Lv ${level} → ${next}`;
  }
}

/**
 * Picks up to `max` one-tap upgrade chips: the next big spike (Multi-Orb) as a dangling goal,
 * the best-value affordable buy, and the cheapest affordable buy, then fills with the cheapest
 * remaining. Affordable chips sort first.
 */
export function pickQuickUpgrades(
  save: SaveData,
  economy: EconomySystem,
  max: number = 3,
  allowed?: readonly UpgradeId[]
): QuickUpgradeChip[] {
  const open = UPGRADES.filter((u) => !economy.isMaxLevel(save, u.id) && (!allowed || allowed.includes(u.id))).map((u) => {
    const level = economy.getLevel(save, u.id);
    const cost = economy.getUpgradeCost(save, u.id);
    return { id: u.id, level, cost, affordable: save.coins >= cost };
  });
  const picked = new Map<UpgradeId, QuickChipRole>();
  const take = (id: UpgradeId | undefined, role: QuickChipRole) => {
    if (id && !picked.has(id) && picked.size < max) picked.set(id, role);
  };

  take(open.find((o) => o.id === 'multiorb')?.id, 'spike');
  const affordable = open.filter((o) => o.affordable);
  take(
    [...affordable]
      .filter((o) => !picked.has(o.id))
      .sort((a, b) => a.cost * (VALUE_WEIGHT[a.id] ?? 1.1) - b.cost * (VALUE_WEIGHT[b.id] ?? 1.1))[0]?.id,
    'value'
  );
  take([...affordable].filter((o) => !picked.has(o.id)).sort((a, b) => a.cost - b.cost)[0]?.id, 'cheap');
  for (const o of [...open].sort((a, b) => a.cost - b.cost)) take(o.id, 'fill');

  return open
    .filter((o) => picked.has(o.id))
    .map((o) => ({
      id: o.id,
      role: picked.get(o.id)!,
      level: o.level,
      cost: o.cost,
      affordable: o.affordable,
      progress: o.affordable ? 1 : Math.max(0, Math.min(1, save.coins / Math.max(1, o.cost))),
      statTag: getUpgradeShortTag(o.id),
      delta: describeUpgradeDelta(save, o.id, o.level),
    }))
    .sort((a, b) => Number(b.affordable) - Number(a.affordable) || a.cost - b.cost);
}

/** Fixed rows for the six core upgrades in shop order, labelled with their 1-6 hotkeys. */
export function pickCoreUpgrades(save: SaveData, economy: EconomySystem, allowed?: readonly UpgradeId[]): QuickUpgradeChip[] {
  const specs = allowed ? UPGRADES.filter((u) => allowed.includes(u.id)) : UPGRADES.slice(0, 6);
  return specs.map((u, i) => {
    const level = economy.getLevel(save, u.id);
    const maxed = economy.isMaxLevel(save, u.id);
    const cost = maxed ? 0 : economy.getUpgradeCost(save, u.id);
    const affordable = !maxed && save.coins >= cost;
    return {
      id: u.id,
      role: 'fill' as const,
      level,
      cost,
      affordable,
      progress: affordable ? 1 : maxed ? 0 : Math.max(0, Math.min(1, save.coins / Math.max(1, cost))),
      statTag: getUpgradeShortTag(u.id),
      delta: maxed ? 'MAX' : describeUpgradeDelta(save, u.id, level),
      hotkey: String(i + 1),
    };
  });
}
