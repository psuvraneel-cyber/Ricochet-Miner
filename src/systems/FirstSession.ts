/**
 * First-session script: for brand-new players, the moments that make the first minutes exciting
 * arrive on a schedule instead of by chance, and nothing interrupts them.
 *
 *   ~0:00  Shot 1 TNT chain (main.ts)          ~1:00  next blade bought -> celebrated launch
 *   ~1:30  Treasure Goblin guaranteed (run 4)   ~2:15  a vault in view at 25m -> first relic draft
 *   ~2:45  "Boss gate ahead" when the record passes 100m
 *   0:00-3:00  no rewarded-ad offers; run summaries only when there's something to buy
 *
 * Applies only to players who start the session with few runs, so returning players are untouched.
 * Pure rules + a little state; main.ts asks it questions at the right moments.
 */

export const FIRST_SESSION = {
  /** "First session" = this session started with fewer completed runs than this. */
  MAX_RUNS_AT_BOOT: 12,
  /** No rewarded-ad offers (double coins, extra launch, free upgrade, overdrive) before this. */
  QUIET_S: 180,
  /** The Treasure Goblin is guaranteed from this run (runs completed at launch) until it appears once. */
  GOBLIN_FROM_RUN: 3,
  /** From this run, a player who has never broken a vault gets one at EARLY_VAULT_DEPTH_M (row 10, in view). */
  EARLY_VAULT_FROM_RUN: 10,
  EARLY_VAULT_DEPTH_M: 25,
  /** First time the depth record passes this in the first biome: "boss gate ahead". */
  BOSS_AHEAD_DEPTH_M: 100,
  BOSS_GATE_DEPTH_M: 150,
  /** For this long (2 min), new players see the focused HUD unless they finish Run 2 early. */
  FOCUS_S: 120,
  /** Shaft contents unlock quickly: Run 2 adds bumpers/pockets, Run 3 opens the full shaft. */
  INTRO: { BUMPERS_FROM_RUN: 1, PICKUPS_FROM_RUN: 2, GRANITE_FROM_RUN: 2 },
} as const;

/** The upgrades a new player sees during the focus window: each one is a clear, visible jump. */
export const CORE_UPGRADES = ['damage', 'bounces', 'multiorb', 'orbsize', 'orevalue'] as const;

export class FirstSessionDirector {
  private readonly active: boolean;
  private goblinShown = false;

  constructor(runsCompletedAtBoot: number) {
    this.active = runsCompletedAtBoot < FIRST_SESSION.MAX_RUNS_AT_BOOT;
  }

  isActive(): boolean {
    return this.active;
  }

  /** New players see only the core game for the first FOCUS_S seconds of the session. */
  isFocus(sessionElapsedS: number): boolean {
    return this.active && sessionElapsedS < FIRST_SESSION.FOCUS_S;
  }

  /**
   * Unlocks full rig systems (Overclock, Drone, Quests, Skins, all upgrades) once the player
   * either crosses FOCUS_S (120s) OR enters Biome 2 OR begins Run 3 (runsCompleted >= 2).
   */
  isFocusForRun(sessionElapsedS: number, runsCompleted: number, unlockedBiomeIndex: number): boolean {
    if (!this.active) return false;
    if (unlockedBiomeIndex >= 1 || runsCompleted >= 2) return false;
    return sessionElapsedS < FIRST_SESSION.FOCUS_S;
  }

  /**
   * Shaft intro stage for this run: run 1 is stone, gold and TNT; bumpers arrive on run 3,
   * pickups and granite on run 5. undefined = no restriction (everything, as before).
   */
  introStage(runsCompleted: number): number | undefined {
    if (!this.active || runsCompleted >= FIRST_SESSION.INTRO.PICKUPS_FROM_RUN) return undefined;
    return runsCompleted;
  }

  /** Rewarded-ad offers stay hidden during a new player's first minutes. */
  isQuiet(sessionElapsedS: number): boolean {
    return this.active && sessionElapsedS < FIRST_SESSION.QUIET_S;
  }

  /** Force a goblin into this run (retried each run until one actually appears). */
  shouldForceGoblin(runsCompleted: number): boolean {
    return this.active && !this.goblinShown && runsCompleted >= FIRST_SESSION.GOBLIN_FROM_RUN;
  }

  markGoblinShown(): void {
    this.goblinShown = true;
  }

  /** Depth of the extra early vault for this shaft, or undefined for the normal schedule. */
  earlyVaultDepthM(runsCompleted: number, vaultsBroken: number): number | undefined {
    if (!this.active || vaultsBroken > 0 || runsCompleted < FIRST_SESSION.EARLY_VAULT_FROM_RUN) return undefined;
    return FIRST_SESSION.EARLY_VAULT_DEPTH_M;
  }

  /**
   * During the quiet window, skip a run summary that has nothing to act on (no affordable upgrade,
   * no biome unlock): flash the haul and go straight back to aiming.
   */
  shouldSkipEmptySummary(sessionElapsedS: number, runsCompleted: number, affordableUpgrades: number, hasUnlock: boolean): boolean {
    return this.isQuiet(sessionElapsedS) && runsCompleted > 1 && affordableUpgrades === 0 && !hasUnlock;
  }
}

/** True when this launch fires more blades than the previous one (a new blade was bought). */
export function isBladeUpgradeLaunch(previousVolley: number | null, volley: number): boolean {
  return previousVolley !== null && volley > previousVolley;
}

/** Meters left to the first boss gate if this run's record just crossed the "boss ahead" line, else null. */
export function bossAheadRemaining(previousRecordM: number, newRecordM: number, unlockedBiomeIndex: number): number | null {
  if (unlockedBiomeIndex > 0) return null;
  const line = FIRST_SESSION.BOSS_AHEAD_DEPTH_M;
  if (previousRecordM >= line || newRecordM < line || newRecordM >= FIRST_SESSION.BOSS_GATE_DEPTH_M) return null;
  return Math.max(1, Math.round(FIRST_SESSION.BOSS_GATE_DEPTH_M - newRecordM));
}
