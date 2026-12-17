import type { EntityKind } from '../config/gameConfig';

export interface Orb {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  bouncesLeft: number;
  maxBounces: number;
  damage: number;
  rotation: number;
  comboCount: number;
  consecutiveWallHits: number;
  nonProgressBounces: number;
  maxProgressY: number;
  timeSinceProgress: number;
  heightSamples: number[];
  heightSampleCursor: number;
  heightSampleCount: number;
  heightSampleTimer: number;
  overheatDraining: boolean;
  stallBoostApplied: boolean;
  portalCooldown: number;
  /** Bonus bounces already granted by bumpers this flight (capped to stop endless pinball). */
  bumperBonusGranted?: number;
  /** Cumulative damage multiplier from passing through Power Rings this flight (starts at 1). */
  damageMult?: number;
  /** IDs of Power Rings already triggered by this orb (prevents multi-trigger on substeps). */
  ringsPassed?: number[];
  /** Number of bumper hits in this flight (triggers Bumper Nova every 3rd hit). */
  bumperHitsInFlight?: number;
  /** Remaining duration (s) of Mag-Pulse Slamsurge speed & +25% impact bonus. */
  slamSurgeTimer?: number;
  isClone: boolean;
  isOverdrive: boolean;
  trail: Array<{ x: number; y: number }>;
  trailPool: Array<{ x: number; y: number }>;
  alive: boolean;
}

export interface BlockEntity {
  id: number;
  kind: EntityKind;
  col: number;
  row: number;
  colSpan: number;
  x: number;
  y: number;
  renderX?: number;
  width: number;
  height: number;
  radius: number; // used for circular bumpers, portals & pickups
  hp: number;
  maxHp: number;
  depthMeters: number;
  biomeIndex: number;
  hitFlashTimer: number;
  /** 0..1 visual impact recoil intensity (decays quickly). */
  hitPunch?: number;
  /** 0..1 bumper spring bounce pulse (decays smoothly). */
  bumperPulse?: number;
  /** Normalized impact push direction for block squash/recoil animation. */
  hitDirX?: number;
  hitDirY?: number;
  /** Remaining fuse countdown (s) before an indirect chain-detonated TNT explodes. */
  tntFuseTimer?: number;
  /** Visual glow timer for Power Rings after an orb threads through. */
  ringPulseTimer?: number;
  burnTimer?: number;
  burnDps?: number;
  vy?: number; // falling Boss Shards
  vx?: number; // Treasure Goblin horizontal speed
  minX?: number; // Treasure Goblin run span (left edge, px)
  maxX?: number; // Treasure Goblin run span (right edge, px)
  lifeS?: number; // Treasure Goblin time left before it escapes
  hitsRemaining?: number; // for pinball bumper (5 hits)
  bossCoreIndex?: number; // 0, 1, 2 for boss_core
  portalTargetId?: number; // for portal_entry -> portal_exit
  alive: boolean;
}

export interface CompanionDroneState {
  active: boolean;
  x: number;
  y: number;
  bobPhase: number;
  propRotation: number;
  fireCooldown: number;
  targetX: number | null;
  targetY: number | null;
  beamTimer: number;
}

export interface CoinDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  life: number;
  magnetized: boolean;
  alive: boolean;
}
