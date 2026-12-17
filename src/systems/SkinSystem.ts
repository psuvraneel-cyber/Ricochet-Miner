import { BIOMES, SKINS, type SkinSpec } from '../config/gameConfig';
import type { SaveData } from '../sdk/SaveManager';

export class SkinSystem {
  getEquippedSkin(save: SaveData): SkinSpec {
    return SKINS.find((s) => s.id === save.equippedSkin) ?? SKINS[0];
  }

  checkAndUnlockEligibleSkins(save: SaveData): string[] {
    const newlyUnlocked: string[] = [];
    for (const skin of SKINS) {
      if (save.unlockedSkins.includes(skin.id)) continue;

      if (
        skin.category === 'milestone' &&
        typeof skin.unlockBiomeIndex === 'number' &&
        save.unlockedBiomeIndex >= skin.unlockBiomeIndex
      ) {
        save.unlockedSkins.push(skin.id);
        newlyUnlocked.push(skin.id);
      } else if (
        skin.category === 'mastery' &&
        skin.masteryStat &&
        typeof skin.masteryTarget === 'number' &&
        save.stats[skin.masteryStat] >= skin.masteryTarget
      ) {
        save.unlockedSkins.push(skin.id);
        newlyUnlocked.push(skin.id);
      }
    }
    return newlyUnlocked;
  }

  /** Progress toward a locked skin's unlock condition (null when unlocked / no measurable goal). */
  getUnlockProgress(save: SaveData, skin: SkinSpec): { progress: number; current: number; target: number; unit: 'm' | 'stat' | 'coins' } | null {
    if (save.unlockedSkins.includes(skin.id)) return null;
    if (skin.category === 'mastery' && skin.masteryStat && typeof skin.masteryTarget === 'number') {
      const cur = save.stats[skin.masteryStat] ?? 0;
      return { progress: cur / skin.masteryTarget, current: cur, target: skin.masteryTarget, unit: 'stat' };
    }
    if (skin.category === 'milestone' && typeof skin.unlockBiomeIndex === 'number') {
      const depth = BIOMES[skin.unlockBiomeIndex]?.startDepthM ?? 0;
      if (depth <= 0) return null;
      const cur = Math.floor(save.maxDepthMeters);
      return { progress: cur / depth, current: cur, target: depth, unit: 'm' };
    }
    if (skin.coinCost) {
      return { progress: save.coins / skin.coinCost, current: Math.floor(save.coins), target: skin.coinCost, unit: 'coins' };
    }
    return null;
  }

  equipSkin(save: SaveData, skinId: string): boolean {
    if (!save.unlockedSkins.includes(skinId)) return false;
    save.equippedSkin = skinId;
    return true;
  }

  unlockWithCoins(save: SaveData, skinId: string): boolean {
    const skin = SKINS.find((s) => s.id === skinId);
    if (!skin || save.unlockedSkins.includes(skinId) || !skin.coinCost) return false;
    if (save.coins < skin.coinCost) return false;
    save.coins -= skin.coinCost;
    save.unlockedSkins.push(skinId);
    save.equippedSkin = skinId;
    return true;
  }

  getShardUnlockCost(skin: SkinSpec): number {
    if (skin.id === 'steel_sawblade') return 0;
    if (skin.id === 'void_reaper') return 15;
    if (skin.category === 'coin_or_ad') return 8;
    return 10;
  }

  canUnlockWithShards(save: SaveData, skinId: string): boolean {
    const skin = SKINS.find((s) => s.id === skinId);
    if (!skin || save.unlockedSkins.includes(skinId) || skin.id === 'steel_sawblade') return false;
    return save.shards >= this.getShardUnlockCost(skin);
  }

  unlockWithShards(save: SaveData, skinId: string): boolean {
    const skin = SKINS.find((s) => s.id === skinId);
    if (!skin || save.unlockedSkins.includes(skinId) || skin.id === 'steel_sawblade') return false;
    const cost = this.getShardUnlockCost(skin);
    if (save.shards < cost) return false;
    save.shards -= cost;
    save.unlockedSkins.push(skinId);
    save.equippedSkin = skinId;
    return true;
  }

  addRvProgress(save: SaveData, skinId: string): boolean {
    const skin = SKINS.find((s) => s.id === skinId);
    if (!skin || save.unlockedSkins.includes(skinId) || !skin.rvCost) return false;
    const prev = save.skinRvProgress[skinId] ?? 0;
    const next = prev + 1;
    save.skinRvProgress[skinId] = next;
    if (next >= skin.rvCost) {
      save.unlockedSkins.push(skinId);
      save.equippedSkin = skinId;
      return true;
    }
    return false;
  }
}
