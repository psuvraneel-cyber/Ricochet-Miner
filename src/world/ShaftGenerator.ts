import {
  ASCENSION_CONFIG,
  BIOMES,
  BOSS_CORE_HP_SCALE_BY_BIOME,
  FIRST_VAULT_DEPTH_M,
  PHYSICS_CONFIG,
  VAULT_INTERVAL_METERS,
  calcBlockHP,
  calcLuckWeights,
  type EntityKind,
} from '../config/gameConfig';
import { SeededRNG } from '../utils/math';
import type { BlockEntity } from './Entities';

export interface ShaftGeneratorOptions {
  baseRowOffset: number;
  luckLevel: number;
  bossGateHpByBiome: Record<number, number[]>;
  unlockedBiomeIndex: number;
  ascensionTier?: number;
  seed?: number;
  /** Spawn the guaranteed TNT/gold starter cluster below the turret (default true). */
  ftueCluster?: boolean;
  /** Extra probability band converted to ore in procedural rows (Daily Gold Rush). */
  oreBoost?: number;
  /** Anomaly spawn bonuses (only applied after onboarding). */
  tntBonus?: number;
  bumperBonus?: number;
  splitterBonus?: number;
  ringBonus?: number;
  geodeBonus?: number;
  /** Toggle curated setpiece chambers (default true when introStage is undefined). */
  enableSetpieces?: boolean;
  /** First-session extra vault at this depth (so a new player's first relic draft comes on time). */
  earlyVaultDepthM?: number;
  /**
   * First-session intro stage (runs completed): one new thing at a time. Bumpers from stage 2,
   * pickups and granite from stage 4. undefined = everything.
   */
  introStage?: number;
  /** No Overclock pickups (new players don't have Overclock yet): they become magnets. */
  noOverclockPickups?: boolean;
}

export class ShaftGenerator {
  private nextEntityId = 1;
  private generatedChunks = new Set<number>();
  private rng: SeededRNG;
  private options: ShaftGeneratorOptions;
  private spawnedBossGates = new Set<number>();
  private lastPickupRow = -10;
  private lastRingRow = -10;

  constructor(options: ShaftGeneratorOptions) {
    this.options = options;
    this.rng = new SeededRNG(options.seed ?? 0x5249434f);
  }

  updateOptions(partial: Partial<ShaftGeneratorOptions>): void {
    Object.assign(this.options, partial);
  }

  reset(options: ShaftGeneratorOptions): void {
    this.nextEntityId = 1;
    this.generatedChunks.clear();
    this.spawnedBossGates.clear();
    this.lastPickupRow = -10;
    this.lastRingRow = -10;
    this.options = options;
    this.rng = new SeededRNG(options.seed ?? 0x5249434f);
  }

  ensureChunksUpToRow(maxRow: number, entities: BlockEntity[]): void {
    const maxChunk = Math.floor(maxRow / PHYSICS_CONFIG.CHUNK_ROWS);
    for (let c = 0; c <= maxChunk; c++) {
      if (!this.generatedChunks.has(c)) {
        this.generatedChunks.add(c);
        this.generateChunk(c, entities);
      }
    }
  }

  private isBossOrVaultRow(row: number): boolean {
    const globalRow = this.options.baseRowOffset + row;
    const depthMeters = globalRow * PHYSICS_CONFIG.METERS_PER_ROW;
    const activeGateBiomeIdx = this.options.unlockedBiomeIndex;
    const nextBiome = BIOMES[activeGateBiomeIdx + 1];
    const gateDepthM = nextBiome
      ? nextBiome.startDepthM
      : activeGateBiomeIdx === ASCENSION_CONFIG.FINAL_BIOME_INDEX
      ? ASCENSION_CONFIG.FINAL_GATE_DEPTH_M
      : null;
    if (
      gateDepthM !== null &&
      depthMeters >= gateDepthM &&
      depthMeters < gateDepthM + PHYSICS_CONFIG.METERS_PER_ROW
    ) {
      return true;
    }
    const prevDepth = (globalRow - 1) * PHYSICS_CONFIG.METERS_PER_ROW;
    return (
      globalRow > 8 &&
      (Math.floor(depthMeters / VAULT_INTERVAL_METERS) > Math.floor(prevDepth / VAULT_INTERVAL_METERS) ||
        (depthMeters >= FIRST_VAULT_DEPTH_M && prevDepth < FIRST_VAULT_DEPTH_M) ||
        (this.options.earlyVaultDepthM !== undefined &&
          depthMeters >= this.options.earlyVaultDepthM &&
          prevDepth < this.options.earlyVaultDepthM))
    );
  }

  private generateChunk(chunkIndex: number, entities: BlockEntity[]): void {
    const startRow = chunkIndex * PHYSICS_CONFIG.CHUNK_ROWS;
    const endRow = startRow + PHYSICS_CONFIG.CHUNK_ROWS - 1;
    const baseLuck = calcLuckWeights(this.options.luckLevel);
    const tntChance = baseLuck.tntChance + (this.options.tntBonus ?? 0);
    const bumperChance = baseLuck.bumperChance + (this.options.bumperBonus ?? 0);
    const stage = this.options.introStage;

    // Reserve top 3 rows of chunk 0 for launcher clearance, and keep Row 3 completely empty on Run 1 FTUE
    const ftue = this.options.ftueCluster !== false;
    const isFirstRunFtueChunk = ftue && chunkIndex === 0 && this.options.baseRowOffset === 0;
    const firstPlayableRow = chunkIndex === 0 ? (isFirstRunFtueChunk ? 4 : 3) : startRow;

    // Curated micro-setpieces in chunks >= 1 (also enabled for Run 2/3 onboarding pockets)
    const setpieceRows = new Set<number>();
    if (
      chunkIndex >= 1 &&
      (stage === undefined || stage >= 1) &&
      this.options.enableSetpieces !== false &&
      this.rng.next() < (stage === undefined ? 0.62 : 0.72)
    ) {
      const candidateStart = startRow + 3;
      if (
        candidateStart + 2 <= endRow &&
        !this.isBossOrVaultRow(candidateStart) &&
        !this.isBossOrVaultRow(candidateStart + 1) &&
        !this.isBossOrVaultRow(candidateStart + 2)
      ) {
        const gRow = this.options.baseRowOffset + candidateStart;
        const setBiome = this.getBiomeForRow(gRow);
        this.spawnCuratedSetpiece(candidateStart, setBiome.index, entities, stage);
        setpieceRows.add(candidateStart);
        setpieceRows.add(candidateStart + 1);
        setpieceRows.add(candidateStart + 2);
      }
    }

    for (let row = firstPlayableRow; row <= endRow; row++) {
      if (isFirstRunFtueChunk && row <= 3) continue;
      if (setpieceRows.has(row)) continue;
      const globalRow = this.options.baseRowOffset + row;
      const depthMeters = globalRow * PHYSICS_CONFIG.METERS_PER_ROW;
      const biome = this.getBiomeForRow(globalRow);

      // Check if this row is the active Bedrock Boss Gate boundary (1 gate milestone per run)
      const activeGateBiomeIdx = this.options.unlockedBiomeIndex;
      const nextBiome = BIOMES[activeGateBiomeIdx + 1];
      const gateDepthM = nextBiome
        ? nextBiome.startDepthM
        : activeGateBiomeIdx === ASCENSION_CONFIG.FINAL_BIOME_INDEX
        ? ASCENSION_CONFIG.FINAL_GATE_DEPTH_M
        : null;
      if (
        gateDepthM !== null &&
        depthMeters >= gateDepthM &&
        depthMeters < gateDepthM + PHYSICS_CONFIG.METERS_PER_ROW &&
        !this.spawnedBossGates.has(activeGateBiomeIdx)
      ) {
        this.spawnedBossGates.add(activeGateBiomeIdx);
        this.spawnBossGate(row, depthMeters, activeGateBiomeIdx, entities);
        continue;
      }

      // Guaranteed FTUE Run-1 TNT + Gold cluster right below launcher in chunk 0
      if (isFirstRunFtueChunk && row >= 4 && row <= 6) {
        this.spawnFtueRow(row, depthMeters, biome.index, entities);
        continue;
      }

      // Vault Chest every 50m (every 20 rows)
      const prevDepth = (globalRow - 1) * PHYSICS_CONFIG.METERS_PER_ROW;
      const isVaultRow =
        globalRow > 8 &&
        (Math.floor(depthMeters / VAULT_INTERVAL_METERS) > Math.floor(prevDepth / VAULT_INTERVAL_METERS) ||
          (depthMeters >= FIRST_VAULT_DEPTH_M && prevDepth < FIRST_VAULT_DEPTH_M) ||
          (this.options.earlyVaultDepthM !== undefined &&
            depthMeters >= this.options.earlyVaultDepthM &&
            prevDepth < this.options.earlyVaultDepthM));

      if (isVaultRow) {
        const vaultCol = this.rng.int(2, PHYSICS_CONFIG.GRID_COLS - 4);
        entities.push(this.createBlock('vault', vaultCol, row, depthMeters, biome.index, 2));
        for (let col = 0; col < PHYSICS_CONFIG.GRID_COLS; col++) {
          if (col === vaultCol || col === vaultCol + 1) continue;
          if (this.rng.next() < 0.45) {
            entities.push(this.createBlock('ore', col, row, depthMeters, biome.index));
          }
        }
        continue;
      }

      // Standard procedural row
      const rowDensity = Math.min(0.72, 0.48 + biome.index * 0.04);
      let spawnedPortalInRow = false;
      let spawnedPickupInRow = false;
      let spawnedRingInRow = false;

      for (let col = 0; col < PHYSICS_CONFIG.GRID_COLS; col++) {
        if (this.rng.next() > rowDensity) {
          if (
            stage === undefined &&
            row >= 9 &&
            !spawnedRingInRow &&
            row - this.lastRingRow >= 7 &&
            this.rng.next() < 0.14 + (this.options.ringBonus ?? 0)
          ) {
            spawnedRingInRow = true;
            this.lastRingRow = row;
            entities.push(this.createBlock('power_ring', col, row, depthMeters, biome.index));
            continue;
          }
          if (
            row >= 7 &&
            !spawnedPickupInRow &&
            row - this.lastPickupRow >= 5 &&
            this.rng.next() < 0.085
          ) {
            spawnedPickupInRow = true;
            this.lastPickupRow = row;
            const pRoll = this.rng.next();
            let pickupKind: EntityKind =
              pRoll < 0.4 ? 'pickup_split' : pRoll < 0.75 ? 'pickup_magnet' : 'pickup_overclock';
            if (pickupKind === 'pickup_overclock' && this.options.noOverclockPickups) pickupKind = 'pickup_magnet';
            if (stage === undefined || stage >= 4) {
              entities.push(this.createBlock(pickupKind, col, row, depthMeters, biome.index));
            }
          }
          continue;
        }

        const roll = this.rng.next();
        let kind: EntityKind = 'strata';
        const splitterBand = 0.06 + (this.options.splitterBonus ?? 0);
        const geodeBand = stage === undefined ? 0.042 + (this.options.geodeBonus ?? 0) : 0;

        if (roll < tntChance) {
          kind = 'tnt';
        } else if (roll < tntChance + bumperChance) {
          kind = 'bumper';
        } else if (biome.index >= 1 && roll < tntChance + bumperChance + splitterBand) {
          kind = 'splitter';
        } else if (biome.index >= 2 && roll < tntChance + bumperChance + splitterBand + 0.05) {
          kind = 'laser';
        } else if (biome.index >= 3 && roll < tntChance + bumperChance + splitterBand + 0.12) {
          kind = 'frost';
        } else if (biome.index >= 4 && !spawnedPortalInRow && roll < tntChance + bumperChance + splitterBand + 0.16) {
          spawnedPortalInRow = true;
          this.spawnPortalPair(col, row, depthMeters, biome.index, entities);
          continue;
        } else if (roll < tntChance + bumperChance + splitterBand + 0.31 + (this.options.oreBoost ?? 0)) {
          kind = 'ore';
        } else if (geodeBand > 0 && roll < tntChance + bumperChance + splitterBand + 0.31 + (this.options.oreBoost ?? 0) + geodeBand) {
          kind = 'geode';
        } else if (depthMeters >= 60 && roll < tntChance + bumperChance + splitterBand + 0.50) {
          kind = 'granite';
        } else {
          kind = 'strata';
        }

        if (stage !== undefined) {
          if (kind === 'bumper' && stage < 1) kind = 'strata';
          if (kind === 'granite' && stage < 3) kind = 'strata';
        }
        entities.push(this.createBlock(kind, col, row, depthMeters, biome.index));
      }
    }
  }

  /**
   * Handcrafted 3-row pinball/mining encounters that break up random noise with readable,
   * bank-shot-rewarding puzzles (Gold Seams, Powder Keg Pockets, Pinball Funnels, Prism Chambers).
   */
  private spawnCuratedSetpiece(
    startRow: number,
    biomeIndex: number,
    entities: BlockEntity[],
    introStage?: number
  ): void {
    const maxKind = introStage !== undefined ? (introStage >= 2 ? 3 : 2) : biomeIndex >= 2 ? 5 : biomeIndex >= 1 ? 4 : 3;
    const rawChoice = this.rng.int(0, maxKind - 1);
    // Keep stage 1 focused on Powder Keg Pocket (0) or Diagonal Gold Seam (2)
    const choice = introStage === 1 && rawChoice === 1 ? 2 : rawChoice;
    const center = this.rng.int(3, 5);
    const depthAt = (r: number) => (this.options.baseRowOffset + r) * PHYSICS_CONFIG.METERS_PER_ROW;
    const put = (kind: EntityKind, col: number, row: number) => {
      if (col < 0 || col >= PHYSICS_CONFIG.GRID_COLS) return;
      let resolvedKind: EntityKind = kind;
      if (introStage !== undefined) {
        if (resolvedKind === 'power_ring') return;
        if (resolvedKind === 'geode') resolvedKind = 'ore';
      }
      entities.push(this.createBlock(resolvedKind, col, row, depthAt(row), biomeIndex));
    };

    if (choice === 0) {
      // Powder Keg Pocket: protective outer blocks with a central TNT + Geode + Ore blast room
      put('strata', center - 2, startRow);
      put('ore', center - 1, startRow);
      put('ore', center + 1, startRow);
      put('strata', center + 2, startRow);

      put('ore', center - 2, startRow + 1);
      put('tnt', center - 1, startRow + 1);
      put('geode', center, startRow + 1);
      put('tnt', center + 1, startRow + 1);
      put('ore', center + 2, startRow + 1);

      put('bumper', center - 2, startRow + 2);
      put('ore', center, startRow + 2);
      put('bumper', center + 2, startRow + 2);
    } else if (choice === 1) {
      // Pinball Funnel: Power Ring above twin bumpers guarding an ore/geode diamond
      put('power_ring', center, startRow);
      put('ore', center - 2, startRow);
      put('ore', center + 2, startRow);

      put('bumper', center - 1, startRow + 1);
      put('geode', center, startRow + 1);
      put('bumper', center + 1, startRow + 1);

      put('ore', center - 2, startRow + 2);
      put('tnt', center, startRow + 2);
      put('ore', center + 2, startRow + 2);
    } else if (choice === 2) {
      // Diagonal Gold Mineral Seam inviting a satisfying angled cleave
      const dir = this.rng.next() < 0.5 ? 1 : -1;
      const startCol = dir > 0 ? 1 : 7;
      for (let i = 0; i < 3; i++) {
        const r = startRow + i;
        const c = clampCol(startCol + dir * i * 2);
        put(i === 1 ? 'geode' : 'ore', c, r);
        put('ore', clampCol(c + dir), r);
        put('strata', clampCol(c - dir * 2), r);
      }
    } else if (choice === 3) {
      // Crystal Prism Sanctuary (Biome 1+)
      put('power_ring', center, startRow);
      put('ore', center - 1, startRow + 1);
      put('splitter', center, startRow + 1);
      put('ore', center + 1, startRow + 1);
      put('tnt', center - 2, startRow + 2);
      put('ore', center, startRow + 2);
      put('tnt', center + 2, startRow + 2);
    } else {
      // Laser Crossfire Row (Biome 2+)
      put('ore', center - 3, startRow);
      put('tnt', center - 1, startRow);
      put('laser', center, startRow);
      put('ore', center + 2, startRow);
      put('geode', center - 2, startRow + 1);
      put('bumper', center + 1, startRow + 1);
      put('ore', center - 1, startRow + 2);
      put('tnt', center + 2, startRow + 2);
    }
  }

  private spawnFtueRow(row: number, depthMeters: number, biomeIndex: number, entities: BlockEntity[]): void {
    // Rich, high-satisfaction opening layout: center TNT flanked by gold ore & strata
    if (row === 4) {
      entities.push(this.createBlock('strata', 2, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('ore', 3, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('ore', 5, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('strata', 6, row, depthMeters, biomeIndex));
    } else if (row === 5) {
      entities.push(this.createBlock('strata', 2, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('ore', 3, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('tnt', 4, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('ore', 5, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('strata', 6, row, depthMeters, biomeIndex));
    } else if (row === 6) {
      entities.push(this.createBlock('strata', 1, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('strata', 3, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('bumper', 4, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('strata', 5, row, depthMeters, biomeIndex));
      entities.push(this.createBlock('strata', 7, row, depthMeters, biomeIndex));
    }
  }

  private spawnBossGate(row: number, depthMeters: number, biomeIndex: number, entities: BlockEntity[]): void {
    const coreCols = [1, 4, 7];
    const savedHps = this.options.bossGateHpByBiome[biomeIndex];
    const hpScale = BOSS_CORE_HP_SCALE_BY_BIOME[biomeIndex] ?? 1;
    const fullCoreHp = Math.max(1, Math.floor(calcBlockHP(depthMeters, 'boss_core', this.options.ascensionTier ?? 0) * hpScale));

    for (let col = 0; col < PHYSICS_CONFIG.GRID_COLS; col++) {
      const coreIdx = coreCols.indexOf(col);
      if (coreIdx !== -1) {
        // -1 is ProgressionSystem's "never hit" sentinel: such a core is untouched (full HP),
        // not destroyed (previously it spawned as indestructible armor, deleting the core).
        const saved = savedHps?.[coreIdx];
        const hp = typeof saved === 'number' && saved >= 0 ? Math.min(saved, fullCoreHp) : fullCoreHp;
        if (hp > 0) {
          const core = this.createBlock('boss_core', col, row, depthMeters, biomeIndex);
          core.hp = hp;
          core.maxHp = fullCoreHp;
          core.bossCoreIndex = coreIdx;
          entities.push(core);
        } else {
          entities.push(this.createBlock('boss_armor', col, row, depthMeters, biomeIndex));
        }
      } else {
        entities.push(this.createBlock('boss_armor', col, row, depthMeters, biomeIndex));
      }
    }
  }

  private spawnPortalPair(
    col: number,
    row: number,
    depthMeters: number,
    biomeIndex: number,
    entities: BlockEntity[]
  ): void {
    const exitRow = row + 16; // ~1.33 chunks deeper
    const exitCol = clampCol(col + this.rng.int(-2, 2));
    const exitDepth = (this.options.baseRowOffset + exitRow) * PHYSICS_CONFIG.METERS_PER_ROW;

    const exit = this.createBlock('portal_exit', exitCol, exitRow, exitDepth, biomeIndex);
    const entry = this.createBlock('portal_entry', col, row, depthMeters, biomeIndex);
    entry.portalTargetId = exit.id;
    entities.push(entry, exit);
  }

  /**
   * Treasure Goblin at (col,row) running inside the empty span [spanStartCol, spanEndCol].
   * Rows are local to the current shaft (same space as generated blocks).
   */
  createGoblin(col: number, row: number, spanStartCol: number, spanEndCol: number, lifeS: number, speed: number, radius: number): BlockEntity {
    const globalRow = this.options.baseRowOffset + row;
    const depthMeters = globalRow * PHYSICS_CONFIG.METERS_PER_ROW;
    const goblin = this.createBlock('goblin', col, row, depthMeters, this.getBiomeForRow(globalRow).index);
    goblin.radius = radius;
    goblin.minX = spanStartCol * PHYSICS_CONFIG.TILE_SIZE + 2;
    goblin.maxX = (spanEndCol + 1) * PHYSICS_CONFIG.TILE_SIZE - 2;
    goblin.vx = (col % 2 === 0 ? 1 : -1) * speed;
    goblin.lifeS = lifeS;
    return goblin;
  }

  private getBiomeForRow(globalRow: number) {
    const depth = globalRow * PHYSICS_CONFIG.METERS_PER_ROW;
    for (let i = BIOMES.length - 1; i >= 0; i--) {
      if (depth >= BIOMES[i].startDepthM) return BIOMES[i];
    }
    return BIOMES[0];
  }

  private createBlock(
    kind: EntityKind,
    col: number,
    row: number,
    depthMeters: number,
    biomeIndex: number,
    colSpan: number = 1
  ): BlockEntity {
    const ts = PHYSICS_CONFIG.TILE_SIZE;
    const width = ts * colSpan - 4;
    const height = ts - 4;
    const x = col * ts + 2;
    const y = row * ts + 2;
    const hp = calcBlockHP(depthMeters, kind, this.options.ascensionTier ?? 0);

    return {
      id: this.nextEntityId++,
      kind,
      col,
      row,
      colSpan,
      x,
      y,
      width,
      height,
      radius:
        kind === 'bumper'
          ? 22
          : kind === 'power_ring'
          ? 24
          : kind === 'portal_entry' || kind === 'portal_exit'
          ? 20
          : kind === 'pickup_split' || kind === 'pickup_magnet' || kind === 'pickup_overclock'
          ? 18
          : kind === 'boss_shard'
          ? 15
          : 0,
      hp,
      maxHp: hp,
      depthMeters,
      biomeIndex,
      hitFlashTimer: 0,
      hitsRemaining: kind === 'bumper' ? PHYSICS_CONFIG.BUMPER_MAX_HITS : undefined,
      alive: true,
    };
  }
}

function clampCol(c: number): number {
  return Math.max(0, Math.min(PHYSICS_CONFIG.GRID_COLS - 1, c));
}
