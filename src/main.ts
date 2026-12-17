import { AudioEngine, type SfxMaterial } from './audio/AudioEngine';
import { AD_CONFIG } from './config/adConfig';
import {
  ASCENSION_CONFIG,
  BIOMES,
  FTUE_FOCUS_RUNS,
  GOBLIN_CONFIG,
  MAX_VAULT_DRAFTS_PER_RUN,
  PHYSICS_CONFIG,
  RETENTION_CONFIG,
  RETENTION_STRIP_MIN_RUNS,
  SKILL_CONFIG,
  UPGRADES,
  calcTntRadiusPx,
  firstUpgradeGuide,
  getMuzzlePosition,
  type ArtifactId,
  type UpgradeId,
} from './config/gameConfig';
import { getDefaultAimMode, type AimMode } from './core/aimDefaults';
import { installCrashReporter, recordCrash, showFatalRetryScreen } from './core/CrashReporter';
import { volleyFanAngle } from './core/volley';
import { TabCoordinator } from './core/TabCoordinator';
import { GameLoop } from './core/GameLoop';
import { InputManager, type AimFeedback } from './core/InputManager';
import { StateMachine } from './core/StateMachine';
import { ViewportManager } from './core/ViewportManager';
import { i18n, type SupportedLocale, type TranslationKey } from './i18n/translations';
import {
  hideAndroidSplash,
  isAndroidBuild,
  minimizeOrExitAndroidApp,
  setupAndroidShell,
  triggerNativeHaptic,
} from './native/AndroidBridge';
import { BillingService } from './native/BillingService';
import { PlayGamesService } from './native/PlayGamesService';
import { PhysicsEngine } from './physics/PhysicsEngine';
import { FloatingTextPool } from './rendering/FloatingTextPool';
import { JuiceSystem } from './rendering/JuiceSystem';
import { ParticlePool } from './rendering/ParticlePool';
import { Renderer } from './rendering/Renderer';
import { PlatformSDK } from './sdk/PlatformSDK';
import {
  CloudSaveQueue,
  SaveManager,
  createDefaultSave,
  parseAndMigrateSave,
  resolveSaveConflict,
  type SaveData,
  type StorageLike,
} from './sdk/SaveManager';
import type { ChunkSpriteKey } from './rendering/SpriteAtlas';
import { ArtifactSystem, RELIC_REROLL_SHARDS } from './systems/ArtifactSystem';
import { computeRigBuildSummary } from './systems/BuildSummary';
import { HitChain } from './systems/HitChain';
import { VaultDraftGate } from './systems/VaultDraftGate';
import { CORE_UPGRADES, FirstSessionDirector, bossAheadRemaining, isBladeUpgradeLaunch } from './systems/FirstSession';
import {
  AIM_BONUS_CONFIG,
  AimShotTracker,
  aimBonusCoins,
  pickBullseyeTarget,
  type AimBonusKind,
} from './systems/AimBonus';
import { bossGateDestroyedFraction, computeNextGoal } from './systems/NextGoal';
import { pickCoreUpgrades, pickQuickUpgrades } from './systems/QuickUpgrades';
import { QuickUpgradeBar } from './ui/QuickUpgradeBar';
import { EconomySystem } from './systems/EconomySystem';
import { MonetizationSystem } from './systems/MonetizationSystem';
import { ProgressionSystem } from './systems/ProgressionSystem';
import { RetentionSystem, formatCountdown, msUntilNextUtcDay } from './systems/RetentionSystem';
import { SkinSystem } from './systems/SkinSystem';
import { AchievementsModal } from './ui/AchievementsModal';
import { AscensionVictoryModal } from './ui/AscensionVictoryModal';
import { DebugOverlay } from './ui/DebugOverlay';
import { FTUEOverlay, FTUE_TARGET_WORLD } from './ui/FTUEOverlay';
import { HUDController } from './ui/HUDController';
import { PerkDraftModal } from './ui/PerkDraftModal';
import { RetentionModals } from './ui/RetentionModals';
import { RunSummaryModal } from './ui/RunSummaryModal';
import { SettingsModal } from './ui/SettingsModal';
import { ShopOverlay } from './ui/ShopOverlay';
import { TitleOverlay } from './ui/TitleOverlay';
import { injectGameStyles } from './ui/styles';
import { UI_ICONS } from './ui/uiAssets';
import { formatCompact } from './utils/format';
import { AdaptiveResolution } from './core/AdaptiveResolution';
import { BiomeTheme } from './world/BiomeTheme';
import type { BlockEntity, CoinDrop, CompanionDroneState, Orb } from './world/Entities';
import { rollShaftAnomaly, type ShaftAnomalySpec } from './world/ShaftAnomalies';
import { ShaftGenerator } from './world/ShaftGenerator';

function safeLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Deterministic per-run shaft seed (stable across shop open/close, new after each run). */
function shaftSeedForRun(runsCompleted: number): number {
  return (0x5249434f ^ Math.imul(runsCompleted + 1, 2654435761)) >>> 0;
}

const COIN_POOL_SIZE = 96;
/** Runs shorter than this (with nothing notable) skip the full Run Summary modal. */
const SHORT_RUN_SKIP_S = 8;
const DESKTOP_DOCK_MIN_WIDTH = 900;
// Frenzy: burst of hits (or a TNT chain) -> temporary double coins
const FRENZY_DURATION_S = 6;
const FRENZY_EXTEND_S = 2;
const FRENZY_MAX_S = 10;
const FRENZY_COOLDOWN_S = 8;
const FRENZY_HIT_WINDOW_S = 3;
const FRENZY_TNT_WINDOW_S = 2;
const FRENZY_BASE_HITS = 12;
const FRENZY_HITS_PER_BLADE = 4;
// Shot-1 cinematic (first TNT of the very first run)
const SHOT1_SLOWMO_S = 0.9;
const SHOT1_SLOWMO_SCALE = 0.3;
const SHOT1_ZOOM = 0.09;
const SHOT1_COIN_SHOWER = 26;
// On-screen hit chain counter
const CHAIN_WINDOW_S = 1.2;
const CHAIN_SHOW_MIN = 5;
const CHAIN_TICK_EVERY = 5;
// Visible power: powered-blade sparks (volley fan-out lives in core/volley.ts)
const SPARK_INTERVAL_S = 0.07;
const SPARK_MIN_POWER = 0.5;
const SPARK_MAX_ORBS = 8;
const GOBLIN_SPAWN_RETRY_S = 0.25;
const FIRST_RUN_AIM_ASSIST_DEG = 15;
const FIRST_RUN_PAYOUT_FLOOR = 40;
const RUN_AUTOSAVE_INTERVAL_S = 10;
// Dead-time killers (seconds of sim time without a damaging block hit / break)
const AUTO_SPEED_2X_IDLE_S = 3;
const AUTO_SPEED_3X_IDLE_S = 6;
const AUTO_RECALL_IDLE_S = 12;
const SLAM_COACH_MAX_USES = 2;
const SLAM_COACH_DELAY_S = 0.8;

class RicochetMinerApp {
  private canvas: HTMLCanvasElement;
  private uiRoot: HTMLElement;
  private adShield: HTMLDivElement;
  private saveManager = new SaveManager();
  // Only the owning tab plays & saves; others pause so a stale snapshot never overwrites progress
  private tabs = new TabCoordinator(safeLocalStorage(), () => this.suspendForOtherTab());
  private suspendedForOtherTab = false;
  private otherTabOverlay: HTMLDivElement | null = null;
  private frenzyTimerS = 0;
  private frenzyCooldownS = 0;
  private frenzyHitTimes: number[] = [];
  private frenzyTntTimes: number[] = [];
  private frenzyEl!: HTMLDivElement;
  private frenzyPillEl!: HTMLDivElement;
  private frenzyPillText = '';
  private cinematicTimerS = 0;
  private shot1Done = false;
  private shot1CascadeStep = 0;
  private hitChain = new HitChain(CHAIN_WINDOW_S, CHAIN_TICK_EVERY);
  private chainPulse = 0;
  private chainEl!: HTMLDivElement;
  private chainText = '';
  private chainStyleKey = '';
  private sparkTimerS = 0;
  private goblinSpawnAtS = -1;
  private goblinNextTryS = 0;
  private goblinSpawned = false;
  private vaultDrafts = new VaultDraftGate(MAX_VAULT_DRAFTS_PER_RUN);
  private quickDock!: QuickUpgradeBar;
  private quickDockKey = '';
  private goldRushArmed = false;
  private isGoldRushRun = false;
  /** Cloud save that arrived late (SDK init after timeout) and is ahead: adopted at next shaft reset. */
  private pendingCloudSave: SaveData | null = null;
  private cloudSaves = new CloudSaveQueue(
    (json) => PlatformSDK.saveCloudData(json),
    (err) => recordCrash('rejection', err)
  );
  private save: SaveData = createDefaultSave();

  private stateMachine = new StateMachine();
  private viewport: ViewportManager;
  private resolution: AdaptiveResolution;
  private newPlayerFocus: boolean | null = null;
  /** Bullseye Crystal for the current shaft (aim bonus), and the aimed blade's first-contact tracker. */
  private bullseyeId: number | null = null;
  private readonly aimShot = new AimShotTracker();
  private bullseyeHintShown = false;
  /** Aim-bonus coins this run (kept out of the run-earnings history the bonus is sized from). */
  private runAimBonusCoins = 0;
  /** First-session script (decided once per session from the save at boot). */
  private firstSession = new FirstSessionDirector(0);
  private lastVolleyOrbs: number | null = null;
  /** Boss gate reveal card already shown for this shaft. */
  private bossIntroShown = false;
  private bossCardEl!: HTMLDivElement;
  private renderer: Renderer;
  private physics = new PhysicsEngine();
  private particles = new ParticlePool();
  private floatingText = new FloatingTextPool();
  private juice = new JuiceSystem();

  private economy = new EconomySystem();
  private progression = new ProgressionSystem();
  private retention = new RetentionSystem();
  private skins = new SkinSystem();
  private artifacts = new ArtifactSystem();
  private monetization = new MonetizationSystem(
    typeof __PLATFORM__ !== 'undefined' ? __PLATFORM__ : 'mock'
  );
  private audio = new AudioEngine(false);
  private lastBackPressMs = 0;

  private hud!: HUDController;
  private ftue!: FTUEOverlay;
  private shop!: ShopOverlay;
  private summary!: RunSummaryModal;
  private victoryModal!: AscensionVictoryModal;
  private achievementsModal!: AchievementsModal;
  private retentionModals!: RetentionModals;
  private settingsModal!: SettingsModal;
  private titleOverlay!: TitleOverlay;
  private perkDraftModal!: PerkDraftModal;
  private input!: InputManager;
  private loop!: GameLoop;
  private generator!: ShaftGenerator;

  private entities: BlockEntity[] = [];
  private orbs: Orb[] = [];
  private coins: CoinDrop[] = [];
  private coinCursor = 0;
  private cameraY = 0;
  private aimAngleRad: number | null = null;
  private trajectoryDots: Array<{ x: number; y: number }> = [];
  private trajectoryImpact: { x: number; y: number } | null = null;
  private trajectorySecondImpact: { x: number; y: number } | null = null;
  private targetedBlockId: number | null = null;
  private secondTargetedBlockId: number | null = null;
  private trajectoryBounceIdx = 14;
  private passedRingIds: number[] = [];
  private firstBounceIsWall = false;
  private predictedBlastIds: number[] = [];
  private lastAimLockBlockId: number | null = null;
  private aimFeedback: AimFeedback | null = null;
  private currentAnomaly: ShaftAnomalySpec | null = null;
  private lastAnnouncedBiomeIdx = 0;

  private pendingVolleyOrbs = 0;
  private volleyTimerS = 0;
  private volleyAngleRad = Math.PI / 2;
  private isOverdriveRun = false;

  private runCoins = 0;
  private runMaxDepthM = 0;
  private runStartBestDepthM = 0;
  private runElapsedS = 0;
  private isFullShaftRun = true;
  private runBlocksSmashed = 0;
  private runMaxCombo = 0;
  private runTntCount = 0;
  private clearedBiome6ThisRun = false;
  private victorySlowMoTimer = 0;
  private pendingVictoryTier: number | null = null;
  private hasStartedGameplayOnce = false;
  private skipNextMidgameBreak = false;
  private pausedFromState: 'AIMING' | 'RUNNING' | null = null;
  private bossActiveForAudio = false;
  private lastMusicBiomeIdx = -1;
  private lastMusicState = '';
  private lastMusicBoss = false;
  private volleySpawnIndex = 0;
  private pendingBiomeUnlock: { biomeIndex: number; unlockedSkinNames: string[] } | null = null;
  private turretRecoil = 0;
  private timeS = 0;
  private magPulseCooldownS = 0;
  private magPulseBufferTimerS = 0;
  private magPulseBufferTarget: { x: number; y: number } | undefined = undefined;
  private runEndSettleTimerS = -1;
  private entityCompactCounter = 0;
  private overclockCharges = 1;
  private overclockTimerS = 0;
  private overclockBreakCounter = 0;
  private magPulseShockwaves: Array<{ x: number; y: number; radius: number; maxRadius: number; alpha: number }> = [];
  private lightningArcs: Array<{ x1: number; y1: number; x2: number; y2: number; alpha: number }> = [];
  private drone: CompanionDroneState = {
    active: false,
    x: 270,
    y: 120,
    bobPhase: 0,
    propRotation: 0,
    fireCooldown: 0,
    targetX: null,
    targetY: null,
    beamTimer: 0,
  };
  private weakPointTimerS = 0;
  private activeWeakPointCoreIndex: number | null = 0;
  private bossShardTimerS = 0;
  private bossPhase2Active = false;
  private playerName: string | null = null;
  private runAutosaveTimerS = 0;
  private userSpeedMult = 1;
  private lastProgressRunS = 0;

  constructor() {
    injectGameStyles();
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    const uiRoot = document.getElementById('ui-root');
    if (!canvas || !uiRoot) throw new Error('Missing #game-canvas or #ui-root');
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.adShield = document.createElement('div');
    this.adShield.style.cssText =
      'position:absolute;inset:0;z-index:999;background:transparent;pointer-events:auto;display:none;';
    this.uiRoot.appendChild(this.adShield);
    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      this.coins.push({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        value: 0,
        life: 0,
        magnetized: false,
        alive: false,
      });
    }
    this.viewport = new ViewportManager(this.canvas);
    this.resolution = new AdaptiveResolution(
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      safeLocalStorage(),
      (cap) => this.viewport.setDprCap(cap)
    );
    this.viewport.setDprCap(this.resolution.getCap());
    this.renderer = new Renderer(this.canvas);
  }

  async boot(): Promise<void> {
    await PlatformSDK.init();
    PlatformSDK.onLateReady(() => {
      void this.onSdkLateReady();
    });
    PlatformSDK.loadingStart();
    const nowMs = PlatformSDK.getServerTimeMs();
    const localSave = this.saveManager.loadLocal(nowMs);
    const cloudRaw = await PlatformSDK.loadCloudData();
    const cloudSave = cloudRaw ? parseAndMigrateSave(cloudRaw, nowMs) : null;
    this.save = resolveSaveConflict(localSave, cloudSave);
    this.firstSession = new FirstSessionDirector(this.save.runsCompleted);
    this.tabs.claim(nowMs);
    if (this.economy.isDroneUnlocked(this.save)) this.save.droneAnnounced = true;

    i18n.setLocale(this.save.settings.localeOverride ?? PlatformSDK.getLocale());

    this.audio.setPlatformMuted(PlatformSDK.isPlatformMuted());
    PlatformSDK.onPlatformMuteChange((muted) => {
      this.audio.setPlatformMuted(muted);
    });

    this.audio.setUserMuted(this.save.settings.muted);
    this.audio.setSfxMuted(this.save.settings.sfxMuted);
    this.audio.setMusicVolume(
      this.save.settings.musicVolume ?? (this.save.settings.musicMuted ? 'off' : 'high')
    );
    this.syncMotionPrefs();
    PlatformSDK.getAdapter().setAdsSuppressed?.(Boolean(this.save.adsRemoved));
    if (isAndroidBuild()) {
      void BillingService.getRemoveAdsInfo().then((info) => {
        if (info.owned && !this.save.adsRemoved) {
          this.applyAdsRemovedPurchase(false);
        }
      });
      void PlayGamesService.getStatus();
    }
    void setupAndroidShell(
      PlatformSDK.getAdapter() as { setOnBannerHeightChange?: (cb: (h: number) => void) => void },
      {
        onAppBackground: () => {
          this.loop.setBackgroundPaused(true);
          if (this.stateMachine.state === 'RUNNING' && !PlatformSDK.adInFlight) {
            this.togglePause();
          } else {
            PlatformSDK.gameplayStop();
          }
          this.persistSave(true);
          if (!PlatformSDK.adInFlight) {
            this.audio.setSystemMuted(true);
          }
        },
        onAppForeground: () => {
          this.loop.setBackgroundPaused(false);
          if (!PlatformSDK.adInFlight) {
            this.audio.setSystemMuted(false);
          }
          if (
            this.hasStartedGameplayOnce &&
            (this.stateMachine.state === 'AIMING' || this.stateMachine.state === 'RUNNING')
          ) {
            PlatformSDK.gameplayStart();
          }
        },
        onBackButton: () => this.handleAndroidBack(),
      }
    );
    if (!this.save.settings.aimModeUserSet) {
      this.save.settings.aimMode = this.getDefaultAimModeForDevice();
    }
    this.retention.refreshDailyQuestsIfNeeded(this.save, nowMs);
    this.retention.syncLoginStreakState(this.save, nowMs);

    PlatformSDK.getUser().then((user) => {
      if (user?.username) this.playerName = user.username;
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          PlatformSDK.gameplayStop();
          // Mobile OS may discard a backgrounded tab: never lose in-flight run coins
          this.persistSave(true);
        } else if (
          this.hasStartedGameplayOnce &&
          (this.stateMachine.state === 'AIMING' || this.stateMachine.state === 'RUNNING')
        ) {
          PlatformSDK.gameplayStart();
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.persistSave(true));
      window.addEventListener('storage', (e) => this.tabs.handleStorageEvent(e));
      window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const st = this.stateMachine.state;
        if (st === 'AIMING' || st === 'RUNNING') {
          this.togglePause();
          return;
        }
        const closeBtn = document.querySelector(
          '.rm-modal-backdrop[style*="flex"] [data-act="close"], .rm-modal-backdrop[style*="flex"] [data-set="close"]'
        ) as HTMLElement | null;
        if (closeBtn) {
          closeBtn.click();
        } else if (st === 'PAUSED') {
          this.togglePause();
        }
      });
    }

    PlatformSDK.setAdLifecycleCallbacks({
      onBeforeAd: () => {
        this.stateMachine.pauseForAd();
        this.audio.pauseForAd();
        this.input.setLocked(true);
        this.adShield.style.display = 'block';
      },
      onAdStarted: () => {
        this.audio.pauseForAd();
      },
      onAfterAd: () => {
        this.adShield.style.display = 'none';
        if (this.suspendedForOtherTab) return;
        this.audio.resumeFromAd();
        this.input.setLocked(false);
        this.stateMachine.resumeFromAd();
        if (
          this.hasStartedGameplayOnce &&
          (this.stateMachine.state === 'AIMING' || this.stateMachine.state === 'RUNNING')
        ) {
          PlatformSDK.gameplayStart();
        }
        this.loop.resetAccumulator();
      },
    });

    this.setupUI();
    this.setupInput();
    this.setupPhysicsEvents();

    await this.renderer.preloadAssets();
    void hideAndroidSplash();

    this.generator = new ShaftGenerator({
      baseRowOffset: this.progression.getBaseRowOffset(this.save),
      luckLevel: this.save.upgrades.luck,
      bossGateHpByBiome: this.save.bossGateHpByBiome,
      unlockedBiomeIndex: this.save.unlockedBiomeIndex,
      ascensionTier: this.save.ascensionTier,
    });
    this.resetShaft();

    this.loop = new GameLoop({
      onFixedUpdate: (dt) => this.fixedUpdate(dt),
      onRender: (alpha, rawDt) => this.render(rawDt, alpha),
      onFrameTime: (ms) => this.resolution.sample(ms),
      onVisibilityBlur: () => {
        this.input?.setLocked(false);
      },
    });

    this.stateMachine.onChange(() => {
      this.syncMusicStateIfChanged();
    });

    this.stateMachine.transition('TITLE');
    this.showTitleScreen();
    this.ftue.setTouchInput(this.isTouchInput());
    this.hud.setTouchInput(this.isTouchInput());
    this.ftue.setAimMode(this.save.settings.aimMode);
    this.ftue.updateLayout(this.viewport.getLayout());
    this.ftue.setVisible(false);
    if (isAndroidBuild()) {
      this.hasStartedGameplayOnce = true;
    }
    PlatformSDK.loadingStop();
    this.loop.start();

    // Offline Idle Drill check (defer gameplayStart until modal is dismissed or PLAY is tapped)
    const offlineCoins = this.retention.calculateOfflineEarnings(this.save, nowMs);
    if (offlineCoins > 0) {
      this.stateMachine.transition('SHOP');
      this.retentionModals.showOfflineModal(offlineCoins, async (doubled) => {
        this.audio.unlock();
        if (!this.hasStartedGameplayOnce) {
          this.hasStartedGameplayOnce = true;
        }
        let payout = offlineCoins;
        if (doubled) {
          const res = await this.monetization.showRewarded('rv_offline_double');
          if (res.rewarded) {
            payout *= 2;
          } else {
            this.showAdFailureToast(res.reason);
          }
        }
        this.audio.playUpgrade();
        this.save.coins += payout;
        this.save.totalCoinsEarned += payout;
        this.persistSave();
        this.stateMachine.transition('TITLE');
        this.showTitleScreen();
      });
    }
    this.syncAndroidBottomBanner();
  }

  private setupUI(): void {
    this.ftue = new FTUEOverlay(this.uiRoot);
    this.ftue.setVisible(false);
    this.viewport.onResize((layout) => {
      this.ftue.updateLayout(layout);
    });

    this.bossCardEl = document.createElement('div');
    this.bossCardEl.className = 'rm-boss-card';
    this.bossCardEl.style.display = 'none';
    const bossTitle = document.createElement('div');
    bossTitle.className = 'rm-boss-card-title';
    bossTitle.textContent = i18n.t('boss_card_title');
    const bossSub = document.createElement('div');
    bossSub.className = 'rm-boss-card-sub';
    bossSub.textContent = i18n.t('boss_card_sub');
    this.bossCardEl.append(bossTitle, bossSub);
    this.uiRoot.appendChild(this.bossCardEl);

    this.chainEl = document.createElement('div');
    this.chainEl.className = 'rm-chain';
    this.chainEl.style.display = 'none';
    this.uiRoot.appendChild(this.chainEl);

    this.frenzyEl = document.createElement('div');
    this.frenzyEl.className = 'rm-frenzy';
    this.frenzyEl.style.display = 'none';
    this.frenzyPillEl = document.createElement('div');
    this.frenzyPillEl.className = 'rm-pill rm-frenzy-pill';
    this.frenzyEl.appendChild(this.frenzyPillEl);
    this.uiRoot.appendChild(this.frenzyEl);

    this.quickDock = new QuickUpgradeBar((id) => {
      if (this.quickBuy(id)) this.quickDock.flash(id);
    });
    this.quickDock.el.classList.add('rm-quick-dock');
    this.quickDock.el.style.display = 'none';
    this.uiRoot.appendChild(this.quickDock.el);

    this.shop = new ShopOverlay(this.uiRoot);
    this.summary = new RunSummaryModal(this.uiRoot);
    this.victoryModal = new AscensionVictoryModal(this.uiRoot);
    this.achievementsModal = new AchievementsModal(this.uiRoot);
    this.retentionModals = new RetentionModals(this.uiRoot);
    this.settingsModal = new SettingsModal(this.uiRoot);
    this.titleOverlay = new TitleOverlay(this.uiRoot);
    this.perkDraftModal = new PerkDraftModal(this.uiRoot);

    const dedicatedSfxSelector =
      '[data-upg], [data-quick-upg], [data-free-upg], [data-coin-unlock], [data-rv-skin], [data-act="prestige"], [data-perk], [data-qclaim], [data-act="mega"], [data-act="claim"], [data-feat-claim], [data-hud="recall"], [data-hud="magpulse"], [data-hud="overclock"], [data-biome], [data-act="collect"], [data-act="collect2x"], [data-hud="aim-mode"], [data-hud="speed"], [data-equip], [data-act="close"], [data-set="close"]';

    this.uiRoot.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      const stack =
        typeof document.elementsFromPoint === 'function'
          ? document.elementsFromPoint(e.clientX, e.clientY)
          : [e.target as Element | null];
      for (const el of stack) {
        if (!el || !(el instanceof HTMLElement)) continue;
        const btn = el.closest('.rm-btn') as HTMLButtonElement | null;
        if (btn && (btn.disabled || btn.classList.contains('unaffordable'))) {
          this.audio.playError();
          break;
        }
      }
    });

    this.uiRoot.addEventListener('click', (e) => {
      this.audio.unlock();
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-act="close"], [data-set="close"]')) {
        this.audio.playModalClose();
        return;
      }
      if (target.closest(dedicatedSfxSelector)) return;
      if (target.closest('.rm-btn, [data-interactive="true"], select[data-set="lang"]')) {
        this.audio.playClick();
      }
    });

    this.hud = new HUDController(this.uiRoot, {
      onToggleMute: () => {
        this.audio.unlock();
        this.save.settings.muted = this.audio.toggleMute();
        this.persistSave();
      },
      onTogglePause: () => this.togglePause(),
      onToggleAimMode: () => {
        this.save.settings.aimMode =
          this.save.settings.aimMode === 'slingshot' ? 'direct' : 'slingshot';
        this.save.settings.aimModeUserSet = true;
        this.ftue.setAimMode(this.save.settings.aimMode);
        this.audio.playClick();
        this.aimAngleRad = null;
        this.trajectoryDots = [];
        this.trajectoryImpact = null;
        this.trajectorySecondImpact = null;
        this.targetedBlockId = null;
        this.secondTargetedBlockId = null;
        this.passedRingIds = [];
        this.aimFeedback = null;
        this.persistSave();
      },
      onToggleSpeed: () => {
        // Remembered for the session instead of resetting to 1x on every launch
        this.userSpeedMult = this.userSpeedMult > 1 ? 1 : 2;
        this.applySpeedMultiplier(this.userSpeedMult);
        this.audio.playClick();
      },
      onRecall: () => this.recallAllOrbs(),
      onOpenShop: () => this.openShop(),
      onOpenAchievements: () => this.openAchievements(false),
      onOpenQuests: () => {
        PlatformSDK.gameplayStop();
        this.stateMachine.transition('SHOP');
        this.audio.playModalOpen();
        this.retentionModals.showDailyQuests(
          this.save,
          this.retention,
          (qId) => {
            const reward = this.retention.claimQuest(this.save, qId);
            if (reward > 0) {
              this.audio.playUpgrade();
              this.persistSave();
            }
          },
          () => {
            if (this.retention.claimMegaChest(this.save)) {
              this.audio.playUpgrade();
              this.persistSave();
              this.retentionModals.hide();
              this.resumeToAiming();
            }
          },
          () => this.resumeToAiming()
        );
        this.retentionModals.appendNote(
          i18n.t('resets_in_fmt').replace('{t}', formatCountdown(msUntilNextUtcDay(PlatformSDK.getServerTimeMs())))
        );
      },
      onOpenDailyLogin: () => this.openDailyLogin(),
      onGoldRush: () => this.toggleGoldRush(),
      onOpenElevator: () => {
        PlatformSDK.gameplayStop();
        this.stateMachine.transition('SHOP');
        this.audio.playModalOpen();
        this.retentionModals.showElevator(
          this.save,
          (biomeIdx) => {
            if (this.progression.selectBiome(this.save, biomeIdx)) {
              this.audio.playElevator();
              this.persistSave();
              this.resetShaft();
            }
          },
          () => this.resumeToAiming()
        );
      },
      onTriggerOverdriveAd: async () => {
        const res = await this.monetization.showRewarded('rv_overdrive_trial');
        if (res.rewarded) {
          this.monetization.markOverdriveOffered(this.save.runsCompleted);
          this.save.overdrivePasses += 1;
          this.persistSave();
          this.hud.showToast(i18n.t('super_orb_armed'));
        } else {
          this.showAdFailureToast(res.reason);
        }
      },
      onMagPulse: () => this.activateMagPulse(),
      onOverclock: () => this.activateOverclock(),
      onOpenLeaderboard: () => {
        PlatformSDK.submitLeaderboardScore(Math.floor(this.save.maxDepthMeters));
        PlatformSDK.showLeaderboard();
      },
    });

    new DebugOverlay(this.uiRoot, {
      getSave: () => this.save,
      onAddCoins: (amt) => {
        this.save.coins += amt;
        this.save.totalCoinsEarned += amt;
        this.persistSave();
      },
      onUnlockAllBiomes: () => {
        this.save.unlockedBiomeIndex = 5;
        this.persistSave();
      },
      onSimulateOneShotClear: () => this.simulateFinalGateClear(true),
      onSimulateElevatorClear: () => this.simulateFinalGateClear(false),
      onResetSave: () => {
        // Explicit reset bypasses the stale-snapshot guard (it intentionally lowers progress)
        this.save = this.saveManager.resetProgress(PlatformSDK.getServerTimeMs());
        this.cloudSaves.enqueue(JSON.stringify(this.save));
        this.resetShaft();
        this.ftue.setVisible(true);
      },
    });
  }

  private setupInput(): void {
    this.input = new InputManager(this.canvas, {
      canAim: () => this.stateMachine.state === 'AIMING',
      isRunning: () => this.stateMachine.state === 'RUNNING',
      isTapFireGuarded: () => Boolean(this.save.ftueDone),
      getAimMode: () => this.save.settings.aimMode,
      getLauncherPos: () => ({
        x: PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
        y: PHYSICS_CONFIG.LAUNCHER_Y,
      }),
      clientToWorld: (cx, cy) => this.viewport.clientToWorld(cx, cy, this.cameraY),
      onAimStart: () => {
        this.audio.unlock();
        this.titleOverlay.dismissFloatingIntroBanner();
        if (!this.hasStartedGameplayOnce) {
          this.hasStartedGameplayOnce = true;
          PlatformSDK.gameplayStart();
        }
      },
      onAimUpdate: (angleRad, canceled, feedback) => {
        this.aimFeedback = feedback ?? null;
        if (canceled || angleRad === null) {
          if (feedback?.dragging) {
            this.audio.playAimCancel();
          }
          this.aimAngleRad = null;
          this.trajectoryDots = [];
          this.trajectoryImpact = null;
          this.trajectorySecondImpact = null;
          this.targetedBlockId = null;
          this.secondTargetedBlockId = null;
          this.passedRingIds = [];
          this.trajectoryBounceIdx = PHYSICS_CONFIG.TRAJECTORY_DOTS;
          return;
        }
        if (feedback?.dragging) {
          this.audio.playAimTick((angleRad * 180) / Math.PI);
        }
        this.aimAngleRad = angleRad;
        const orbR = this.economy.getEffectiveOrbRadius(this.save);
        const muzzle = getMuzzlePosition(
          PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
          PHYSICS_CONFIG.LAUNCHER_Y,
          angleRad
        );
        const tntRadiusPx =
          calcTntRadiusPx(this.save.upgrades.orbsize) *
          (1 + 0.2 * this.artifacts.getStack('prism_multiply') * this.economy.getRelicPotencyMult(this.save)) *
          (this.currentAnomaly?.tntRadiusMult ?? 1);
        const preview = this.physics.computeTrajectoryPreview(
          muzzle.x,
          muzzle.y,
          angleRad,
          orbR,
          this.entities,
          2,
          this.currentAnomaly?.gravityMult ?? 1,
          tntRadiusPx,
          this.save.overdrivePasses > 0
        );
        this.trajectoryDots = preview.dots;
        this.trajectoryImpact = preview.impactPoint;
        this.trajectorySecondImpact = preview.secondImpactPoint;
        this.targetedBlockId = preview.impactBlockId;
        this.secondTargetedBlockId = preview.secondImpactBlockId;
        this.trajectoryBounceIdx = preview.bounceStartIdx;
        this.passedRingIds = preview.passedRingIds;
        this.firstBounceIsWall = preview.firstBounceIsWall;
        this.predictedBlastIds = preview.predictedBlastIds;

        const lockId = preview.impactBlockId ?? preview.secondImpactBlockId;
        if (lockId !== this.lastAimLockBlockId) {
          this.lastAimLockBlockId = lockId;
          if (lockId !== null) {
            const target = this.entities.find((e) => e.id === lockId);
            if (
              target &&
              (target.kind === 'tnt' ||
                target.kind === 'vault' ||
                target.kind === 'geode' ||
                target.kind === 'boss_core' ||
                target.kind === 'goblin' ||
                target.id === this.bullseyeId)
            ) {
              this.audio.playAimLock();
              this.fireHaptic('light');
            }
          }
        }
      },
      onLaunch: (angleRad) => {
        if (!this.save.ftueDone) {
          this.save.ftueDone = true;
          this.ftue.setVisible(false);
        }
        this.launchVolley(this.applyFirstRunAimAssist(angleRad));
      },
      onActiveMagPulse: (pt) => this.activateMagPulse(pt),
      onActiveOverclock: () => this.activateOverclock(),
      onQuickRelaunch: () => {
        if (this.stateMachine.state === 'RUN_SUMMARY') {
          this.summary.hide();
          this.prepareNextRun();
        }
      },
      onConfirm: () => {
        if (this.stateMachine.state !== 'RUN_SUMMARY' || !this.summary.isShowing()) return false;
        this.summary.hide();
        this.prepareNextRun();
        return true;
      },
      onToggleMute: () => {
        this.audio.unlock();
        this.save.settings.muted = this.audio.toggleMute();
        this.persistSave();
      },
      onTogglePause: () => this.togglePause(),
      onBuyUpgradeSlot: (slotIndex) => {
        const st = this.stateMachine.state;
        if (st === 'AIMING' || st === 'RUN_SUMMARY') {
          // 1-6 hotkeys buy core upgrades straight from aiming / the run summary
          const allowed = this.focusUpgrades();
          const quickSpec = (allowed ? UPGRADES.filter((u) => allowed.includes(u.id)) : UPGRADES)[slotIndex];
          if (quickSpec && this.quickBuy(quickSpec.id)) {
            this.quickDock.flash(quickSpec.id);
            this.summary.refreshQuick();
          }
          return;
        }
        if (st !== 'SHOP') return;
        const spec = UPGRADES[slotIndex];
        if (spec) {
          if (this.economy.buyUpgrade(this.save, spec.id)) {
            this.audio.playUpgrade();
            this.persistSave();
          } else {
            this.audio.playError();
          }
        }
      },
    });
  }

  private spawnCoinDrop(x: number, y: number, value: number): void {
    const slot = this.coins[this.coinCursor];
    this.coinCursor = (this.coinCursor + 1) % COIN_POOL_SIZE;
    slot.x = x;
    slot.y = y;
    slot.vx = (Math.random() - 0.5) * 140;
    slot.vy = -140 - Math.random() * 80;
    slot.value = value;
    slot.life = 1.6;
    slot.magnetized = true;
    slot.alive = true;
  }

  private setupPhysicsEvents(): void {
    this.physics.setEvents({
      onWallHit: (orb, x, y) => {
        this.aimShot.onWall(orb.id);
        this.audio.playWallHit(Math.hypot(orb.vx, orb.vy), x);
        this.particles.emitSparks(x, y, 5, '#38bdf8');
      },
      onBlockHit: (orb, block, _dmg, cleaved, meta) => {
        const aimBonus = this.aimShot.onContact(orb.id, block, this.bullseyeId);
        if (aimBonus) this.awardAimBonus(aimBonus, block);
        if (block.kind !== 'boss_armor') {
          this.lastProgressRunS = this.runElapsedS;
          this.registerFrenzyHit();
          this.registerChainHit(block.id);
        }
        const cx = block.x + block.width * 0.5;
        const cy = block.y + block.height * 0.5;
        const mat = this.toSfxMaterial(block);
        if (block.kind === 'boss_armor') {
          this.audio.playArmorClang(cx);
        } else if (!meta?.willKill && !meta?.critFired) {
          this.audio.playHit(
            orb.comboCount,
            cleaved,
            mat,
            Math.hypot(orb.vx, orb.vy),
            cx
          );
        }
        const bounceAngle =
          meta?.nx !== undefined && meta?.ny !== undefined
            ? Math.atan2(meta.ny, meta.nx)
            : Math.atan2(-orb.vy, -orb.vx);
        this.particles.emitDirectionalBurst(
          cx,
          cy,
          bounceAngle,
          1.1,
          cleaved ? 8 : 5,
          cleaved ? '#67e8f9' : block.kind === 'ore' ? '#fde047' : '#e2e8f0',
          140,
          320,
          3.2,
          0.22
        );
        if (cleaved) {
          this.juice.triggerHitStop(0.018);
          this.fireHaptic('light');
          this.particles.emitSparks(cx, cy, 10, '#fde047');
          this.juice.addSlashArc(
            cx,
            cy,
            Math.atan2(orb.vy, orb.vx),
            Math.max(30, orb.radius * 2.1),
            '#67e8f9'
          );
        } else {
          if (meta?.critFired) {
            this.juice.addSlashArc(
              cx,
              cy,
              Math.atan2(orb.vy, orb.vx),
              Math.max(28, orb.radius * 1.9),
              '#fde047'
            );
          }
          this.particles.emitRockShards(cx, cy, 6, block.kind === 'frost' ? '#bae6fd' : '#e2e8f0');
        }
        this.juice.triggerShake(cleaved ? 3.5 : 1.8);
        if (cleaved) {
          this.floatingText.spawn(cx, cy - 12, 'CLEAVE!', '#38bdf8', 1.05);
        }
        if (orb.comboCount > this.runMaxCombo) {
          this.runMaxCombo = orb.comboCount;
        }
        if (orb.comboCount > this.save.stats.maxBounceCombo) {
          this.save.stats.maxBounceCombo = orb.comboCount;
        }
      },
      onBlockDestroyed: (block, coins, isTnt, isVault) => {
        const cx = block.x + block.width * 0.5;
        const cy = block.y + block.height * 0.5;
        this.lastProgressRunS = this.runElapsedS;
        this.registerChainHit(block.id);
        const payout = coins * this.getPayoutMultiplier();
        const isGoblin = block.kind === 'goblin';
        if (isGoblin) this.onGoblinCaught(block, payout);
        if (this.cinematicTimerS > 0) {
          // Shot-1 cascade: every break during the slow-mo climbs the scale
          this.shot1CascadeStep++;
          this.audio.playChainTick(this.shot1CascadeStep, cx);
        }
        this.runCoins += payout;
        this.runBlocksSmashed += 1;
        this.save.coins += payout;
        this.save.totalCoinsEarned += payout;
        this.save.stats.blocksDestroyed += 1;
        this.retention.recordQuestProgress(this.save, 'blocksDestroyed', 1);
        // Active combat loop: every block destroyed shaves 0.18s off Mag-Pulse cooldown
        if (this.magPulseCooldownS > 0) {
          this.magPulseCooldownS = Math.max(0, this.magPulseCooldownS - 0.18);
        }
        if (!isTnt) {
          this.audio.playCrunch(this.toSfxMaterial(block), cx);
          const chunkKind: ChunkSpriteKey =
            block.kind === 'ore'
              ? 'gold'
              : block.kind === 'frost' || block.biomeIndex === 1 || block.biomeIndex === 3
              ? 'crystal'
              : block.biomeIndex === 2
              ? 'ember'
              : block.col % 2 === 0
              ? 'sandstone'
              : 'slate';
          this.particles.emitRockShards(
            cx,
            cy,
            8,
            block.kind === 'ore' ? '#fbbf24' : block.kind === 'frost' ? '#7dd3fc' : '#cbd5e1',
            chunkKind
          );
          this.particles.emitSmokePuff(cx, cy, 3, '#64748b');
        } else {
          this.particles.emitRockShards(cx, cy, 6, '#fb923c', 'tnt_plank');
        }

        if (this.overclockTimerS <= 0 && this.overclockCharges === 0) {
          this.overclockBreakCounter++;
          if (this.overclockBreakCounter >= SKILL_CONFIG.OVERCLOCK_BREAKS_PER_RECHARGE) {
            this.overclockBreakCounter = 0;
            this.overclockCharges = 1;
            this.audio.playOverclockReady();
            this.floatingText.spawn(cx, cy - 22, 'OVERCLOCK READY!', '#22d3ee', 1.15);
          }
        }

        if (block.kind === 'boss_core') {
          this.audio.duck(200, 0.72);
        }

        if (isTnt) {
          this.runTntCount += 1;
          this.save.stats.tntDetonated += 1;
          this.retention.recordQuestProgress(this.save, 'tntDetonated', 1);
        }
        if (isVault) {
          this.save.stats.vaultsBroken += 1;
          this.save.shards += 1;
          this.retention.recordQuestProgress(this.save, 'vaultsBroken', 1);
          this.audio.playFanfare();
          this.juice.triggerHitStop(0.04);
          this.particles.emitConfetti(cx, cy, 24);
          this.floatingText.spawn(cx, cy - 18, '+1 SHARD!', '#e879f9', 1.25);
          PlatformSDK.happytime();
          // Relics are scarce: one vault draft per shaft (boss gates still draft)
          this.vaultDrafts.onVaultBroken(() => this.openPerkDraft('vault'));
        }

        if (payout > 0 && !isGoblin) {
          this.audio.playCoin(cx);
          this.floatingText.spawn(cx, cy, `+${formatCompact(payout)}`, this.frenzyTimerS > 0 ? '#fb923c' : '#fbbf24', 1);
          this.spawnCoinDrop(cx, cy, payout);
        }
      },
      onTntExplode: (x, y, radius) => {
        this.maybeTriggerShot1Moment(x, y);
        this.registerFrenzyTnt();
        this.audio.playExplosion(x);
        this.fireHaptic('medium');
        if (this.runTntCount >= 2) {
          this.audio.duck(350, 0.55);
        }
        this.juice.triggerHitStop(0.035);
        this.juice.triggerShake(7.5);
        this.juice.triggerVignette(0.35);
        this.juice.addShockwave(x, y, radius, '#fb923c');
        this.particles.emitSparks(x, y, 16, '#fde047');
        this.particles.emitAdditiveSprite(x, y, 'tnt_fireball', '#fb923c', radius * 1.4, 0.34);
        this.particles.emitAdditiveSprite(x, y, 'shockwave_ring', '#fde047', radius * 1.65, 0.36);
        this.particles.emitRockShards(x, y, 10, '#fb923c', 'tnt_plank');
        this.particles.emitSmokePuff(x, y, 6, '#334155');
      },
      onPickupCollected: (orb, pickup) => {
        this.aimShot.onContact(orb.id, null, null);
        const cx = pickup.x + pickup.width * 0.5;
        const cy = pickup.y + pickup.height * 0.5;
        this.particles.emitAdditiveSprite(cx, cy, 'spark_star', '#38bdf8', 56, 0.28);
        if (pickup.kind === 'pickup_split') {
          this.audio.playPickup('split', cx);
          this.floatingText.spawn(cx, cy - 8, '+SPLIT ORB!', '#22d3ee', 1.2);
        } else if (pickup.kind === 'pickup_magnet') {
          this.audio.playPickup('magnet', cx);
          for (let i = 0; i < this.coins.length; i++) {
            if (this.coins[i].alive) this.coins[i].magnetized = true;
          }
          this.floatingText.spawn(cx, cy - 8, 'MAGNET COIL!', '#fde047', 1.2);
        } else if (pickup.kind === 'pickup_overclock') {
          this.audio.playPickup('overclock', cx);
          this.overclockCharges = Math.min(2, this.overclockCharges + 1);
          this.activateOverclock();
          this.floatingText.spawn(cx, cy - 8, 'OVERCLOCK BATTERY!', '#fb923c', 1.25);
        }
      },
      onLightningArc: (x1, y1, x2, y2) => {
        this.audio.playLightning();
        this.lightningArcs.push({ x1, y1, x2, y2, alpha: 1 });
      },
      onBlockCrit: (block, dmg) => {
        const cx = block.x + block.width * 0.5;
        const cy = block.y + block.height * 0.5;
        this.audio.playCritHit(false, cx);
        this.juice.triggerHitStop(0.022);
        this.fireHaptic('light');
        this.floatingText.spawn(cx, cy - 16, `CRIT ${formatCompact(Math.round(dmg))}!`, '#fde047', 1.15);
      },
      onBossWeakPointHit: (block) => {
        const cx = block.x + block.width * 0.5;
        const cy = block.y + block.height * 0.5;
        this.audio.playCritHit(true, cx);
        this.juice.triggerHitStop(0.028);
        this.fireHaptic('light');
        this.floatingText.spawn(cx, cy - 18, '2.0x WEAK POINT!', '#fde047', 1.2);
        this.particles.emitAdditiveSprite(cx, cy, 'spark_star', '#fde047', 64, 0.3);
      },
      onDroneShot: (x) => {
        this.audio.playDroneShot(x);
      },
      onBossShardHit: (shard) => {
        this.audio.playHit(0, false, 'boss_shard', 900, shard.x + shard.width * 0.5);
      },
      onBossShardSalvaged: (shard) => {
        this.audio.playBossShardSalvage(shard.x + shard.width * 0.5);
      },
      onPassiveProc: (passive, x) => {
        this.audio.playPassiveCue(passive, x);
      },
      onPowerRingHit: (orb, ring) => {
        const cx = ring.x + ring.width * 0.5;
        const cy = ring.y + ring.height * 0.5;
        this.audio.playPowerRing(orb.ringsPassed?.length ?? 1, cx);
        this.juice.addShockwave(cx, cy, 56, '#22d3ee');
        this.particles.emitRingSparks(cx, cy, ring.radius || 24, 14, '#67e8f9');
        this.floatingText.spawn(cx, cy - 12, i18n.t('power_ring_hit'), '#67e8f9', 1.2);
      },
      onGeodeShatter: (geode, targets) => {
        const cx = geode.x + geode.width * 0.5;
        const cy = geode.y + geode.height * 0.5;
        this.audio.playGeodeShatter(cx);
        this.juice.triggerShake(5.5);
        this.juice.addShockwave(cx, cy, 76, '#e879f9');
        this.particles.emitBurst(cx, cy, 18, '#e879f9', 100, 320, 4.5, 0.45, 'spark', true);
        this.floatingText.spawn(cx, cy - 16, i18n.t('geode_shatter'), '#e879f9', 1.25);
        for (const t of targets) {
          this.juice.addCrystalBolt(cx, cy, t.x, t.y, '#e879f9');
          this.particles.emitSparks(t.x, t.y, 6, '#67e8f9');
        }
      },
      onBumperNova: (bumper, radius) => {
        const cx = bumper.x + bumper.width * 0.5;
        const cy = bumper.y + bumper.height * 0.5;
        this.audio.playBumperNova(cx);
        this.fireHaptic('medium');
        this.juice.triggerShake(5.5);
        this.juice.addShockwave(cx, cy, radius, '#22d3ee');
        this.particles.emitRingSparks(cx, cy, 20, 16, '#22d3ee');
        this.floatingText.spawn(cx, cy - 34, i18n.t('bumper_nova'), '#22d3ee', 1.25);
      },
      onOrbExpired: () => {
        this.audio.playOrbExpired();
      },
      onMagPulseSlam: (ox, oy, tx, ty) => {
        this.juice.addCrystalBolt(ox, oy, tx, ty, '#38bdf8');
        this.particles.emitSparks(tx, ty, 6, '#38bdf8');
      },
      onBumperHit: (orb, bumper, coins) => {
        this.aimShot.onContact(orb.id, null, null);
        const cx = bumper.x + bumper.width * 0.5;
        const cy = bumper.y + bumper.height * 0.5;
        this.audio.playBumper(orb.comboCount, cx);
        this.save.stats.bumpersHit += 1;
        this.retention.recordQuestProgress(this.save, 'bumpersHit', 1);
        const bumperPayout = coins * this.getPayoutMultiplier();
        this.runCoins += bumperPayout;
        this.save.coins += bumperPayout;
        this.save.totalCoinsEarned += bumperPayout;
        this.floatingText.spawn(cx, cy + 14, '+2 BOUNCE', '#22d3ee', 1.1);
        this.particles.emitSparks(cx, cy, 10, '#e879f9');
      },
      onLaserFire: (rowY) => {
        this.audio.playLaserBeam(PHYSICS_CONFIG.SHAFT_WIDTH * 0.5);
        this.juice.addLaserBeam(rowY, '#fef08a');
        this.juice.triggerShake(4.5);
      },
      onPortalWarp: (orb, from, to) => {
        this.aimShot.onContact(orb.id, null, null);
        this.audio.playPortalWarp(to.x + 28);
        this.particles.emitBurst(from.x + 28, from.y + 28, 10, '#a3e635', 60, 180, 4, 0.35);
        this.particles.emitBurst(to.x + 28, to.y + 28, 10, '#f43f5e', 60, 180, 4, 0.35);
        this.floatingText.spawn(to.x + 28, to.y, '+2 WARP!', '#a3e635', 1.15);
      },
      onGoblinEscaped: (goblin) => this.onGoblinEscaped(goblin),
      onBossCoreDamaged: (biomeIndex, coreIndex, hpLeft) => {
        this.lastProgressRunS = this.runElapsedS;
        this.progression.recordBossCoreDamage(this.save, biomeIndex, coreIndex, hpLeft);
      },
      onBossGateBroken: (biomeIndex, gateRow) => {
        if (biomeIndex >= ASCENSION_CONFIG.FINAL_BIOME_INDEX) {
          this.clearedBiome6ThisRun = true;
          const res = this.progression.completeFinalGateClear(
            this.save,
            this.isFullShaftRun,
            {
              blocksSmashed: this.runBlocksSmashed,
              maxCombo: this.runMaxCombo,
              timestamp: PlatformSDK.getServerTimeMs(),
            }
          );
          if (res.ascended) {
            this.audio.playVictoryFanfare();
            this.fireHaptic('success');
            this.juice.triggerHitStop(0.06);
            this.juice.triggerShake(10);
            PlatformSDK.happytime();
            const midX = PHYSICS_CONFIG.SHAFT_WIDTH * 0.5;
            const midY = this.cameraY + 240;
            this.particles.emitBurst(midX, midY, 50, '#fde047', 120, 440, 6, 1.3);
            this.particles.emitBurst(midX - 70, midY - 30, 40, '#f59e0b', 110, 400, 5.5, 1.25);
            this.particles.emitBurst(midX + 70, midY - 30, 40, '#fffbeb', 110, 400, 5, 1.2);
            this.particles.emitBurst(midX, midY - 60, 25, '#38bdf8', 90, 360, 5, 1.15);
            this.pendingVictoryTier = res.newTier;
            this.victorySlowMoTimer = 0.45;
          } else {
            this.audio.playFanfare();
            this.fireHaptic('heavy');
            this.juice.triggerHitStop(0.05);
            this.juice.triggerShake(8);
            PlatformSDK.happytime();
            this.hud.showToast(i18n.t('elevator_clear_title'));
          }
          this.persistSave();
          return;
        }

        this.audio.playFanfare();
        this.juice.triggerHitStop(0.05);
        this.juice.triggerShake(8);
        PlatformSDK.happytime();
        // The final hit plays in slow motion: the gate shatters into a coin shower
        {
          const gx = PHYSICS_CONFIG.SHAFT_WIDTH * 0.5;
          const gy = gateRow * PHYSICS_CONFIG.TILE_SIZE + PHYSICS_CONFIG.TILE_SIZE * 0.5;
          this.cinematicTimerS = Math.max(this.cinematicTimerS, 1.1);
          this.juice.triggerZoomPunch(0.08);
          this.juice.triggerVignette(0.45);
          this.floatingText.spawn(gx, gy - 40, i18n.t('boss_shattered'), '#fde047', 1.9);
          this.spawnCoinShower(gx, gy, 30);
          this.particles.emitBurst(gx, gy, 40, '#fde047', 120, 420, 6, 1.1);
          this.particles.emitBurst(gx - 160, gy, 24, '#f97316', 100, 360, 5, 1.0);
          this.particles.emitBurst(gx + 160, gy, 24, '#f97316', 100, 360, 5, 1.0);
        }
        const unlockedBiome = this.progression.unlockNextBiome(this.save, biomeIndex);
        this.generator.updateOptions({ unlockedBiomeIndex: this.save.unlockedBiomeIndex });
        const newlyUnlockedIds = this.skins.checkAndUnlockEligibleSkins(this.save);
        const unlockedSkinNames = newlyUnlockedIds.map((id) => {
          const sk = this.skins.getEquippedSkin({ ...this.save, equippedSkin: id });
          return i18n.t(sk.nameKey as TranslationKey);
        });
        if (unlockedBiome) {
          this.pendingBiomeUnlock = {
            biomeIndex: this.save.unlockedBiomeIndex,
            unlockedSkinNames,
          };
          this.hud.showToast(i18n.t('biome_unlocked_title'));
          this.openPerkDraft('boss');
        }
        this.persistSave();
      },
    });
  }

  /** Coach ring on the deepest blade until the player has slammed twice. */
  private updateSlamCoach(): void {
    const show =
      this.stateMachine.state === 'RUNNING' &&
      (this.save.magPulseUses ?? 0) < SLAM_COACH_MAX_USES &&
      this.magPulseCooldownS <= 0 &&
      this.runElapsedS >= SLAM_COACH_DELAY_S;
    if (!show) {
      this.hud.updateSlamPrompt(false);
      return;
    }
    let lead: Orb | null = null;
    for (const o of this.orbs) {
      if (o.alive && (!lead || o.y > lead.y)) lead = o;
    }
    if (!lead) {
      this.hud.updateSlamPrompt(false);
      return;
    }
    const layout = this.viewport.getLayout();
    const sx = layout.shaftX + lead.x * layout.scale;
    const sy = layout.topOffsetPx + (lead.y - this.cameraY) * layout.scale;
    // Keep slam prompt safely below the upper chain counter lane & top HUD stack on mobile
    const minY = layout.isPortrait
      ? Math.max(layout.topOffsetPx + 140, this.hud.getStackClearY() + 44)
      : layout.topOffsetPx + 140;
    this.hud.updateSlamPrompt(true, sx, Math.min(layout.cssHeight - 130, Math.max(minY, sy + 18)));
  }

  /** 0..1 visual blade power from the Drill Damage level (Lv1 = 0, Lv20+ = 1). */
  private getBladePower(): number {
    return Math.max(0, Math.min(1, (this.save.upgrades.damage - 1) / 19));
  }

  /** Powered-up blades shed sparks as they fly. */
  private emitPowerSparks(simDt: number): void {
    const power = this.getBladePower();
    if (power < SPARK_MIN_POWER) return;
    this.sparkTimerS += simDt;
    if (this.sparkTimerS < SPARK_INTERVAL_S) return;
    this.sparkTimerS = 0;
    const color = this.skins.getEquippedSkin(this.save).trailColor;
    const perOrb = power >= 0.85 ? 2 : 1;
    let n = 0;
    for (const o of this.orbs) {
      if (!o.alive) continue;
      if (n++ >= SPARK_MAX_ORBS) break;
      this.particles.emitSparks(o.x, o.y, perOrb, color);
    }
  }

  /** Counts consecutive hits (<=1.2s apart); each block counts once per physics tick across hit/destroy events. */
  private registerChainHit(blockId: number): void {
    const milestone = this.hitChain.register(blockId, this.timeS, this.runElapsedS);
    this.chainPulse = 1;
    if (milestone && this.hitChain.count >= CHAIN_SHOW_MIN) {
      this.audio.playChainTick(this.hitChain.count / CHAIN_TICK_EVERY - 1);
    }
  }

  private updateChainCounter(rawDt: number): void {
    const active = this.stateMachine.state === 'RUNNING' && this.hitChain.isActive(this.runElapsedS, CHAIN_SHOW_MIN);
    if (!active) {
      if (this.chainEl.style.display !== 'none') this.chainEl.style.display = 'none';
      return;
    }
    if (this.chainEl.style.display === 'none') this.chainEl.style.display = 'block';
    const text = i18n.t('chain_fmt').replace('{n}', String(this.hitChain.count));
    if (text !== this.chainText) {
      this.chainText = text;
      this.chainEl.textContent = text;
    }
    const color =
      this.hitChain.count >= 50 ? '#e879f9' : this.hitChain.count >= 25 ? '#f43f5e' : this.hitChain.count >= 10 ? '#fb923c' : '#fde047';
    const fontPx = Math.round(20 + Math.min(20, this.hitChain.count * 0.35));
    const styleKey = `${color}|${fontPx}`;
    if (styleKey !== this.chainStyleKey) {
      this.chainStyleKey = styleKey;
      this.chainEl.style.color = color;
      this.chainEl.style.fontSize = `${fontPx}px`;
    }
    this.chainPulse = Math.max(0, this.chainPulse - rawDt * 6);
    this.chainEl.style.transform = `translateX(-50%) scale(${(1 + 0.22 * this.chainPulse).toFixed(3)})`;
  }

  /** The very first TNT of the very first run becomes a cinematic moment. */
  private maybeTriggerShot1Moment(x: number, y: number): void {
    if (this.shot1Done || this.save.runsCompleted !== 0 || this.stateMachine.state !== 'RUNNING') return;
    this.shot1Done = true;
    this.cinematicTimerS = SHOT1_SLOWMO_S;
    this.shot1CascadeStep = 0;
    this.juice.triggerZoomPunch(SHOT1_ZOOM);
    this.juice.triggerVignette(0.45);
    this.juice.triggerShake(9);
    this.audio.duck(900, 0.5);
    this.floatingText.spawn(x, y - 40, i18n.t('chain_reaction'), '#fb923c', 1.7);
    this.spawnCoinShower(x, y, SHOT1_COIN_SHOWER);
  }

  /** Purely visual coin fountain that streams into the coin counter (payout is credited elsewhere). */
  private spawnCoinShower(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const slot = this.coins[this.coinCursor];
      this.coinCursor = (this.coinCursor + 1) % COIN_POOL_SIZE;
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
      const sp = 260 + Math.random() * 260;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(a) * sp;
      slot.vy = Math.sin(a) * sp;
      slot.value = 0;
      slot.life = 0.75 + Math.random() * 0.35;
      slot.magnetized = true;
      slot.alive = true;
    }
  }

  /** Spawns at most one Treasure Goblin per eligible run in an empty row segment on screen. */
  private updateGoblinSpawn(): void {
    if (this.goblinSpawned || this.goblinSpawnAtS < 0) return;
    const t = this.runElapsedS;
    if (t < this.goblinSpawnAtS || t < this.goblinNextTryS) return;
    if (t > GOBLIN_CONFIG.SPAWN_DEADLINE_S) {
      this.goblinSpawnAtS = -1;
      return;
    }
    this.goblinNextTryS = t + GOBLIN_SPAWN_RETRY_S;
    const slot = this.findGoblinSlot();
    if (!slot) return;
    this.goblinSpawned = true;
    this.firstSession.markGoblinShown();
    const goblin = this.generator.createGoblin(
      slot.col,
      slot.row,
      slot.start,
      slot.end,
      GOBLIN_CONFIG.LIFETIME_S,
      GOBLIN_CONFIG.PATROL_SPEED,
      GOBLIN_CONFIG.RADIUS
    );
    this.entities.push(goblin);
    const cx = goblin.x + goblin.width * 0.5;
    const cy = goblin.y + goblin.height * 0.5;
    this.floatingText.spawn(cx, cy - 34, i18n.t('goblin_spawn'), '#fde047', 1.35);
    this.particles.emitBurst(cx, cy, 14, '#fde047', 60, 200, 4, 0.4);
    this.audio.playPickup('magnet', cx);
  }

  private findGoblinSlot(): { row: number; col: number; start: number; end: number } | null {
    const layout = this.viewport.getLayout();
    const viewH = layout.cssHeight / layout.scale;
    const ts = PHYSICS_CONFIG.TILE_SIZE;
    const cols = PHYSICS_CONFIG.GRID_COLS;
    const rowFrom = Math.max(4, Math.floor((this.cameraY + viewH * 0.35) / ts));
    // Stay inside rows the generator has already built (it generates to cameraY + 1200)
    const rowTo = Math.min(Math.floor((this.cameraY + viewH * 0.8) / ts), Math.floor((this.cameraY + 1200) / ts) - 1);
    if (rowTo < rowFrom) return null;
    const occupied = new Map<number, boolean[]>();
    const blockedRows = new Set<number>();
    for (const e of this.entities) {
      if (!e.alive || e.row < rowFrom || e.row > rowTo) continue;
      if (e.kind === 'boss_core' || e.kind === 'boss_armor') blockedRows.add(e.row);
      let occ = occupied.get(e.row);
      if (!occ) {
        occ = new Array<boolean>(cols).fill(false);
        occupied.set(e.row, occ);
      }
      for (let c = e.col; c < e.col + Math.max(1, e.colSpan); c++) if (c >= 0 && c < cols) occ[c] = true;
    }
    const candidates: Array<{ row: number; start: number; end: number }> = [];
    for (let row = rowFrom; row <= rowTo; row++) {
      if (blockedRows.has(row)) continue;
      const occ = occupied.get(row) ?? new Array<boolean>(cols).fill(false);
      let c = 0;
      while (c < cols) {
        if (occ[c]) {
          c++;
          continue;
        }
        const start = c;
        while (c < cols && !occ[c]) c++;
        const end = c - 1;
        if (end - start + 1 >= GOBLIN_CONFIG.MIN_FREE_CELLS) candidates.push({ row, start, end });
      }
    }
    // Never spawn right on top of a blade (instant, unearned catch)
    const safe = candidates.filter(({ row, start, end }) => {
      const cy = row * ts + ts * 0.5;
      return !this.orbs.some(
        (o) => o.alive && Math.abs(o.y - cy) < 120 && o.x > start * ts - 60 && o.x < (end + 1) * ts + 60
      );
    });
    if (safe.length === 0) return null;
    const pick = safe[Math.floor(Math.random() * safe.length)];
    const col = pick.start + Math.floor(Math.random() * (pick.end - pick.start + 1));
    return { row: pick.row, col, start: pick.start, end: pick.end };
  }

  private onGoblinCaught(goblin: BlockEntity, payout: number): void {
    const cx = goblin.x + goblin.width * 0.5;
    const cy = goblin.y + goblin.height * 0.5;
    this.audio.playJackpot(cx);
    this.juice.triggerShake(7);
    this.juice.triggerHitStop(0.05);
    this.juice.triggerZoomPunch(0.04);
    this.floatingText.spawn(cx, cy - 26, `${i18n.t('goblin_jackpot')} +${formatCompact(payout)}`, '#fde047', 1.5);
    this.spawnCoinShower(cx, cy, 18);
    this.particles.emitConfetti(cx, cy, 26);
    this.particles.emitBurst(cx, cy, 24, '#fde047', 80, 320, 5, 0.6);
    PlatformSDK.happytime();
  }

  private onGoblinEscaped(goblin: BlockEntity): void {
    const cx = goblin.x + goblin.width * 0.5;
    const cy = goblin.y + goblin.height * 0.5;
    this.floatingText.spawn(cx, cy - 20, i18n.t('goblin_escaped'), '#cbd5e1', 1.15);
    this.particles.emitSmokePuff(cx, cy, 8, '#94a3b8');
    this.audio.playOrbExpired();
  }

  private getPayoutMultiplier(): number {
    return (this.frenzyTimerS > 0 ? 2 : 1) * (this.isGoldRushRun ? RETENTION_CONFIG.GOLD_RUSH_COIN_MULT : 1);
  }

  /** "Come back tomorrow" lines on the Run Summary. */
  private buildRetentionLines(): Array<{ text: string; iconUrl?: string; actionLabel?: string; onAction?: () => void }> {
    // A player 20 seconds in has no use for "come back tomorrow" yet
    if (this.save.runsCompleted < RETENTION_STRIP_MIN_RUNS) return [];
    const lines: Array<{ text: string; iconUrl?: string; actionLabel?: string; onAction?: () => void }> = [];
    if (!this.save.loginStreak.claimedToday) {
      lines.push({
        text: i18n.t('daily_ready'),
        iconUrl: UI_ICONS.chest,
        actionLabel: i18n.t('claim'),
        onAction: () => this.openDailyLogin(() => {
          this.resetShaft();
          this.resumeToAiming();
        }),
      });
    } else {
      const tomorrow = this.retention.getTomorrowLoginReward(this.save);
      lines.push({
        text: i18n
          .t('tomorrow_fmt')
          .replace('{d}', String(tomorrow.day))
          .replace('{reward}', i18n.t(tomorrow.labelKey as TranslationKey)),
        iconUrl: UI_ICONS.chest,
      });
    }
    const haul = this.retention.getOfflineHaulEstimate(this.save);
    if (haul > 0) {
      lines.push({ text: i18n.t('away_haul_fmt').replace('{n}', formatCompact(haul)), iconUrl: UI_ICONS.droneBadge });
    }
    return lines;
  }

  private openDailyLogin(onDone?: () => void): void {
    PlatformSDK.gameplayStop();
    this.stateMachine.transition('SHOP');
    this.audio.playModalOpen();
    this.retentionModals.showDailyLogin(
      this.save,
      () => {
        if (this.retention.claimDailyLoginReward(this.save, PlatformSDK.getServerTimeMs())) {
          this.audio.playUpgrade();
          this.persistSave();
        }
      },
      () => (onDone ? onDone() : this.resumeToAiming())
    );
    if (this.save.loginStreak.claimedToday) {
      const tomorrow = this.retention.getTomorrowLoginReward(this.save);
      this.retentionModals.appendNote(
        i18n.t('tomorrow_fmt').replace('{d}', String(tomorrow.day)).replace('{reward}', i18n.t(tomorrow.labelKey as TranslationKey))
      );
    }
  }

  /** Returning players see today's streak reward immediately instead of hunting for the button. */
  private maybeAutoOpenDailyLogin(): void {
    if (this.save.runsCompleted < 1 || this.save.loginStreak.claimedToday) return;
    if (this.stateMachine.state !== 'AIMING') return;
    this.openDailyLogin();
  }

  private toggleGoldRush(): void {
    const nowMs = PlatformSDK.getServerTimeMs();
    if (this.stateMachine.state !== 'AIMING') return;
    if (!this.retention.isGoldRushAvailable(this.save, nowMs)) {
      this.audio.playError();
      this.hud.showToast(i18n.t('gold_rush_in_fmt').replace('{t}', formatCountdown(msUntilNextUtcDay(nowMs))));
      return;
    }
    this.goldRushArmed = !this.goldRushArmed;
    this.audio.playClick();
    this.resetShaft();
    if (this.goldRushArmed) this.hud.showToast(i18n.t('gold_rush_armed'), 2200);
  }

  /** Replace the in-memory save (late cloud recovery) and re-sync dependent state. */
  private adoptSave(next: SaveData): void {
    const nowMs = PlatformSDK.getServerTimeMs();
    this.save = next;
    if (this.economy.isDroneUnlocked(this.save)) this.save.droneAnnounced = true;
    this.retention.refreshDailyQuestsIfNeeded(this.save, nowMs);
    this.retention.syncLoginStreakState(this.save, nowMs);
    this.audio.setUserMuted(this.save.settings.muted);
    this.audio.setSfxMuted(this.save.settings.sfxMuted);
    this.audio.setMusicVolume(this.save.settings.musicVolume ?? (this.save.settings.musicMuted ? 'off' : 'high'));
    this.ftue.setAimMode(this.save.settings.aimMode);
    this.ftue.setVisible(!this.save.ftueDone && this.stateMachine.state === 'AIMING');
  }

  /** The portal SDK came up after the boot timeout: merge the cloud save and resume cloud sync. */
  private async onSdkLateReady(): Promise<void> {
    const nowMs = PlatformSDK.getServerTimeMs();
    let cloud: SaveData | null = null;
    try {
      const raw = await PlatformSDK.loadCloudData();
      cloud = raw ? parseAndMigrateSave(raw, nowMs) : null;
    } catch (err) {
      recordCrash('rejection', err);
    }
    if (cloud && resolveSaveConflict(this.save, cloud) === cloud) {
      if (this.stateMachine.state === 'AIMING' || this.stateMachine.state === 'TITLE') {
        this.adoptSave(cloud);
        this.resetShaft();
      } else {
        this.pendingCloudSave = cloud;
      }
    } else {
      // Local progress is ahead (or no cloud save yet): push it now that cloud sync works
      this.persistSave();
    }
  }

  private canUseFrenzy(): boolean {
    return this.save.runsCompleted >= 1 || !this.inFocus();
  }

  private registerFrenzyHit(): void {
    if (!this.canUseFrenzy()) return;
    const t = this.runElapsedS;
    const times = this.frenzyHitTimes;
    times.push(t);
    while (times.length > 0 && t - times[0] > FRENZY_HIT_WINDOW_S) times.shift();
    const need = FRENZY_BASE_HITS + FRENZY_HITS_PER_BLADE * this.economy.getEffectiveMultiOrbCount(this.save);
    if (times.length >= need) {
      times.length = 0;
      this.triggerFrenzy();
    }
  }

  private registerFrenzyTnt(): void {
    if (!this.canUseFrenzy()) return;
    const t = this.runElapsedS;
    const times = this.frenzyTntTimes;
    times.push(t);
    while (times.length > 0 && t - times[0] > FRENZY_TNT_WINDOW_S) times.shift();
    if (times.length >= 2) {
      times.length = 0;
      this.triggerFrenzy();
    }
  }

  private triggerFrenzy(): void {
    if (this.stateMachine.state !== 'RUNNING') return;
    if (this.frenzyTimerS > 0) {
      this.frenzyTimerS = Math.min(FRENZY_MAX_S, this.frenzyTimerS + FRENZY_EXTEND_S);
      return;
    }
    if (this.frenzyCooldownS > 0) return;
    this.frenzyTimerS = FRENZY_DURATION_S;
    this.audio.playRiser();
    this.audio.setMusicHype(true);
    this.juice.triggerShake(6);
    this.juice.triggerVignette(0.25);
    this.floatingText.spawn(PHYSICS_CONFIG.SHAFT_WIDTH * 0.5, this.cameraY + 200, `${i18n.t('frenzy_label')}!`, '#fb923c', 1.45);
  }

  private updateFrenzyOverlay(): void {
    const active = this.frenzyTimerS > 0 && this.stateMachine.state === 'RUNNING';
    if (!active) {
      if (this.frenzyEl.style.display !== 'none') this.frenzyEl.style.display = 'none';
      return;
    }
    this.frenzyEl.style.display = 'block';
    const text = `${i18n.t('frenzy_label')} · ${this.frenzyTimerS.toFixed(1)}s`;
    if (text !== this.frenzyPillText) {
      this.frenzyPillText = text;
      this.frenzyPillEl.textContent = text;
    }
  }

  /** One-time celebration when the companion drone first comes online (purchase or depth). */
  private checkDroneAnnouncement(): void {
    if (this.save.droneAnnounced || !this.economy.isDroneUnlocked(this.save)) return;
    this.save.droneAnnounced = true;
    this.audio.playUpgrade();
    this.hud.showToast(i18n.t('drone_online'), 2200);
    this.floatingText.spawn(this.drone.x, this.drone.y - 20, i18n.t('drone_online'), '#38bdf8', 1.3);
  }

  /** Quick-upgrade dock while aiming: 3 smart chips on phones, 6 hotkeyed rows on desktop. */
  private updateQuickDock(): void {
    const show =
      this.stateMachine.state === 'AIMING' && this.save.runsCompleted > 0 && !this.suspendedForOtherTab;
    if (!show) {
      if (this.quickDock.el.style.display !== 'none') this.quickDock.el.style.display = 'none';
      this.quickDockKey = '';
      const consoleEl = this.uiRoot.querySelector('.rm-arcade-console') as HTMLElement | null;
      const layoutNow = this.viewport.getLayout();
      if (!layoutNow.isPortrait || !consoleEl) {
        this.uiRoot.style.removeProperty('--rm-aim-stats-bottom');
      } else {
        const consoleTop = consoleEl.getBoundingClientRect().top || layoutNow.cssHeight - 96;
        this.uiRoot.style.setProperty('--rm-aim-stats-bottom', `${Math.max(12, Math.round(layoutNow.cssHeight - consoleTop + 8))}px`);
      }
      return;
    }
    const layout = this.viewport.getLayout();
    const desktop = layout.cssWidth >= DESKTOP_DOCK_MIN_WIDTH && !layout.isPortrait;
    const levels = UPGRADES.map((u) => this.save.upgrades[u.id]).join(',');
    const key = `${desktop ? 'd' : 'm'}|${layout.cssWidth}x${layout.cssHeight}|${Math.floor(this.save.coins)}|${levels}`;
    if (key === this.quickDockKey) return;
    this.quickDockKey = key;
    this.quickDock.el.classList.toggle('rm-quick-dock-desktop', desktop);
    const allowed = this.focusUpgrades();
    this.quickDock.render(
      desktop ? pickCoreUpgrades(this.save, this.economy, allowed) : pickQuickUpgrades(this.save, this.economy, 3, allowed)
    );
    if (!desktop) {
      // Sit just above the bottom console, whose height varies with width & language
      const consoleEl = this.uiRoot.querySelector('.rm-arcade-console') as HTMLElement | null;
      const consoleTop = consoleEl?.getBoundingClientRect().top ?? layout.cssHeight - 110;
      const dockBottom = Math.max(12, Math.round(layout.cssHeight - consoleTop + 8));
      this.quickDock.el.style.bottom = `${dockBottom}px`;
      const dockHeight = this.quickDock.el.offsetHeight || 54;
      this.uiRoot.style.setProperty('--rm-aim-stats-bottom', `${dockBottom + dockHeight + 6}px`);
    } else {
      this.quickDock.el.style.bottom = '';
      this.uiRoot.style.removeProperty('--rm-aim-stats-bottom');
    }
  }

  /** One-tap purchase from the summary / dock / desktop strip (no shop modal). */
  private quickBuy(id: UpgradeId): boolean {
    if (!this.economy.buyUpgrade(this.save, id)) {
      this.audio.playError();
      return false;
    }
    this.audio.playUpgrade();
    this.fireHaptic('light');
    this.persistSave();
    return true;
  }

  private recallAllOrbs(): void {
    this.audio.playRecall();
    for (const orb of this.orbs) {
      if (orb.alive) {
        this.particles.emitSparks(orb.x, orb.y, 10, '#fde047');
        orb.alive = false;
      }
    }
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (c.alive) {
        c.magnetized = true;
        c.life = Math.min(c.life, 1.35);
      }
    }
    this.pendingVolleyOrbs = 0;
  }

  private applySpeedMultiplier(mult: number): void {
    this.loop.setSpeedMultiplier(mult);
    this.audio.setSpeedMultiplier(mult);
  }

  /**
   * Auto hyper-speed: when blades stop damaging blocks, ramp 2x -> 3x so trailing bounces feel
   * frenetic, then auto-recall with a coin vacuum instead of minutes of idle pinball.
   */
  private updateDeadTimeEscalation(): void {
    const idle = this.runElapsedS - this.lastProgressRunS;
    const target = idle >= AUTO_SPEED_3X_IDLE_S ? 3 : idle >= AUTO_SPEED_2X_IDLE_S ? 2 : 1;
    const desired = Math.max(this.userSpeedMult, target);
    if (this.loop.getSpeedMultiplier() !== desired) {
      this.applySpeedMultiplier(desired);
    }
    if (idle >= AUTO_RECALL_IDLE_S && this.pendingVolleyOrbs <= 0 && this.victorySlowMoTimer <= 0) {
      this.lastProgressRunS = this.runElapsedS;
      const midX = PHYSICS_CONFIG.SHAFT_WIDTH * 0.5;
      this.floatingText.spawn(midX, this.cameraY + 220, i18n.t('shaft_cleared'), '#fde047', 1.3);
      this.recallAllOrbs();
    }
  }

  private toSfxMaterial(block: BlockEntity): SfxMaterial {
    if (block.kind === 'strata' && block.biomeIndex === 1) return 'crystal';
    switch (block.kind) {
      case 'granite':
      case 'ore':
      case 'frost':
      case 'boss_core':
      case 'boss_armor':
      case 'boss_shard':
      case 'tnt':
      case 'vault':
      case 'splitter':
      case 'laser':
        return block.kind;
      default:
        return 'strata';
    }
  }

  private getPhysicsModifiers() {
    const skin = this.skins.getEquippedSkin(this.save);
    return {
      bladePassive: skin.passiveId,
      overclockActive: this.overclockTimerS > 0,
      frenzyActive: this.frenzyTimerS > 0,
      gravityMult: this.currentAnomaly?.gravityMult ?? 1,
      tntRadiusMult: this.currentAnomaly?.tntRadiusMult ?? 1,
      artifactStacks: this.artifacts.getAllStacks(),
      relicPotencyMult: this.economy.getRelicPotencyMult(this.save),
      activeWeakPointCoreIndex: this.activeWeakPointCoreIndex,
    };
  }

  private activateMagPulse(targetPoint?: { x: number; y: number }): void {
    if (this.stateMachine.state !== 'RUNNING') return;
    if (this.magPulseCooldownS > 0) {
      this.magPulseBufferTimerS = 0.18;
      this.magPulseBufferTarget = targetPoint;
      if (this.magPulseCooldownS > 0.35) {
        this.audio.playError();
      }
      return;
    }
    this.magPulseBufferTimerS = 0;
    this.magPulseBufferTarget = undefined;
    this.magPulseCooldownS = this.economy.getMagPulseCooldownS(this.save);
    this.save.magPulseUses = (this.save.magPulseUses ?? 0) + 1;
    this.audio.playMagPulse();
    this.fireHaptic('medium');
    this.juice.triggerShake(5);
    const pulses = this.physics.triggerMagPulseSlam(
      this.orbs,
      this.entities,
      this.coins,
      this.save.upgrades.orevalue,
      this.save.upgrades.orbsize,
      this.save.prestigeLevel,
      this.save.ascensionTier,
      this.getPhysicsModifiers(),
      targetPoint
    );
    if (targetPoint) {
      this.magPulseShockwaves.push({
        x: targetPoint.x,
        y: targetPoint.y,
        radius: 14,
        maxRadius: 72,
        alpha: 0.9,
      });
    }
    for (const p of pulses) {
      this.magPulseShockwaves.push({
        x: p.x,
        y: p.y,
        radius: 26,
        maxRadius: p.radius,
        alpha: 1,
      });
    }
  }

  private activateOverclock(): void {
    if (this.stateMachine.state !== 'RUNNING' || this.inFocus()) return;
    if (this.overclockTimerS > 0 || this.overclockCharges <= 0) {
      this.audio.playError();
      return;
    }
    this.overclockCharges -= 1;
    const surgeStacks = this.artifacts.getStack('overclock_surge');
    this.overclockTimerS = this.economy.getOverclockDurationS(this.save, surgeStacks);
    this.audio.playOverclock();
    this.fireHaptic('medium');
    this.juice.triggerShake(4.5);
    if (surgeStacks > 0) {
      this.magPulseCooldownS = 0;
      this.activateMagPulse();
    }
  }

  /** Opens a Relic Draft; returns false when it can't (not RUNNING, e.g. another draft is open). */
  private openPerkDraft(source: 'vault' | 'boss'): boolean {
    if (this.stateMachine.state !== 'RUNNING') return false;
    let choices = this.artifacts.rollDraftChoices(3);
    if (choices.length === 0) return false;
    this.audio.playPerkOpen(source === 'vault' ? 180 : 0);
    this.stateMachine.transition('PERK_DRAFT');
    this.perkDraftModal.show({
      choices,
      currentStacks: this.artifacts.getAllStacks(),
      source,
      shards: this.save.shards,
      activeSynergies: this.artifacts.getActiveSynergyCounts(),
      onSelect: (id: ArtifactId) => {
        this.artifacts.addArtifact(id);
        this.audio.playPerkSelect();
        this.stateMachine.transition('RUNNING');
        const hasAliveOrb = this.orbs.some((o) => o.alive);
        if (!hasAliveOrb && this.pendingVolleyOrbs <= 0 && this.victorySlowMoTimer <= 0) {
          this.finishRun();
        }
      },
      onReroll: () => {
        if (this.save.shards < RELIC_REROLL_SHARDS) return null;
        this.save.shards -= RELIC_REROLL_SHARDS;
        this.audio.playShardReroll();
        this.persistSave();
        choices = this.artifacts.rollDraftChoicesExcluding(
          3,
          choices.map((c) => c.id)
        );
        return choices;
      },
      onFreeRerollAd: async () => {
        const res = await this.monetization.showRewarded('rv_relic_reroll');
        if (!res.rewarded) {
          this.showAdFailureToast(res.reason);
          return null;
        }
        this.audio.playShardReroll();
        choices = this.artifacts.rollDraftChoicesExcluding(
          3,
          choices.map((c) => c.id)
        );
        return choices;
      },
    });
    return true;
  }

  private resetShaft(): void {
    this.entities = [];
    this.orbs.length = 0;
    this.artifacts.resetRun();
    this.vaultDrafts.reset();
    this.magPulseShockwaves.length = 0;
    this.lightningArcs.length = 0;
    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      this.coins[i].alive = false;
    }
    this.cameraY = 0;
    this.bossIntroShown = false;
    this.drone.y = 120;
    this.particles.clear();
    this.floatingText.clear();
    this.juice.clear();
    this.magPulseBufferTimerS = 0;
    this.magPulseBufferTarget = undefined;
    this.runEndSettleTimerS = -1;
    this.entityCompactCounter = 0;

    if (this.pendingCloudSave) {
      const cloud = this.pendingCloudSave;
      this.pendingCloudSave = null;
      if (resolveSaveConflict(this.save, cloud) === cloud) this.adoptSave(cloud);
    }
    const firstRun = this.save.runsCompleted === 0;
    const goldRush = this.goldRushArmed;
    const runSeed = goldRush
      ? this.retention.goldRushSeed(PlatformSDK.getServerTimeMs())
      : firstRun
      ? undefined
      : shaftSeedForRun(this.save.runsCompleted);
    const introStage = goldRush ? undefined : this.firstSession.introStage(this.save.runsCompleted);
    this.currentAnomaly =
      introStage === undefined
        ? rollShaftAnomaly(this.save.runsCompleted, runSeed, goldRush)
        : null;
    this.passedRingIds = [];
    this.lastAnnouncedBiomeIdx = this.progression.getSelectedBiome(this.save).index;

    this.generator.reset({
      baseRowOffset: this.progression.getBaseRowOffset(this.save),
      luckLevel: this.save.upgrades.luck,
      bossGateHpByBiome: this.save.bossGateHpByBiome,
      unlockedBiomeIndex: this.save.unlockedBiomeIndex,
      ascensionTier: this.save.ascensionTier,
      // Fresh layout every run (was a constant seed: every Quarry run was identical);
      // the hand-built TNT starter cluster only appears on the very first run.
      seed: runSeed,
      ftueCluster: firstRun && !goldRush,
      oreBoost: (goldRush ? RETENTION_CONFIG.GOLD_RUSH_ORE_BOOST : 0) + (this.currentAnomaly?.oreBoost ?? 0),
      tntBonus: this.currentAnomaly?.tntBonus ?? 0,
      bumperBonus: this.currentAnomaly?.bumperBonus ?? 0,
      splitterBonus: this.currentAnomaly?.splitterBonus ?? 0,
      ringBonus: this.currentAnomaly?.ringBonus ?? 0,
      geodeBonus: this.currentAnomaly?.geodeBonus ?? 0,
      earlyVaultDepthM: this.firstSession.earlyVaultDepthM(this.save.runsCompleted, this.save.stats.vaultsBroken),
      introStage,
      noOverclockPickups: this.inFocus(),
    });
    this.generator.ensureChunksUpToRow(24, this.entities);
    this.renderer.prefetchForBiome(this.progression.getSelectedBiome(this.save).index, this.save.equippedSkin);
    this.placeBullseye();
  }

  /** Mark one block the first shot can reach as this shaft's Bullseye Crystal (from run 2). */
  private placeBullseye(): void {
    this.bullseyeId = null;
    this.aimShot.cancel();
    if (this.save.runsCompleted < AIM_BONUS_CONFIG.MIN_RUNS_COMPLETED) return;
    const orbR = this.economy.getEffectiveOrbRadius(this.save);
    this.bullseyeId = pickBullseyeTarget(this.entities, (a) => {
      const m = getMuzzlePosition(PHYSICS_CONFIG.SHAFT_WIDTH * 0.5, PHYSICS_CONFIG.LAUNCHER_Y, a);
      const p = this.physics.computeTrajectoryPreview(m.x, m.y, a, orbR, this.entities);
      return { impactBlockId: p.impactBlockId, secondImpactBlockId: p.secondImpactBlockId };
    });
    const earned = this.save.stats.bullseyes + this.save.stats.bankShots;
    if (this.stateMachine.state !== 'TITLE' && this.bullseyeId !== null && earned === 0 && !this.bullseyeHintShown) {
      this.bullseyeHintShown = true;
      this.hud.showToast(i18n.t('bullseye_hint'), 4500);
    }
  }

  private awardAimBonus(kind: AimBonusKind, block: BlockEntity): void {
    const bank = kind === 'bank';
    const cx = block.x + block.width * 0.5;
    const cy = block.y + block.height * 0.5;
    const coins = Math.round(aimBonusCoins(this.save.recentRunEarnings, kind) * this.getPayoutMultiplier());
    this.runCoins += coins;
    this.runAimBonusCoins += coins;
    this.save.coins += coins;
    this.save.totalCoinsEarned += coins;
    if (bank) this.save.stats.bankShots += 1;
    else this.save.stats.bullseyes += 1;
    this.bullseyeId = null;
    this.audio.playBullseye(bank, cx);
    this.juice.triggerHitStop(bank ? 0.08 : 0.05);
    this.juice.triggerShake(bank ? 8 : 5);
    this.juice.triggerZoomPunch(bank ? 0.05 : 0.03);
    const color = bank ? '#fde047' : '#67e8f9';
    this.floatingText.spawn(cx, cy - 30, `${i18n.t(bank ? 'bank_shot' : 'bullseye')} +${formatCompact(coins)}`, color, 1.6);
    this.spawnCoinShower(cx, cy, bank ? 22 : 12);
    this.particles.emitConfetti(cx, cy, bank ? 26 : 16);
    this.particles.emitBurst(cx, cy, bank ? 28 : 16, color, 80, 320, 5, 0.6);
    if (bank) PlatformSDK.happytime();
    // Teach the bank shot right after the first bullseye
    else if (this.save.stats.bullseyes === 1 && this.save.stats.bankShots === 0) {
      this.hud.showToast(i18n.t('bank_hint'), 3200);
    }
  }

  private launchVolley(angleRad: number): void {
    this.audio.playLaunch();
    this.fireHaptic('light');
    this.aimFeedback = null;
    this.aimAngleRad = null;
    this.trajectoryDots = [];
    this.trajectoryImpact = null;
    this.trajectorySecondImpact = null;
    this.firstBounceIsWall = false;
    this.predictedBlastIds = [];
    this.lastAimLockBlockId = null;
    this.stateMachine.transition('RUNNING');
    this.applySpeedMultiplier(this.userSpeedMult);
    this.lastProgressRunS = 0;
    this.cinematicTimerS = 0;
    this.shot1CascadeStep = 0;
    this.hitChain.reset();
    this.chainPulse = 0;
    this.sparkTimerS = 0;
    this.audio.setMusicHype(false);
    this.goblinSpawned = false;
    this.goblinNextTryS = 0;
    const forceGoblin = this.firstSession.shouldForceGoblin(this.save.runsCompleted);
    this.goblinSpawnAtS =
      forceGoblin ||
      (this.save.runsCompleted >= GOBLIN_CONFIG.MIN_RUNS_COMPLETED && Math.random() < GOBLIN_CONFIG.SPAWN_CHANCE)
        ? GOBLIN_CONFIG.SPAWN_DELAY_MIN_S +
          Math.random() * (GOBLIN_CONFIG.SPAWN_DELAY_MAX_S - GOBLIN_CONFIG.SPAWN_DELAY_MIN_S)
        : -1;
    this.isGoldRushRun = this.goldRushArmed;
    if (this.goldRushArmed) {
      this.goldRushArmed = false;
      this.retention.markGoldRushPlayed(this.save, PlatformSDK.getServerTimeMs());
      this.persistSave();
      this.floatingText.spawn(PHYSICS_CONFIG.SHAFT_WIDTH * 0.5, 200, i18n.t('gold_rush_armed'), '#fde047', 1.4);
    }
    this.frenzyTimerS = 0;
    this.frenzyCooldownS = 0;
    this.frenzyHitTimes.length = 0;
    this.frenzyTntTimes.length = 0;
    this.runCoins = 0;
    this.runStartBestDepthM = this.save.maxDepthMeters;
    const selectedStartDepth = this.progression.getSelectedBiome(this.save).startDepthM;
    this.runMaxDepthM = selectedStartDepth;
    this.runElapsedS = 0;
    this.runAutosaveTimerS = 0;
    this.isFullShaftRun = selectedStartDepth === 0;
    this.runBlocksSmashed = 0;
    this.runMaxCombo = 0;
    this.runTntCount = 0;
    this.clearedBiome6ThisRun = false;
    this.victorySlowMoTimer = 0;
    this.pendingVictoryTier = null;
    this.magPulseCooldownS = 0;
    this.magPulseBufferTimerS = 0;
    this.magPulseBufferTarget = undefined;
    this.runEndSettleTimerS = -1;
    this.overclockCharges = 1;
    this.overclockTimerS = 0;
    this.overclockBreakCounter = 0;
    this.weakPointTimerS = 0;
    this.bossShardTimerS = 0;

    if (this.save.overdrivePasses > 0) {
      this.save.overdrivePasses -= 1;
      this.isOverdriveRun = true;
    } else {
      this.isOverdriveRun = false;
    }

    const totalOrbs = this.economy.getEffectiveMultiOrbCount(this.save);
    const newBlade = isBladeUpgradeLaunch(this.lastVolleyOrbs, totalOrbs);
    this.lastVolleyOrbs = totalOrbs;
    this.volleyAngleRad = angleRad;
    this.pendingVolleyOrbs = totalOrbs - 1;
    this.volleyTimerS = 0;
    this.volleySpawnIndex = 0;
    this.runAimBonusCoins = 0;
    this.spawnLauncherOrb(angleRad, false);
    const aimed = this.orbs[this.orbs.length - 1];
    if (aimed && this.bullseyeId !== null) this.aimShot.start(aimed.id);
    else this.aimShot.cancel();
    if (newBlade) this.celebrateNewBlade(totalOrbs);
  }

  /** New-player focus window: lifts after FOCUS_S, Biome 2 unlock, or 6 completed runs. */
  private inFocus(): boolean {
    return this.firstSession.isFocusForRun(
      this.monetization.getSessionElapsedS(),
      this.save.runsCompleted,
      this.save.unlockedBiomeIndex
    );
  }

  private syncMotionPrefs(): void {
    const shakeOn = this.save.settings.screenShake !== false;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reduced = Boolean(this.save.settings.reducedMotion) || prefersReduced;
    this.juice.setMotionPrefs(shakeOn, reduced);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('rm-reduced-motion', reduced);
    }
  }

  private focusUpgrades(): readonly UpgradeId[] | undefined {
    return this.inFocus() ? (CORE_UPGRADES as readonly UpgradeId[]) : undefined;
  }

  /** First sight of a boss gate this shaft: title card, riser, music shifts with bossActiveForAudio. */
  private showBossIntro(): void {
    this.bossIntroShown = true;
    this.audio.playRiser();
    this.juice.triggerVignette(0.3);
    this.juice.triggerShake(3);
    this.bossCardEl.style.display = 'block';
    this.bossCardEl.classList.remove('rm-boss-card-anim');
    void this.bossCardEl.offsetWidth; // restart the CSS animation
    this.bossCardEl.classList.add('rm-boss-card-anim');
    window.setTimeout(() => {
      this.bossCardEl.style.display = 'none';
    }, 2200);
  }

  /** A freshly bought blade gets its own moment: brief slow-mo while the volley fans out. */
  private celebrateNewBlade(blades: number): void {
    this.cinematicTimerS = Math.max(this.cinematicTimerS, 0.6);
    this.juice.triggerZoomPunch(0.05);
    this.juice.triggerShake(4);
    this.audio.playFanfare();
    this.floatingText.spawn(
      PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
      PHYSICS_CONFIG.LAUNCHER_Y + 150,
      i18n.t('blades_up_fmt').replace('{n}', String(blades)),
      '#fde047',
      1.6
    );
  }

  /** First time the record nears the first boss gate: point at the next big goal. */
  private announceBossAhead(remainingM: number): void {
    this.audio.playRiser();
    this.hud.showToast(i18n.t('boss_ahead_fmt').replace('{m}', String(remainingM)), 2600);
  }

  private spawnLauncherOrb(baseAngleRad: number, isVolleyFollowup: boolean = true): void {
    let angleRad = baseAngleRad;
    if (isVolleyFollowup) {
      this.volleySpawnIndex++;
      this.audio.playLaunchVolleyOrb(this.volleySpawnIndex);
      // Extra blades fan out alternately left/right of the aim line
      angleRad = volleyFanAngle(baseAngleRad, this.volleySpawnIndex);
    }
    this.turretRecoil = 1;
    const baseR = this.economy.getEffectiveOrbRadius(this.save);
    const radius = this.isOverdriveRun ? baseR * 1.4 : baseR;
    const bounces = this.economy.getEffectiveMaxBounces(this.save) + (this.currentAnomaly?.bonusBounces ?? 0);
    const damage = this.economy.getEffectiveDrillDamage(this.save) * (this.isOverdriveRun ? 1.5 : 1);
    const muzzle = getMuzzlePosition(
      PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
      PHYSICS_CONFIG.LAUNCHER_Y,
      angleRad
    );
    this.particles.emitDirectionalBurst(
      muzzle.x,
      muzzle.y,
      angleRad,
      0.45,
      9,
      '#fde047',
      160,
      340,
      3.6,
      0.24,
      'spark',
      true
    );

    const orb = this.physics.createOrb(
      muzzle.x,
      muzzle.y,
      angleRad,
      radius,
      bounces,
      damage,
      false,
      this.isOverdriveRun
    );
    this.orbs.push(orb);
  }

  private syncMusicStateIfChanged(): void {
    const selectedBiome = this.progression.getSelectedBiome(this.save);
    const viewDepth =
      selectedBiome.startDepthM +
      (this.cameraY / PHYSICS_CONFIG.TILE_SIZE) * PHYSICS_CONFIG.METERS_PER_ROW;
    const activeBiome = BiomeTheme.getBiomeAtDepth(viewDepth);
    const st = this.stateMachine.state;
    if (
      activeBiome.index === this.lastMusicBiomeIdx &&
      st === this.lastMusicState &&
      this.bossActiveForAudio === this.lastMusicBoss
    ) {
      return;
    }
    this.lastMusicBiomeIdx = activeBiome.index;
    this.lastMusicState = st;
    this.lastMusicBoss = this.bossActiveForAudio;
    this.audio.updateMusicState(activeBiome.index, st, this.bossActiveForAudio);
  }

  private fixedUpdate(dt: number): void {
    this.monetization.updateSessionTime(dt);
    this.timeS += dt;
    if (this.turretRecoil > 0) {
      this.turretRecoil = Math.max(0, this.turretRecoil - dt * 8);
    }

    this.syncMusicStateIfChanged();

    if (this.stateMachine.state !== 'RUNNING') return;

    this.runElapsedS += dt;
    this.runAutosaveTimerS += dt;
    if (this.runAutosaveTimerS >= RUN_AUTOSAVE_INTERVAL_S) {
      // Coins are credited to save.coins live; checkpoint so a crash mid-run loses <= 10s.
      // Also stamp activity so an unclean exit can't count active play as offline idle time.
      this.runAutosaveTimerS = 0;
      this.persistSave(true);
    }
    if (this.juice.consumeHitStop(dt)) {
      this.stepCoins(dt);

    // Periodically compact offscreen dead non-portal blocks so entity scans stay bounded at any depth
    if (++this.entityCompactCounter >= 60) {
      this.entityCompactCounter = 0;
      const pruneAboveY = this.cameraY - 360;
      let write = 0;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        const keep =
          e.alive ||
          e.y + e.height >= pruneAboveY ||
          e.kind === 'portal_entry' ||
          e.kind === 'portal_exit';
        if (keep) {
          this.entities[write++] = e;
        }
      }
      this.entities.length = write;
    }
      this.particles.update(dt);
      this.floatingText.update(dt);
      this.juice.update(dt);
      return;
    }

    let simDt = dt;
    if (this.victorySlowMoTimer > 0) {
      this.victorySlowMoTimer = Math.max(0, this.victorySlowMoTimer - dt);
      simDt = dt * 0.3;
    }
    if (this.cinematicTimerS > 0) {
      this.cinematicTimerS = Math.max(0, this.cinematicTimerS - dt);
      simDt = Math.min(simDt, dt * SHOT1_SLOWMO_SCALE);
    }

    if (this.pendingVolleyOrbs > 0) {
      this.volleyTimerS += simDt;
      if (this.volleyTimerS >= PHYSICS_CONFIG.MULTI_ORB_INTERVAL_S) {
        this.volleyTimerS -= PHYSICS_CONFIG.MULTI_ORB_INTERVAL_S;
        this.pendingVolleyOrbs--;
        this.spawnLauncherOrb(this.volleyAngleRad);
      }
    }

    if (this.magPulseCooldownS > 0) {
      this.magPulseCooldownS = Math.max(0, this.magPulseCooldownS - simDt);
    }
    if (this.magPulseBufferTimerS > 0) {
      this.magPulseBufferTimerS = Math.max(0, this.magPulseBufferTimerS - dt);
      if (this.magPulseCooldownS <= 0 && this.magPulseBufferTimerS > 0) {
        const bufferedTarget = this.magPulseBufferTarget;
        this.magPulseBufferTimerS = 0;
        this.magPulseBufferTarget = undefined;
        this.activateMagPulse(bufferedTarget);
      }
    }
    if (this.frenzyTimerS > 0) {
      this.frenzyTimerS = Math.max(0, this.frenzyTimerS - simDt);
      if (this.frenzyTimerS <= 0) {
        this.frenzyCooldownS = FRENZY_COOLDOWN_S;
        this.audio.setMusicHype(false);
      }
    } else if (this.frenzyCooldownS > 0) {
      this.frenzyCooldownS = Math.max(0, this.frenzyCooldownS - simDt);
    }
    if (this.overclockTimerS > 0) {
      this.overclockTimerS = Math.max(0, this.overclockTimerS - simDt);
    }

    // Update active Mag-Pulse shockwaves & Lightning Arc fades
    for (let i = this.magPulseShockwaves.length - 1; i >= 0; i--) {
      const w = this.magPulseShockwaves[i];
      w.radius += (w.maxRadius - w.radius) * Math.min(1, simDt * 12);
      w.alpha -= simDt * 3.1;
      if (w.alpha <= 0) this.magPulseShockwaves.splice(i, 1);
    }
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].alpha -= simDt * 5.2;
      if (this.lightningArcs[i].alpha <= 0) this.lightningArcs.splice(i, 1);
    }

    // Multi-Phase Boss: cycle 2.0x Weak-Point reticle & spawn Phase 2 Boss Shards < 50% HP
    const activeBiomeIdx = this.progression.getSelectedBiome(this.save).index;
    const aliveCores: BlockEntity[] = [];
    let bossTotalMax = 0;
    let bossTotalHp = 0;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.kind === 'boss_core' && e.biomeIndex === activeBiomeIdx) {
        bossTotalMax += e.maxHp;
        if (e.alive) {
          aliveCores.push(e);
          bossTotalHp += e.hp;
        }
      }
    }
    const wasPhase2 = this.bossPhase2Active;
    this.bossPhase2Active =
      bossTotalMax > 0 &&
      aliveCores.length > 0 &&
      bossTotalHp / bossTotalMax <= SKILL_CONFIG.BOSS_PHASE2_HP_RATIO;
    if (!wasPhase2 && this.bossPhase2Active) {
      this.audio.playBossPhase2();
    }

    if (aliveCores.length > 0) {
      this.weakPointTimerS += simDt;
      if (
        this.weakPointTimerS >= SKILL_CONFIG.BOSS_WEAKPOINT_CYCLE_S ||
        !aliveCores.some((c) => c.bossCoreIndex === this.activeWeakPointCoreIndex)
      ) {
        this.weakPointTimerS = 0;
        const pick = aliveCores[Math.floor(this.timeS * 2) % aliveCores.length];
        const nextCoreIdx = pick.bossCoreIndex ?? 0;
        if (nextCoreIdx !== this.activeWeakPointCoreIndex) {
          this.activeWeakPointCoreIndex = nextCoreIdx;
          this.audio.playWeakPointLock();
        }
      }

      if (this.bossPhase2Active) {
        this.bossShardTimerS += simDt;
        if (this.bossShardTimerS >= SKILL_CONFIG.BOSS_SHARD_INTERVAL_S) {
          this.bossShardTimerS = 0;
          const src = aliveCores[0];
          const shard = this.generator['createBlock']
            ? (this.generator as unknown as {
                createBlock: (k: 'boss_shard', c: number, r: number, d: number, b: number) => BlockEntity;
              }).createBlock('boss_shard', src.col, Math.max(2, src.row - 1), src.depthMeters, src.biomeIndex)
            : null;
          if (shard) {
            shard.width = 30;
            shard.height = 30;
            shard.radius = 15;
            shard.x = src.x + src.width * 0.5 - 15;
            shard.y = src.y - 20;
            shard.vy = -135;
            this.entities.push(shard);
            this.audio.playBossShardSpawn();
          }
        }
      }
    }

    const modifiers = this.getPhysicsModifiers();
    this.physics.step(
      simDt,
      this.orbs,
      this.entities,
      this.save.upgrades.orevalue,
      this.save.upgrades.orbsize,
      this.save.prestigeLevel,
      this.save.ascensionTier,
      modifiers
    );

    this.emitPowerSparks(simDt);
    this.updateGoblinSpawn();

    const droneStats = this.economy.getDroneStats(this.save);
    this.physics.stepCompanionDrone(
      simDt,
      this.drone,
      this.entities,
      this.coins,
      this.cameraY,
      droneStats,
      this.save.upgrades.orevalue,
      this.save.upgrades.orbsize,
      this.save.prestigeLevel,
      this.save.ascensionTier,
      modifiers
    );

    // Track deepest orb & generate chunks ahead
    let lowestY = 0;
    let anyAlive = false;
    for (const orb of this.orbs) {
      if (!orb.alive) continue;
      anyAlive = true;
      if (orb.y > lowestY) lowestY = orb.y;
    }

    if (anyAlive) {
      const targetCamY = Math.max(0, lowestY - PHYSICS_CONFIG.CAMERA_LOOKAHEAD_Y);
      const camDelta = targetCamY - this.cameraY;
      if (camDelta >= 0) {
        this.cameraY += camDelta * Math.min(1, dt * 7);
      } else if (camDelta < -18) {
        this.cameraY += (camDelta + 18) * Math.min(1, dt * 2.0);
      }
      const bottomRow = Math.ceil((this.cameraY + 1200) / PHYSICS_CONFIG.TILE_SIZE);
      this.generator.ensureChunksUpToRow(bottomRow, this.entities);

      const baseDepth = this.progression.getSelectedBiome(this.save).startDepthM;
      const orbDepth = baseDepth + (lowestY / PHYSICS_CONFIG.TILE_SIZE) * PHYSICS_CONFIG.METERS_PER_ROW;
      if (orbDepth > this.runMaxDepthM) {
        this.runMaxDepthM = orbDepth;
        const liveBiome = BiomeTheme.getBiomeAtDepth(orbDepth);
        if (liveBiome.index > this.lastAnnouncedBiomeIdx && liveBiome.index <= this.save.unlockedBiomeIndex) {
          this.lastAnnouncedBiomeIdx = liveBiome.index;
          this.audio.playBiomeUnlock();
          this.hud.showToast(
            i18n
              .t('entering_biome_fmt')
              .replace('{biome}', i18n.t(liveBiome.nameKey as TranslationKey))
              .replace('{mult}', String(liveBiome.coinMultiplier)),
            2400
          );
        }
      }
      if (orbDepth > this.save.maxDepthMeters) {
        const remaining = this.firstSession.isActive()
          ? bossAheadRemaining(this.save.maxDepthMeters, orbDepth, this.save.unlockedBiomeIndex)
          : null;
        this.save.maxDepthMeters = orbDepth;
        if (remaining !== null) this.announceBossAhead(remaining);
      }
    }

    this.stepCoins(dt);

    // Periodically compact offscreen dead non-portal blocks so entity scans stay bounded at any depth
    if (++this.entityCompactCounter >= 60) {
      this.entityCompactCounter = 0;
      const pruneAboveY = this.cameraY - 360;
      let write = 0;
      for (let i = 0; i < this.entities.length; i++) {
        const e = this.entities[i];
        const keep =
          e.alive ||
          e.y + e.height >= pruneAboveY ||
          e.kind === 'portal_entry' ||
          e.kind === 'portal_exit';
        if (keep) {
          this.entities[write++] = e;
        }
      }
      this.entities.length = write;
    }

    this.particles.update(simDt);
    this.floatingText.update(simDt);
    this.juice.update(simDt);
    if (anyAlive) {
      this.updateDeadTimeEscalation();
    }

    let anyFusingTnt = false;
    for (let i = 0; i < this.entities.length; i++) {
      const b = this.entities[i];
      if (b.alive && (b.tntFuseTimer ?? 0) > 0) {
        anyFusingTnt = true;
        break;
      }
    }

    if (this.pendingVictoryTier !== null && this.victorySlowMoTimer <= 0) {
      this.runEndSettleTimerS = -1;
      this.finishRun();
    } else if (!anyAlive && this.pendingVolleyOrbs <= 0 && this.victorySlowMoTimer <= 0 && !anyFusingTnt) {
      if (this.runEndSettleTimerS < 0) {
        this.runEndSettleTimerS = 0.35;
        for (let i = 0; i < this.coins.length; i++) {
          const c = this.coins[i];
          if (c.alive) {
            c.magnetized = true;
            c.life = Math.min(c.life, 1.35);
          }
        }
      } else {
        this.runEndSettleTimerS -= dt;
      }
      if (this.runEndSettleTimerS <= 0) {
        this.runEndSettleTimerS = -1;
        this.finishRun();
      }
    }
  }

  private stepCoins(dt: number): void {
    const wakeStacks = this.artifacts.getStack('magnetic_wake');
    const passiveMagnetBoost =
      this.skins.getEquippedSkin(this.save).passiveId === 'midas_magnetism' ? 1.4 : 1.0;
    const orbMagnetR = (58 + wakeStacks * 55) * passiveMagnetBoost;
    const orbMagnetRSq = orbMagnetR * orbMagnetR;

    let magnetTargetX = 56;
    let magnetTargetY = this.cameraY + 26;
    const coinRect = this.hud.getCoinsPillRect();
    if (coinRect && coinRect.width > 0) {
      const worldPt = this.viewport.clientToWorld(
        coinRect.left + coinRect.width * 0.5,
        coinRect.top + coinRect.height * 0.5,
        this.cameraY
      );
      magnetTargetX = Math.max(-440, Math.min(PHYSICS_CONFIG.SHAFT_WIDTH + 200, worldPt.x));
      magnetTargetY = worldPt.y;
    }
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (!c.alive) continue;
      if (!c.magnetized) {
        for (let k = 0; k < this.orbs.length; k++) {
          const o = this.orbs[k];
          if (!o.alive) continue;
          const dx = o.x - c.x;
          const dy = o.y - c.y;
          if (dx * dx + dy * dy <= orbMagnetRSq) {
            c.magnetized = true;
            break;
          }
        }
      }
      c.life -= dt;
      if (c.life <= 0) {
        c.alive = false;
        continue;
      }
      if (c.magnetized && c.life <= 1.38) {
        const dx = magnetTargetX - c.x;
        const dy = magnetTargetY - c.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 24) {
          c.alive = false;
          this.particles.emitBurst(c.x, c.y, 2, '#fde047', 20, 60, 2.5, 0.16);
          this.hud.pulseCoinsPill(180);
          this.audio.playCoinCollectTick(c.x);
          continue;
        }
        const pullT = Math.min(1, dt * 16);
        const targetVx = (dx / dist) * 1150;
        const targetVy = (dy / dist) * 1150;
        c.vx += (targetVx - c.vx) * pullT;
        c.vy += (targetVy - c.vy) * pullT;
      } else {
        c.vy += 520 * dt;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
    }
  }

  private finishRun(): void {
    this.cinematicTimerS = 0;
    this.audio.setMusicHype(false);
    const wasGoldRush = this.isGoldRushRun;
    this.isGoldRushRun = false;
    this.applySpeedMultiplier(1);
    PlatformSDK.gameplayStop();
    if (this.save.runsCompleted === 0 && this.runCoins < FIRST_RUN_PAYOUT_FLOOR) {
      // Guarantee the very first run always affords the first upgrade
      const bonus = FIRST_RUN_PAYOUT_FLOOR - this.runCoins;
      this.runCoins += bonus;
      this.save.coins += bonus;
      this.save.totalCoinsEarned += bonus;
      this.audio.playCoin(PHYSICS_CONFIG.SHAFT_WIDTH * 0.5);
      this.hud.showToast(`${i18n.t('first_dig_bonus')} +${bonus}`, 1800);
    }
    this.save.runsCompleted += 1;
    this.syncAndroidBottomBanner();
    this.save.stats.runsCompleted += 1;
    this.retention.recordQuestProgress(this.save, 'runsCompleted', 1);

    this.save.recentRunEarnings.push(Math.max(0, this.runCoins - this.runAimBonusCoins));
    if (this.save.recentRunEarnings.length > 3) {
      this.save.recentRunEarnings.shift();
    }
    if (!wasGoldRush) {
      // A 3x Gold Rush run must not inflate the offline Auto-Drill rate
      const mins = Math.max(0.25, this.runElapsedS / 60);
      this.save.recentRunCoinsPerMin = Math.max(40, Math.round(this.runCoins / mins));
    }
    this.save.lastActiveTimestamp = PlatformSDK.getServerTimeMs();

    this.progression.checkMasteryFeats(this.save, {
      blocksSmashed: this.runBlocksSmashed,
      maxCombo: this.runMaxCombo,
      tntChainMax: this.runTntCount,
      maxDepthMeters: this.runMaxDepthM,
      isFullShaftRun: this.isFullShaftRun,
    });
    this.skins.checkAndUnlockEligibleSkins(this.save);
    PlatformSDK.submitLeaderboardScore(Math.floor(this.save.maxDepthMeters));
    this.persistSave();

    if (this.pendingVictoryTier !== null) {
      const victoryTier = this.pendingVictoryTier;
      this.pendingVictoryTier = null;
      this.stateMachine.transition('ASCENSION_VICTORY');
      this.victoryModal.show({
        newTier: victoryTier,
        blocksSmashed: this.runBlocksSmashed,
        maxCombo: this.runMaxCombo,
        coinsEarned: this.runCoins,
        onDescendNextTier: () => {
          this.progression.selectBiome(this.save, 0);
          this.persistSave();
          this.resetShaft();
          this.resumeToAiming();
        },
        onOpenUpgrades: () => {
          this.openShop('upgrades', false);
        },
        onDoubleVictoryCoins: async () => {
          const res = await this.monetization.showRewarded('rv_double_run');
          if (res.rewarded) {
            this.save.coins += this.runCoins;
            this.save.totalCoinsEarned += this.runCoins;
            this.persistSave();
            return true;
          }
          this.showAdFailureToast(res.reason);
          return false;
        },
      });
      return;
    }

    this.stateMachine.transition('RUN_SUMMARY');

    const quiet = this.firstSession.isQuiet(this.monetization.getSessionElapsedS());
    const hasCriticalTarget = !quiet && this.entities.some(
      (e) =>
        e.alive &&
        (e.kind === 'vault' || e.kind === 'boss_core') &&
        e.hp / e.maxHp <= AD_CONFIG.RV_EXTRA_LAUNCH_HP_THRESHOLD
    );
    const showDouble =
      !quiet &&
      PlatformSDK.canShowRewardedAds() &&
      this.monetization.canOfferDoubleRun(this.save, this.runCoins);
    if (showDouble) {
      this.monetization.markDoubleRunOffered(this.save.runsCompleted);
    }
    this.skipNextMidgameBreak =
      !PlatformSDK.canShowRewardedAds() || showDouble || hasCriticalTarget;

    const affordableCount = UPGRADES.filter((u) => this.economy.canAfford(this.save, u.id)).length;
    const showSummary = () => {
      this.summary.show({
        coinsEarned: this.runCoins,
        coinsWallet: this.save.coins,
        shardsWallet: this.save.shards,
        maxDepthMeters: this.runMaxDepthM,
        isNewBest: this.runMaxDepthM > this.runStartBestDepthM && this.runMaxDepthM > 5,
        affordableUpgradeCount: affordableCount,
        showDoubleAd: showDouble,
        showExtraLaunchAd: hasCriticalTarget,
        clearedBiome6ViaElevator: this.clearedBiome6ThisRun && !this.isFullShaftRun,
        currentAscensionTier: this.save.ascensionTier,
        onRelaunch: () => this.prepareNextRun(),
        onOpenShop: () => this.openShop(),
        onSummaryTick: (p) => this.audio.playSummaryTick(p),
        nextGoal: computeNextGoal(this.save, this.economy),
        retention: this.buildRetentionLines(),
        highlights: {
          blocksSmashed: this.runBlocksSmashed,
          maxCombo: this.runMaxCombo,
          tntCount: this.runTntCount,
        },
        quick: {
          getChips: () => pickQuickUpgrades(this.save, this.economy, 3, this.focusUpgrades()),
          onBuy: (id) => this.quickBuy(id),
          getAffordableCount: () => UPGRADES.filter((u) => this.economy.canAfford(this.save, u.id)).length,
          guide: (() => {
            const id = firstUpgradeGuide(
              this.save.runsCompleted,
              this.save.upgrades,
              this.economy.canAfford(this.save, 'damage')
            );
            return id ? { id, hint: i18n.t('guide_first_upgrade') } : undefined;
          })(),
        },
        onStartZeroMeterRun: () => {
          this.progression.selectBiome(this.save, 0);
          this.persistSave();
          this.resetShaft();
          this.resumeToAiming();
        },
        onDoubleAd: async () => {
          const res = await this.monetization.showRewarded('rv_double_run');
          if (res.rewarded) {
            this.save.coins += this.runCoins;
            this.save.totalCoinsEarned += this.runCoins;
            this.persistSave();
            this.summary.hide();
            this.prepareNextRun();
          } else {
            this.showAdFailureToast(res.reason);
          }
        },
        onExtraLaunchAd: async () => {
          const res = await this.monetization.showRewarded('rv_extra_launch');
          if (res.rewarded) {
            this.summary.hide();
            this.cameraY = 0;
            this.resumeToAiming();
          } else {
            this.showAdFailureToast(res.reason);
          }
        },
      });
    };

    const isNewBest = this.runMaxDepthM > this.runStartBestDepthM && this.runMaxDepthM > 5;
    const skipEmpty = this.firstSession.shouldSkipEmptySummary(
      this.monetization.getSessionElapsedS(),
      this.save.runsCompleted,
      affordableCount,
      Boolean(this.pendingBiomeUnlock)
    );
    if (
      (skipEmpty ||
        (this.runElapsedS < SHORT_RUN_SKIP_S && this.save.runsCompleted > 1 && !this.pendingBiomeUnlock)) &&
      !showDouble &&
      !hasCriticalTarget
    ) {
      // Short run: no modal. Flash the haul (and any new best) and go straight back to aiming,
      // where the quick-upgrade dock is waiting. Early on nearly every run is a tiny new best,
      // so a best alone no longer forces the full summary.
      const coinsText = i18n.t('coins_toast_fmt').replace('{n}', formatCompact(this.runCoins));
      this.hud.showToast(isNewBest ? `${coinsText} · ${i18n.t('new_best_badge')}` : coinsText, 1300);
      this.skipNextMidgameBreak = false;
      void this.prepareNextRun();
      return;
    }

    const unlockData = this.pendingBiomeUnlock;
    this.pendingBiomeUnlock = null;
    if (unlockData) {
      this.skipNextMidgameBreak = false;
      const unlockedSpec = BIOMES[unlockData.biomeIndex];
      if (unlockedSpec) {
        this.audio.playBiomeUnlock();
        const biomeBonusCoins = Math.max(150, Math.round(250 * unlockedSpec.coinMultiplier));
        this.retentionModals.showBiomeUnlockModal(
          i18n.t(unlockedSpec.nameKey as TranslationKey),
          unlockedSpec.coinMultiplier,
          unlockData.unlockedSkinNames,
          showSummary,
          {
            bonusCoins: biomeBonusCoins,
            onClaim: async () => {
              const res = await this.monetization.showRewardedInterstitial('rv_biome_bonus');
              if (res.rewarded) {
                this.save.shards += AD_CONFIG.RV_FREE_SHARDS_AMOUNT;
                this.save.coins += biomeBonusCoins;
                this.save.totalCoinsEarned += biomeBonusCoins;
                this.audio.playShardReroll();
                this.persistSave();
                return true;
              }
              this.showAdFailureToast(res.reason);
              return false;
            },
          }
        );
        return;
      }
    }

    const shouldTryMidgame =
      !this.save.adsRemoved &&
      !this.skipNextMidgameBreak &&
      this.runElapsedS >= AD_CONFIG.MIDGAME_MIN_RUN_S &&
      PlatformSDK.canShowRewardedAds() &&
      this.monetization.canShowMidgameAd();
    this.skipNextMidgameBreak = false;
    if (shouldTryMidgame) {
      this.hud.showToast(i18n.t('short_break'), 500);
      window.setTimeout(async () => {
        if (this.stateMachine.state !== 'RUN_SUMMARY') return;
        await this.monetization.tryShowMidgameAd();
        if (this.stateMachine.state === 'RUN_SUMMARY') {
          showSummary();
        }
      }, AD_CONFIG.PRE_AD_CUE_S * 1000);
      return;
    }
    showSummary();
  }

  private async prepareNextRun(): Promise<void> {
    if (!isAndroidBuild() || this.save.adsRemoved || this.save.runsCompleted < 1) {
      PlatformSDK.clearAllBanners();
    } else {
      this.syncAndroidBottomBanner();
    }
    this.skipNextMidgameBreak = false;
    this.resetShaft();
    this.resumeToAiming();
  }

  private applyAdsRemovedPurchase(showToast: boolean = true): void {
    this.save.adsRemoved = true;
    PlatformSDK.getAdapter().setAdsSuppressed?.(true);
    PlatformSDK.clearAllBanners();
    this.audio.playFanfare();
    this.fireHaptic('success');
    this.persistSave(true);
    if (showToast) {
      this.hud.showToast(i18n.t('ads_removed_toast'), 2800);
    }
  }

  private openShop(initialTab: 'upgrades' | 'skins' = 'upgrades', returnToTitle: boolean = false): void {
    this.titleOverlay.dismissFloatingIntroBanner();
    PlatformSDK.gameplayStop();
    this.stateMachine.transition('SHOP');
    this.audio.playModalOpen();
    const freeCandidate =
      !this.firstSession.isQuiet(this.monetization.getSessionElapsedS()) &&
      this.monetization.canOfferFreeUpgrade(this.save.runsCompleted)
      ? this.economy.getCheapestNearlyAffordableUpgrade(
          this.save,
          AD_CONFIG.RV_FREE_UPGRADE_MIN_GAP,
          AD_CONFIG.RV_FREE_UPGRADE_MAX_GAP
        )
      : null;

    const refresh = () => {
      this.shop.render(
        this.save,
        this.economy,
        this.skins,
        this.progression,
        freeCandidate,
        shopCallbacks
      );
    };

    const shopCallbacks: import('./ui/ShopOverlay').ShopCallbacks = {
      canOfferFreeShards:
        !this.firstSession.isQuiet(this.monetization.getSessionElapsedS()) &&
        this.monetization.canOfferFreeShards(this.save.runsCompleted),
      onBuyUpgrade: (id: UpgradeId) => {
        if (this.economy.buyUpgrade(this.save, id)) {
          this.audio.playUpgrade();
          this.fireHaptic('light');
          this.persistSave();
          refresh();
        }
      },
      onFreeUpgradeAd: async (id: UpgradeId) => {
        const res = await this.monetization.showRewarded('rv_free_upgrade');
        if (res.rewarded) {
          this.monetization.markFreeUpgradeOffered(this.save.runsCompleted);
          this.economy.grantFreeUpgrade(this.save, id);
          this.audio.playUpgrade();
          this.persistSave();
          refresh();
        } else {
          this.showAdFailureToast(res.reason);
        }
      },
      onFreeShardsAd: async () => {
        const res = await this.monetization.showRewarded('rv_free_shards');
        if (res.rewarded) {
          this.monetization.markFreeShardsOffered(this.save.runsCompleted);
          shopCallbacks.canOfferFreeShards = false;
          this.save.shards += AD_CONFIG.RV_FREE_SHARDS_AMOUNT;
          this.audio.playShardReroll();
          this.persistSave();
          refresh();
        } else {
          this.showAdFailureToast(res.reason);
        }
      },
      onEquipSkin: (skinId: string) => {
        if (this.skins.equipSkin(this.save, skinId)) {
          this.audio.playClick();
          this.persistSave();
          refresh();
        }
      },
      onUnlockSkinCoins: (skinId: string) => {
        if (this.skins.unlockWithCoins(this.save, skinId)) {
          this.audio.playUpgrade();
          this.persistSave();
          refresh();
        }
      },
      onUnlockSkinShards: (skinId: string) => {
        if (this.skins.unlockWithShards(this.save, skinId)) {
          this.audio.playShardReroll();
          this.persistSave();
          refresh();
        }
      },
      getBuildSummary: () =>
        computeRigBuildSummary(this.save, this.artifacts, this.skins.getEquippedSkin(this.save)),
      onUnlockSkinAd: async (skinId: string) => {
        const res = await this.monetization.showRewarded('rv_skin_progress');
        if (res.rewarded) {
          this.skins.addRvProgress(this.save, skinId);
          this.audio.playUpgrade();
          this.persistSave();
          refresh();
        } else {
          this.showAdFailureToast(res.reason);
        }
      },
      onPrestige: () => {
        if (this.progression.triggerPrestige(this.save)) {
          this.audio.playUpgrade();
          this.persistSave();
          this.shop.close();
          this.resetShaft();
          this.stateMachine.transition('AIMING');
        }
      },
      onClose: () => {
        this.resetShaft();
        if (returnToTitle) {
          this.stateMachine.transition('TITLE');
          this.showTitleScreen();
        } else {
          this.resumeToAiming();
        }
      },
      removeAds: isAndroidBuild() && !this.save.adsRemoved
        ? {
            visible: true,
            priceString: BillingService.getCachedPriceString(),
            onPurchase: async () => {
              const res = await BillingService.purchaseRemoveAds();
              if (res.purchased || res.alreadyOwned) {
                this.applyAdsRemovedPurchase(true);
                refresh();
              } else if (!res.canceled) {
                this.hud.showToast(i18n.t('purchase_failed_toast'), 2200);
              }
            },
          }
        : undefined,
    };

    this.hud.hideToast();
    this.shop.focusUpgrades = this.focusUpgrades() ?? null;
    this.shop.open(
      this.save,
      this.economy,
      this.skins,
      this.progression,
      freeCandidate,
      shopCallbacks,
      initialTab
    );
    if (isAndroidBuild() && !this.save.adsRemoved) {
      void BillingService.getRemoveAdsInfo().then((info) => {
        if (info.owned && !this.save.adsRemoved) {
          this.applyAdsRemovedPurchase(true);
        } else if (shopCallbacks.removeAds && info.priceString !== shopCallbacks.removeAds.priceString) {
          shopCallbacks.removeAds.priceString = info.priceString;
        }
        refresh();
      });
    }
  }

  private openAchievements(fromTitle: boolean): void {
    if (!fromTitle) {
      PlatformSDK.gameplayStop();
    }
    this.hud.hideToast();
    this.stateMachine.transition('SHOP');
    this.audio.playModalOpen();
    this.achievementsModal.open(
      this.save,
      (featId) => {
        const reward = this.progression.claimMasteryFeat(this.save, featId);
        if (reward > 0) {
          this.audio.playUpgrade();
          this.persistSave();
        }
      },
      () => {
        if (fromTitle) {
          this.stateMachine.transition('TITLE');
          this.showTitleScreen();
        } else {
          this.resumeToAiming();
        }
      }
    );
  }

  private simulateFinalGateClear(oneShot: boolean): void {
    this.titleOverlay.hideImmediate();
    this.shop.close();
    this.summary.hide();
    this.victoryModal.hide();
    this.achievementsModal.hide();
    this.retentionModals.hide();

    this.save.unlockedBiomeIndex = ASCENSION_CONFIG.FINAL_BIOME_INDEX;
    this.progression.selectBiome(this.save, oneShot ? 0 : ASCENSION_CONFIG.FINAL_BIOME_INDEX);
    this.isFullShaftRun = oneShot;
    this.runMaxDepthM = ASCENSION_CONFIG.FINAL_GATE_DEPTH_M;
    this.save.maxDepthMeters = Math.max(this.save.maxDepthMeters, this.runMaxDepthM);
    this.runBlocksSmashed = Math.max(this.runBlocksSmashed, 145);
    this.runMaxCombo = Math.max(this.runMaxCombo, 28);
    this.save.stats.maxBounceCombo = Math.max(this.save.stats.maxBounceCombo, this.runMaxCombo);
    this.runTntCount = Math.max(this.runTntCount, 4);

    const simCoins = Math.max(this.runCoins, 2500);
    this.runCoins = simCoins;
    this.save.coins += simCoins;
    this.save.totalCoinsEarned += simCoins;

    const { ascended, newTier } = this.progression.completeFinalGateClear(
      this.save,
      oneShot,
      {
        blocksSmashed: this.runBlocksSmashed,
        maxCombo: this.runMaxCombo,
        timestamp: PlatformSDK.getServerTimeMs(),
      }
    );
    this.clearedBiome6ThisRun = true;
    this.victorySlowMoTimer = 0;
    this.pendingVictoryTier = ascended ? newTier : null;
    if (ascended) {
      this.audio.playVictoryFanfare();
      PlatformSDK.happytime();
    }
    this.orbs.length = 0;
    this.pendingVolleyOrbs = 0;
    this.finishRun();
  }

  private showTitleScreen(): void {
    this.hud.hideToast();
    this.ftue.setVisible(false);
    const biome = BIOMES[this.save.selectedBiomeIndex] ?? BIOMES[0];
    const affordableUpgrades = UPGRADES.filter((u) => this.economy.canAfford(this.save, u.id)).length;
    const hasClaimableQuests =
      this.save.dailyQuests.quests.some((q) => !q.claimed && q.progress >= q.target) ||
      (this.save.dailyQuests.quests.length > 0 &&
        this.save.dailyQuests.quests.every((q) => q.claimed) &&
        !this.save.dailyQuests.megaChestClaimed);

    this.titleOverlay.show({
      logoUrl: this.renderer.getLogoEmblemUrl(),
      coins: this.save.coins,
      shards: this.save.shards,
      bestDepthMeters: this.save.maxDepthMeters,
      biomeName: i18n.t(biome.nameKey as TranslationKey),
      ascensionTier: this.save.ascensionTier,
      affordableUpgrades,
      hasClaimableQuests,
      canClaimStreak: !this.save.loginStreak.claimedToday,
      hasUnclaimedFeats: this.progression.hasUnclaimedFeats(this.save),
      muted: this.audio.isMuted(),
      callbacks: {
        onUserGesture: () => {
          this.audio.unlock();
        },
        onPlay: () => {
          this.audio.unlock();
          this.stateMachine.transition('AIMING');
          this.ftue.setVisible(!this.save.ftueDone);
          if (!this.hasStartedGameplayOnce) {
            this.hasStartedGameplayOnce = true;
          }
          PlatformSDK.gameplayStart();
          this.maybeAutoOpenDailyLogin();
        },
        onToggleMute: () => {
          this.audio.unlock();
          this.save.settings.muted = this.audio.toggleMute();
          this.persistSave();
          this.showTitleScreen();
        },
        onOpenSettings: () => {
          this.openSettings(true);
        },
        onOpenUpgrades: () => {
          this.titleOverlay.hideImmediate();
          this.openShop('upgrades', true);
        },
        onOpenQuests: () => {
          this.titleOverlay.hideImmediate();
          this.stateMachine.transition('SHOP');
          this.audio.playModalOpen();
          this.retentionModals.showDailyQuests(
            this.save,
            this.retention,
            (qId) => {
              const reward = this.retention.claimQuest(this.save, qId);
              if (reward > 0) {
                this.audio.playUpgrade();
                this.persistSave();
              }
            },
            () => {
              if (this.retention.claimMegaChest(this.save)) {
                this.audio.playUpgrade();
                this.persistSave();
                this.retentionModals.hide();
                this.stateMachine.transition('TITLE');
                this.showTitleScreen();
              }
            },
            () => {
              this.stateMachine.transition('TITLE');
              this.showTitleScreen();
            }
          );
          this.retentionModals.appendNote(
            i18n.t('resets_in_fmt').replace('{t}', formatCountdown(msUntilNextUtcDay(PlatformSDK.getServerTimeMs())))
          );
        },
        onOpenStreak: () => {
          this.titleOverlay.hideImmediate();
          this.openDailyLogin(() => {
            this.stateMachine.transition('TITLE');
            this.showTitleScreen();
          });
        },
        onOpenAchievements: () => {
          this.titleOverlay.hideImmediate();
          this.openAchievements(true);
        },
      },
    });
  }

  private openSettings(fromTitle: boolean): void {
    this.audio.playModalOpen();
    const cachedPgs = PlayGamesService.getCachedStatus();
    const settingsCallbacks: import('./ui/SettingsModal').SettingsCallbacks = {
      onToggleSfx: () => {
        this.save.settings.sfxMuted = !this.save.settings.sfxMuted;
        this.audio.setSfxMuted(this.save.settings.sfxMuted);
        this.persistSave();
      },
      onToggleMusic: () => {
        this.audio.unlock();
        this.save.settings.musicMuted = !this.save.settings.musicMuted;
        this.audio.setMusicMuted(this.save.settings.musicMuted);
        this.save.settings.musicVolume = this.audio.getMusicVolume();
        this.persistSave();
      },
      onSetMusicVolume: (level) => {
        this.audio.unlock();
        this.save.settings.musicVolume = level;
        this.save.settings.musicMuted = level === 'off';
        this.audio.setMusicVolume(level);
        this.persistSave();
      },
      onToggleAimMode: () => {
        this.save.settings.aimMode =
          this.save.settings.aimMode === 'slingshot' ? 'direct' : 'slingshot';
        this.save.settings.aimModeUserSet = true;
        this.ftue.setAimMode(this.save.settings.aimMode);
        this.persistSave();
      },
      onToggleScreenShake: () => {
        this.save.settings.screenShake = this.save.settings.screenShake === false;
        this.syncMotionPrefs();
        this.persistSave();
      },
      onToggleReducedMotion: () => {
        this.save.settings.reducedMotion = !this.save.settings.reducedMotion;
        this.syncMotionPrefs();
        this.persistSave();
      },
      onToggleHaptics: isAndroidBuild()
        ? () => {
            this.save.settings.haptics = this.save.settings.haptics === false;
            this.fireHaptic('light');
            this.persistSave();
          }
        : undefined,
      onRestorePurchases: isAndroidBuild()
        ? async () => {
            const res = await BillingService.restoreRemoveAds();
            if (res.owned) {
              this.applyAdsRemovedPurchase(false);
              this.hud.showToast(i18n.t('purchases_restored_toast'), 2200);
            } else {
              this.hud.showToast(i18n.t('purchases_none_toast'), 2000);
            }
          }
        : undefined,
      cloudSave: isAndroidBuild()
        ? {
            configured: cachedPgs.configured,
            signedIn: cachedPgs.signedIn,
            playerName: cachedPgs.playerName,
            onSyncOrSignIn: async () => {
              let status = await PlayGamesService.getStatus();
              if (status.configured && !status.signedIn) {
                status = await PlayGamesService.signIn();
              }
              if (status.signedIn && status.playerName) {
                this.playerName = status.playerName;
              }
              if (status.signedIn) {
                const cloudRaw = await PlatformSDK.loadCloudData();
                if (cloudRaw) {
                  const cloudSave = parseAndMigrateSave(cloudRaw, PlatformSDK.getServerTimeMs());
                  const merged = resolveSaveConflict(this.save, cloudSave);
                  if (merged !== this.save) {
                    this.adoptSave(merged);
                    PlatformSDK.getAdapter().setAdsSuppressed?.(Boolean(this.save.adsRemoved));
                  }
                }
              }
              this.persistSave(true);
              if (settingsCallbacks.cloudSave) {
                settingsCallbacks.cloudSave.configured = status.configured;
                settingsCallbacks.cloudSave.signedIn = status.signedIn;
                settingsCallbacks.cloudSave.playerName = status.playerName;
              }
              this.hud.showToast(i18n.t('cloud_synced_toast'), 2000);
            },
          }
        : undefined,
      hasPrivacyOptions: PlatformSDK.getAdapter().hasPrivacyOptions?.() ?? false,
      onShowPrivacyOptions: () => {
        void PlatformSDK.getAdapter().showPrivacyOptions?.();
      },
      onSelectLocale: (locale: SupportedLocale) => {
        this.save.settings.localeOverride = locale;
        i18n.setLocale(locale);
        this.hud.refreshLabels();
        this.ftue.refreshText();
        this.persistSave();
      },
      onConfirmReset: () => {
        this.save = this.saveManager.resetProgress(PlatformSDK.getServerTimeMs());
        const json = JSON.stringify(this.save);
        void PlatformSDK.saveCloudData(json);
        this.audio.setUserMuted(false);
        this.audio.setSfxMuted(false);
        this.audio.setMusicVolume('high');
        this.save.settings.aimMode = this.getDefaultAimModeForDevice();
        this.save.settings.aimModeUserSet = false;
        this.ftue.setAimMode(this.save.settings.aimMode);
        i18n.setLocale(PlatformSDK.getLocale());
        this.hud.refreshLabels();
        this.ftue.refreshText();
        this.ftue.setVisible(true);
        this.returnToHome();
      },
      onClose: () => {
        if (fromTitle) {
          this.showTitleScreen();
        } else {
          this.resumeToAiming();
        }
      },
    };
    this.hud.hideToast();
    this.settingsModal.open(this.save, i18n.getLocale(), settingsCallbacks);
    if (isAndroidBuild()) {
      void PlayGamesService.getStatus().then((status) => {
        if (status.signedIn && status.playerName) {
          this.playerName = status.playerName;
        }
        if (settingsCallbacks.cloudSave) {
          settingsCallbacks.cloudSave.configured = status.configured;
          settingsCallbacks.cloudSave.signedIn = status.signedIn;
          settingsCallbacks.cloudSave.playerName = status.playerName;
        }
        this.settingsModal.render(this.save, i18n.getLocale(), settingsCallbacks);
      });
    }
  }

  private returnToHome(): void {
    PlatformSDK.gameplayStop();
    this.pausedFromState = null;
    this.orbs = [];
    this.pendingVolleyOrbs = 0;
    this.resetShaft();
    this.stateMachine.transition('TITLE');
    this.showTitleScreen();
  }

  private render(rawDt: number, alpha: number = 1): void {
    const focus = this.save.runsCompleted < FTUE_FOCUS_RUNS || this.inFocus();
    if (focus !== this.newPlayerFocus) {
      const unlockedFullRig = this.newPlayerFocus === true && !focus;
      this.newPlayerFocus = focus;
      this.hud.setNewPlayerFocus(focus);
      if (unlockedFullRig && this.save.runsCompleted >= FTUE_FOCUS_RUNS) {
        this.hud.showToast(i18n.t('full_rig_online'), 3200);
        this.audio.playFanfare();
      }
    }
    const selectedBiome = this.progression.getSelectedBiome(this.save);
    const viewDepth =
      selectedBiome.startDepthM +
      (this.cameraY / PHYSICS_CONFIG.TILE_SIZE) * PHYSICS_CONFIG.METERS_PER_ROW;
    const currentBiome = BiomeTheme.getBiomeAtDepth(viewDepth);

    const activeBounces = this.orbs.reduce(
      (sum, o) => (o.alive ? sum + o.bouncesLeft : sum),
      0
    );
    const affordableCount = UPGRADES.filter((u) => this.economy.canAfford(this.save, u.id)).length;
    const hasClaimableQuest = this.save.dailyQuests.quests.some(
      (q) => !q.claimed && q.progress >= q.target
    );

    const currentDepth = this.stateMachine.state === 'RUNNING' ? this.runMaxDepthM : selectedBiome.startDepthM;
    const bossStart = selectedBiome.startDepthM;
    const bossEnd = Number.isFinite(selectedBiome.endDepthM)
      ? selectedBiome.endDepthM
      : ASCENSION_CONFIG.FINAL_GATE_DEPTH_M;
    const bossSpan = Math.max(1, bossEnd - bossStart);
    const bossPct = ((currentDepth - bossStart) / bossSpan) * 100;
    const bossNear = bossEnd - currentDepth <= 15;
    const nextBiomeNum = Math.min(6, selectedBiome.index + 2);
    const gateDestroyed =
      selectedBiome.index === this.save.unlockedBiomeIndex ? bossGateDestroyedFraction(this.save) : 0;
    const bossText = gateDestroyed > 0.01 && this.stateMachine.state !== 'RUNNING'
      ? i18n.t('goal_boss_fmt').replace('{pct}', String(Math.min(99, Math.floor(gateDestroyed * 100))))
      : selectedBiome.index >= ASCENSION_CONFIG.FINAL_BIOME_INDEX
        ? `${Math.floor(currentDepth)}m / ${ASCENSION_CONFIG.FINAL_GATE_DEPTH_M}m (${i18n.t('boss_gate')})`
        : i18n
            .t('boss_progress_fmt')
            .replace('{cur}', String(Math.floor(currentDepth)))
            .replace('{target}', String(Math.floor(bossEnd)))
            .replace('{n}', String(nextBiomeNum));

    // Check if current biome's Bedrock Boss Gate is visible or damaged to display active Boss HP bar
    const viewHeightWorld = this.viewport.getLayout().cssHeight / this.viewport.getLayout().scale;
    let gateRow = -1;
    let gateCoresAlive = 0;
    let gateHp = 0;
    let gateMaxHp = 0;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (e.kind === 'boss_core' && e.biomeIndex === selectedBiome.index) {
        if (gateRow === -1) gateRow = e.row;
        if (e.row === gateRow) {
          gateMaxHp += e.maxHp;
          if (e.alive) {
            gateCoresAlive++;
            gateHp += e.hp;
          }
        }
      }
    }
    const gateY = gateRow * PHYSICS_CONFIG.TILE_SIZE;
    const gateVisibleOrDamaged =
      gateRow >= 0 &&
      gateCoresAlive > 0 &&
      (gateHp < gateMaxHp - 0.5 ||
        (gateY >= this.cameraY - 40 && gateY <= this.cameraY + viewHeightWorld + 60));
    this.bossActiveForAudio = bossNear || gateVisibleOrDamaged;
    if (
      !this.bossIntroShown &&
      this.stateMachine.state === 'RUNNING' &&
      gateRow >= 0 &&
      gateCoresAlive > 0 &&
      gateY >= this.cameraY - 40 &&
      gateY <= this.cameraY + viewHeightWorld - 120
    ) {
      this.showBossIntro();
    }

    const equippedSkin = this.skins.getEquippedSkin(this.save);
    const rigSummary = computeRigBuildSummary(this.save, this.artifacts, equippedSkin);
    const aimSummaryText = this.ftue.isVisible()
      ? undefined
      : i18n
          .t('aim_stats_pill')
          .replace('{blades}', String(rigSummary.blades))
          .replace('{bounces}', String(rigSummary.bounces))
          .replace('{dmg}', formatCompact(rigSummary.damage));

    this.hud.update({
      coins: this.save.coins,
      shards: this.save.shards,
      depthMeters: currentDepth,
      biomeName: i18n.t(currentBiome.nameKey as TranslationKey),
      bouncesLeft: activeBounces,
      isTitle: this.stateMachine.state === 'TITLE',
      isRunning: this.stateMachine.state === 'RUNNING',
      isAiming: this.stateMachine.state === 'AIMING',
      aimSummaryText,
      aimMode: this.save.settings.aimMode,
      muted: this.audio.isMuted(),
      speedMult: this.loop.getSpeedMultiplier(),
      hasElevator: this.save.unlockedBiomeIndex > 0,
      showOverdriveOffer:
        !this.firstSession.isQuiet(this.monetization.getSessionElapsedS()) &&
        this.save.overdrivePasses === 0 &&
        this.monetization.canOfferOverdriveTrial(this.save.runsCompleted),
      hasClaimableLogin: !this.save.loginStreak.claimedToday,
      hasClaimableQuest,
      hasUnclaimedFeats: this.progression.hasUnclaimedFeats(this.save),
      affordableUpgradeCount: affordableCount,
      bossProgressText: bossText,
      bossProgressPct: bossPct,
      bossNear,
      isFullShaftRun:
        (this.stateMachine.state === 'RUNNING'
          ? this.isFullShaftRun
          : selectedBiome.startDepthM === 0) &&
        this.stateMachine.state !== 'TITLE',
      ascensionTier: this.save.ascensionTier,
      activeGate: gateVisibleOrDamaged
        ? { coresAlive: gateCoresAlive, hp: gateHp, maxHp: gateMaxHp }
        : null,
      magPulseCooldown: this.magPulseCooldownS,
      magPulseMaxCooldown: this.economy.getMagPulseCooldownS(this.save),
      overclockCharges: this.overclockCharges,
      overclockActiveTimer: this.overclockTimerS,
      overclockBreakProgress: this.overclockBreakCounter,
      activePerks: this.artifacts.getActiveEntries(),
      playerName: this.playerName,
      supportsLeaderboard: PlatformSDK.supportsLeaderboards(),
      goldRush:
        this.save.runsCompleted >= 1 && this.stateMachine.state !== 'RUNNING'
          ? {
              available: this.retention.isGoldRushAvailable(this.save, PlatformSDK.getServerTimeMs()),
              armed: this.goldRushArmed,
              countdown: formatCountdown(msUntilNextUtcDay(PlatformSDK.getServerTimeMs())),
            }
          : null,
      anomaly: this.currentAnomaly
        ? {
            name: i18n.t(this.currentAnomaly.nameKey),
            desc: i18n.t(this.currentAnomaly.descKey),
            color: this.currentAnomaly.accentColor,
          }
        : null,
      frenzyProgress:
        this.canUseFrenzy() && this.stateMachine.state === 'RUNNING'
          ? this.frenzyTimerS > 0
            ? this.frenzyTimerS / FRENZY_MAX_S
            : Math.min(
                1,
                this.frenzyHitTimes.length /
                  Math.max(1, FRENZY_BASE_HITS + FRENZY_HITS_PER_BLADE * this.economy.getEffectiveMultiOrbCount(this.save))
              )
          : null,
      frenzyActive: this.frenzyTimerS > 0,
    });

    this.updateSlamCoach();
    const layoutBefore = this.viewport.getLayout();
    if (layoutBefore.isPortrait) {
      const clearY = this.hud.getStackClearY();
      if (clearY > 0) this.viewport.setTopSafeOffset(clearY + 6);
    }
    this.updateQuickDock();
    this.updateFrenzyOverlay();
    this.updateChainCounter(rawDt);
    this.checkDroneAnnouncement();

    const cleaveRatio =
      (PHYSICS_CONFIG.CLEAVE_RATIO / (this.overclockTimerS > 0 ? SKILL_CONFIG.OVERCLOCK_CLEAVE_BONUS : 1)) *
      (equippedSkin.passiveId === 'precision_cleave' ? 0.85 : 1);
    const previewDmg =
      this.economy.getEffectiveDrillDamage(this.save) *
      (this.overclockTimerS > 0 ? SKILL_CONFIG.OVERCLOCK_DAMAGE_MULT : 1) *
      (this.frenzyTimerS > 0 ? 1.25 : 1) *
      (this.isOverdriveRun ? 1.5 : 1);
    const tntBlastRadiusPx =
      calcTntRadiusPx(this.save.upgrades.orbsize) *
      (1 + 0.2 * this.artifacts.getStack('prism_multiply') * this.economy.getRelicPotencyMult(this.save)) *
      (this.currentAnomaly?.tntRadiusMult ?? 1);

    const dprCap = this.resolution.getCap();
    this.particles.setDensity(dprCap >= 1.5 ? 1.0 : dprCap > 1.05 ? 0.65 : 0.45);
    this.renderer.render(this.viewport.getLayout(), {
      bladePower: this.getBladePower(),
      cameraY: this.cameraY,
      baseDepthMeters: selectedBiome.startDepthM,
      launcherX: PHYSICS_CONFIG.SHAFT_WIDTH * 0.5,
      launcherY: PHYSICS_CONFIG.LAUNCHER_Y,
      aimAngleRad: this.stateMachine.state === 'AIMING' ? this.aimAngleRad : null,
      isAimingState: this.stateMachine.state === 'AIMING',
      loadedOrbRadius: this.economy.getEffectiveOrbRadius(this.save),
      loadedOrbCount: this.economy.getEffectiveMultiOrbCount(this.save),
      turretRecoil: this.turretRecoil,
      heavyTurret: this.save.upgrades.damage > 5,
      overclockTimer: this.overclockTimerS,
      frenzyActive: this.frenzyTimerS > 0,
      effectiveOrbDamage: previewDmg,
      cleaveRatio,
      tntBlastRadiusPx,
      passedRingIds: this.passedRingIds,
      magPulseShockwaves: this.magPulseShockwaves,
      lightningArcs: this.lightningArcs,
      drone: this.economy.isDroneUnlocked(this.save) ? { ...this.drone, active: true } : null,
      activeWeakPointCoreIndex: this.activeWeakPointCoreIndex,
      bossPhase2: this.bossPhase2Active,
      trajectoryDots: this.trajectoryDots,
      trajectoryImpact: this.trajectoryImpact,
      trajectorySecondImpact: this.trajectorySecondImpact,
      targetedBlockId: this.targetedBlockId,
      bullseyeId: this.bullseyeId,
      bullseyeActive: this.stateMachine.state === 'AIMING' || this.aimShot.isPending(),
      secondTargetedBlockId: this.secondTargetedBlockId,
      trajectoryBounceIdx: this.trajectoryBounceIdx,
      firstBounceIsWall: this.firstBounceIsWall,
      predictedBlastIds: this.predictedBlastIds,
      bankShotLabel: i18n.t('bank_bonus').replace('{pct}', '25'),
      blastLabel: i18n.t('blast_preview'),
      aimFeedback: this.aimFeedback,
      orbs: this.orbs,
      entities: this.entities,
      coins: this.coins,
      skin: this.skins.getEquippedSkin(this.save),
      particles: this.particles,
      floatingText: this.floatingText,
      juice: this.juice,
      timeS: this.timeS + rawDt,
      alpha,
    });
  }

  private getDefaultAimModeForDevice(): AimMode {
    return getDefaultAimMode();
  }

  private isTouchInput(): boolean {
    const dev = PlatformSDK.getDeviceType();
    if (dev === 'mobile' || dev === 'tablet') return true;
    try {
      return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    } catch {
      return false;
    }
  }

  /** Run-1 only: gently bend a sloppy first shot toward the guaranteed FTUE TNT cluster. */
  private applyFirstRunAimAssist(angleRad: number): number {
    if (this.save.runsCompleted > 0) return angleRad;
    const pivotX = PHYSICS_CONFIG.SHAFT_WIDTH * 0.5;
    const pivotY = PHYSICS_CONFIG.LAUNCHER_Y + PHYSICS_CONFIG.MUZZLE_PIVOT_OFFSET_Y;
    const target = Math.atan2(FTUE_TARGET_WORLD.y - pivotY, FTUE_TARGET_WORLD.x - pivotX);
    const maxBend = (FIRST_RUN_AIM_ASSIST_DEG * Math.PI) / 180;
    const delta = Math.max(-maxBend, Math.min(maxBend, target - angleRad));
    return angleRad + delta;
  }

  private resumeToAiming(): void {
    if (!isAndroidBuild() || this.save.adsRemoved || this.save.runsCompleted < 1) {
      PlatformSDK.clearAllBanners();
    } else {
      this.syncAndroidBottomBanner();
    }
    this.stateMachine.transition('AIMING');
    if (this.hasStartedGameplayOnce) {
      PlatformSDK.gameplayStart();
    }
  }

  private fireHaptic(kind: 'light' | 'medium' | 'heavy' | 'success'): void {
    const enabled =
      this.save.settings.haptics !== false && !Boolean(this.save.settings.reducedMotion);
    triggerNativeHaptic(kind, enabled);
  }

  private syncAndroidBottomBanner(): void {
    if (!isAndroidBuild() || this.save.adsRemoved) return;
    if (this.save.runsCompleted >= 1 && PlatformSDK.canShowBanners()) {
      PlatformSDK.requestBanner('android-bottom-dock');
    }
  }

  private handleAndroidBack(): void {
    const st = this.stateMachine.state;
    if (st === 'RUN_SUMMARY') {
      this.summary.hide();
      void this.prepareNextRun();
      return;
    }
    if (st === 'PERK_DRAFT' || st === 'AD_PAUSED' || st === 'BOOT') {
      return;
    }
    const closeBtn = document.querySelector(
      '.rm-modal-backdrop[style*="flex"] [data-act="close"], .rm-modal-backdrop[style*="flex"] [data-set="close"]'
    ) as HTMLElement | null;
    if (closeBtn) {
      closeBtn.click();
      return;
    }
    if (st === 'AIMING' || st === 'RUNNING' || st === 'PAUSED') {
      this.togglePause();
      return;
    }
    if (st === 'TITLE') {
      const now = Date.now();
      if (now - this.lastBackPressMs < 2000) {
        void minimizeOrExitAndroidApp();
      } else {
        this.lastBackPressMs = now;
        this.hud.showToast(i18n.t('exit_confirm_toast'), 1800);
      }
    }
  }

  private togglePause(): void {
    const st = this.stateMachine.state;
    if (st === 'PAUSED') {
      this.retentionModals.hide();
      const target = this.pausedFromState ?? 'AIMING';
      this.pausedFromState = null;
      this.stateMachine.transition(target);
      if (this.hasStartedGameplayOnce) {
        PlatformSDK.gameplayStart();
      }
      return;
    }
    if (st !== 'AIMING' && st !== 'RUNNING') return;
    this.pausedFromState = st;
    this.stateMachine.transition('PAUSED');
    this.audio.playModalOpen();
    this.hud.hideToast();
    PlatformSDK.gameplayStop();
    this.retentionModals.showPauseModal(
      () => this.togglePause(),
      () => {
        this.pausedFromState = null;
        this.resetShaft();
        this.resumeToAiming();
      },
      () => {
        this.pausedFromState = null;
        this.openSettings(false);
      },
      () => this.returnToHome()
    );
  }

  private showAdFailureToast(reason?: string): void {
    // Poki prohibits custom ad-blocker error popups
    if (typeof __PLATFORM__ !== 'undefined' && __PLATFORM__ === 'poki') return;
    this.hud.showToast(reason === 'skipped' ? i18n.t('ad_incomplete') : i18n.t('ad_unavailable'));
  }

  private persistSave(markActive: boolean = false): void {
    if (!this.tabs.isOwner()) return;
    if (markActive) {
      // Never let a failing SDK clock lookup block the local checkpoint
      let nowMs = Date.now();
      try {
        nowMs = PlatformSDK.getServerTimeMs();
      } catch (err) {
        recordCrash('error', err);
      }
      this.save.lastActiveTimestamp = nowMs;
    }
    let json: string;
    try {
      const res = this.saveManager.saveLocalGuarded(this.save);
      if (!res.ok) {
        // Another tab has saved further progress: never overwrite it with this stale snapshot
        this.tabs.markLostOwnership();
        return;
      }
      json = res.json;
    } catch (err) {
      recordCrash('error', err);
      return;
    }
    this.cloudSaves.enqueue(json);
  }

  /** Another tab took over: freeze this one and stop saving until the player picks it again. */
  private suspendForOtherTab(): void {
    if (this.suspendedForOtherTab) return;
    this.suspendedForOtherTab = true;
    PlatformSDK.gameplayStop();
    this.input?.setLocked(true);
    this.audio.pauseForAd();
    this.stateMachine.transition('PAUSED');
    this.showOtherTabOverlay();
  }

  private showOtherTabOverlay(): void {
    if (!this.otherTabOverlay) {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;inset:0;z-index:2000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;background:rgba(9,13,22,0.92);color:#f8fafc;font-weight:800;font-size:16px;pointer-events:auto;';
      const msg = document.createElement('div');
      msg.dataset.role = 'msg';
      const btn = document.createElement('button');
      btn.className = 'rm-btn rm-btn-green';
      btn.dataset.role = 'play-here';
      btn.style.minHeight = '48px';
      btn.addEventListener('click', () => this.resumeFromOtherTab());
      el.append(msg, btn);
      this.uiRoot.appendChild(el);
      this.otherTabOverlay = el;
    }
    const overlay = this.otherTabOverlay;
    (overlay.querySelector('[data-role="msg"]') as HTMLElement).textContent = i18n.t('other_tab_open');
    (overlay.querySelector('[data-role="play-here"]') as HTMLElement).textContent = i18n.t('play_here');
    overlay.style.display = 'flex';
  }

  /** Take ownership back, adopting whatever progress the other tab saved. */
  private resumeFromOtherTab(): void {
    const nowMs = PlatformSDK.getServerTimeMs();
    const latest = this.saveManager.peekStored(nowMs);
    if (latest) this.save = latest;
    if (this.economy.isDroneUnlocked(this.save)) this.save.droneAnnounced = true;
    this.tabs.claim(nowMs);
    this.suspendedForOtherTab = false;
    if (this.otherTabOverlay) this.otherTabOverlay.style.display = 'none';

    this.shop.close();
    this.summary.hide();
    this.victoryModal.hide();
    this.achievementsModal.hide();
    this.retentionModals.hide();
    this.settingsModal.hide();
    this.perkDraftModal.hide();
    this.titleOverlay.hideImmediate();

    this.retention.refreshDailyQuestsIfNeeded(this.save, nowMs);
    this.retention.syncLoginStreakState(this.save, nowMs);
    this.audio.setUserMuted(this.save.settings.muted);
    this.audio.setSfxMuted(this.save.settings.sfxMuted);
    this.audio.setMusicVolume(this.save.settings.musicVolume ?? (this.save.settings.musicMuted ? 'off' : 'high'));
    this.audio.resumeFromAd();

    this.pausedFromState = null;
    this.pendingVolleyOrbs = 0;
    this.resetShaft();
    this.input.setLocked(false);
    this.ftue.setAimMode(this.save.settings.aimMode);
    this.ftue.setVisible(!this.save.ftueDone);
    this.resumeToAiming();
  }
}

installCrashReporter();
try {
  const app = new RicochetMinerApp();
  app.boot().catch((err) => {
    recordCrash('boot', err);
    showFatalRetryScreen();
  });
} catch (err) {
  recordCrash('boot', err);
  showFatalRetryScreen();
}
