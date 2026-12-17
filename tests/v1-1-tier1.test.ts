import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHYSICS_CONFIG } from '../src/config/gameConfig';
import { CRASH_LOG_KEY, readCrashLog, recordCrash } from '../src/core/CrashReporter';
import { InputManager, type InputCallbacks } from '../src/core/InputManager';
import { MAX_CANVAS_DPR, ViewportManager } from '../src/core/ViewportManager';
import { getDefaultAimMode } from '../src/core/aimDefaults';
import { SpriteAtlas } from '../src/rendering/SpriteAtlas';
import { PhysicsEngine } from '../src/physics/PhysicsEngine';
import { CloudSaveQueue, LOCAL_SAVE_KEY, SaveManager, createDefaultSave, parseAndMigrateSave } from '../src/sdk/SaveManager';
import { TAB_OWNER_KEY, TabCoordinator } from '../src/core/TabCoordinator';
import type { SkinSpec } from '../src/config/gameConfig';
import { RetentionSystem } from '../src/systems/RetentionSystem';
import { FTUE_TARGET_WORLD } from '../src/ui/FTUEOverlay';
import type { BlockEntity } from '../src/world/Entities';
import { ShaftGenerator } from '../src/world/ShaftGenerator';

type Listener = (e: unknown) => void;

function makeTarget() {
  const listeners = new Map<string, Listener[]>();
  return {
    listeners,
    addEventListener(type: string, fn: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((l) => l !== fn));
    },
    dispatch(type: string, e: unknown) {
      for (const fn of listeners.get(type) ?? []) fn(e);
    },
  };
}

const originalWindow = (globalThis as { window?: unknown }).window;
const originalDocument = (globalThis as { document?: unknown }).document;
afterEach(() => {
  (globalThis as { window?: unknown }).window = originalWindow;
  (globalThis as { document?: unknown }).document = originalDocument;
});

function setupInput(mode: 'direct' | 'slingshot', tapFireGuarded = false) {
  const win = makeTarget();
  (globalThis as { window?: unknown }).window = win;
  const canvas = Object.assign(makeTarget(), {
    setPointerCapture() {},
    hasPointerCapture() {
      return false;
    },
    releasePointerCapture() {},
  });
  const launches: number[] = [];
  const callbacks: InputCallbacks = {
    canAim: () => true,
    isRunning: () => false,
    isTapFireGuarded: () => tapFireGuarded,
    getAimMode: () => mode,
    getLauncherPos: () => ({ x: PHYSICS_CONFIG.SHAFT_WIDTH * 0.5, y: PHYSICS_CONFIG.LAUNCHER_Y }),
    clientToWorld: (cx, cy) => ({ x: cx, y: cy }), // 1:1 screen == world for the test
    onAimStart: () => {},
    onAimUpdate: () => {},
    onLaunch: (a) => launches.push(a),
    onQuickRelaunch: () => {},
    onToggleMute: () => {},
    onTogglePause: () => {},
    onBuyUpgradeSlot: () => {},
  };
  new InputManager(canvas as unknown as HTMLCanvasElement, callbacks);
  const ptr = (x: number, y: number) => ({ pointerId: 1, clientX: x, clientY: y, button: 0, pointerType: 'touch', target: canvas });
  return { canvas, win, launches, ptr };
}

describe('v1.1 Tier 1 — touch-to-aim input', () => {
  it('the app default aim mode is touch-to-aim (direct) on every device', () => {
    expect(getDefaultAimMode()).toBe('direct');
  });

  it('with the app default aim mode, a single TAP on the Run-1 TNT fires straight at it', () => {
    const { canvas, win, launches, ptr } = setupInput(getDefaultAimMode());
    canvas.dispatch('pointerdown', ptr(FTUE_TARGET_WORLD.x, FTUE_TARGET_WORLD.y));
    win.dispatch('pointerup', ptr(FTUE_TARGET_WORLD.x, FTUE_TARGET_WORLD.y));
    expect(launches).toHaveLength(1);
    expect(launches[0]).toBeCloseTo(Math.PI / 2, 2);
  });

  it('dragging toward a target and releasing fires at the release point; dragging above the turret cancels', () => {
    const { canvas, win, launches, ptr } = setupInput('direct');
    canvas.dispatch('pointerdown', ptr(270, 300));
    win.dispatch('pointermove', ptr(400, 400));
    win.dispatch('pointerup', ptr(400, 400));
    expect(launches).toHaveLength(1);
    expect(launches[0]).toBeCloseTo(Math.atan2(400 - 72, 400 - 270), 2);

    canvas.dispatch('pointerdown', ptr(270, 300));
    win.dispatch('pointermove', ptr(270, 20)); // above the turret line
    win.dispatch('pointerup', ptr(270, 20));
    expect(launches).toHaveLength(1);
  });

  it('opt-in slingshot still launches on an UPWARD pull (matches the corrected FTUE animation)', () => {
    const { canvas, win, launches, ptr } = setupInput('slingshot');
    canvas.dispatch('pointerdown', ptr(270, 500));
    win.dispatch('pointermove', ptr(270, 380));
    win.dispatch('pointerup', ptr(270, 380));
    expect(launches).toHaveLength(1);
  });

  it('guards against accidental quick brush-taps in direct mode post-FTUE while allowing intentional holds/drags', () => {
    let nowMs = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const { canvas, win, launches, ptr } = setupInput('direct', true);

    // Quick motionless tap (<10px, <110ms) cancels cleanly post-FTUE
    canvas.dispatch('pointerdown', ptr(300, 420));
    nowMs += 40;
    win.dispatch('pointerup', ptr(302, 421));
    expect(launches).toHaveLength(0);

    // Intentional hold (>= 110ms) launches cleanly
    canvas.dispatch('pointerdown', ptr(300, 420));
    nowMs += 130;
    win.dispatch('pointerup', ptr(300, 420));
    expect(launches).toHaveLength(1);

    // Intentional drag + final-frame thumb slip reverts to pre-slip aim within 35-75ms window
    canvas.dispatch('pointerdown', ptr(270, 360));
    nowMs += 50;
    win.dispatch('pointermove', ptr(360, 400));
    nowMs += 45; // stable sample is 45ms ago
    win.dispatch('pointermove', ptr(470, 400)); // sudden 110px lift-off slip
    win.dispatch('pointerup', ptr(470, 400));
    expect(launches).toHaveLength(2);
    const intendedAngle = Math.atan2(400 - 72, 360 - 270);
    expect(launches[1]).toBeCloseTo(intendedAngle, 2);

    spy.mockRestore();
  });
});

describe('v1.1 Tier 1 — FTUE target', () => {
  it('FTUE marker sits on the guaranteed Run-1 TNT block', () => {
    const gen = new ShaftGenerator({ baseRowOffset: 0, luckLevel: 1, bossGateHpByBiome: {}, unlockedBiomeIndex: 0 });
    const entities: BlockEntity[] = [];
    gen.ensureChunksUpToRow(12, entities);
    const tnt = entities.find(
      (e) =>
        e.kind === 'tnt' &&
        FTUE_TARGET_WORLD.x >= e.x &&
        FTUE_TARGET_WORLD.x <= e.x + e.width &&
        FTUE_TARGET_WORLD.y >= e.y &&
        FTUE_TARGET_WORLD.y <= e.y + e.height
    );
    expect(tnt).toBeDefined();
  });
});

describe('v1.1 Tier 1 — bumper pinball fix', () => {
  function bumperAt(biomeIndex: number): BlockEntity {
    return {
      id: 1, kind: 'bumper', col: 4, row: 5, colSpan: 1, x: 242, y: 302, width: 56, height: 56,
      radius: 22, hp: Infinity, maxHp: Infinity, depthMeters: 12, biomeIndex, hitFlashTimer: 0,
      hitsRemaining: 100, alive: true,
    } as BlockEntity;
  }

  function bounceIntoBumper(biomeIndex: number, hits: number) {
    const engine = new PhysicsEngine();
    const bumper = bumperAt(biomeIndex);
    const orb = engine.createOrb(270, 220, Math.PI / 2, 14, 8, 10);
    let bumperHits = 0;
    engine.setEvents({ onBumperHit: () => bumperHits++ });
    orb.timeSinceProgress = 3; // pretend 3 s have passed without destroying anything
    for (let h = 0; h < hits; h++) {
      orb.x = 270;
      orb.y = 230;
      orb.vx = 0;
      orb.vy = 600;
      const before = bumperHits;
      for (let i = 0; i < 60 && bumperHits === before; i++) {
        engine.step(PHYSICS_CONFIG.FIXED_DT, [orb], [bumper], 1, 1, 0);
      }
    }
    return { orb, bumperHits };
  }

  it('early biomes: bumper refunds cap at +6 bounces per flight and do not reset the stall watchdog', () => {
    const { orb, bumperHits } = bounceIntoBumper(0, 6);
    expect(bumperHits).toBe(6);
    expect(orb.bumperBonusGranted).toBe(PHYSICS_CONFIG.BUMPER_BONUS_CAP_PER_ORB);
    expect(orb.timeSinceProgress).toBeGreaterThan(3);
  });

  it('deep biomes keep uncapped refunds so boss gates stay grindable', () => {
    const { orb } = bounceIntoBumper(4, 6);
    expect(orb.bumperBonusGranted ?? 0).toBe(6 * PHYSICS_CONFIG.BUMPER_BOUNCE_BONUS);
    expect(orb.timeSinceProgress).toBeLessThan(1);
  });

  it('a Mag-Pulse fired into an empty corridor does not reset the stall watchdog', () => {
    const engine = new PhysicsEngine();
    const orb = engine.createOrb(270, 2000, Math.PI / 2, 14, 8, 10);
    orb.timeSinceProgress = 4;
    engine.triggerMagPulseSlam([orb], [], [], 1, 1, 0, 0);
    expect(orb.timeSinceProgress).toBe(4);
  });
});

describe('v1.1 Tier 1 — daily streak integrity', () => {
  it('reloading on Day 2 before claiming still grants exactly the Day-2 reward', () => {
    const retention = new RetentionSystem();
    const day1 = Date.UTC(2026, 10, 28, 12);
    const save = createDefaultSave(day1);
    retention.syncLoginStreakState(save, day1);
    expect(retention.claimDailyLoginReward(save, day1)).toBe(true);

    const day2 = Date.UTC(2026, 10, 29, 9);
    retention.syncLoginStreakState(save, day2); // boot
    retention.syncLoginStreakState(save, day2 + 60_000); // reload
    retention.syncLoginStreakState(save, day2 + 120_000); // reload
    expect(save.loginStreak.day).toBe(2);
    const dmgBefore = save.upgrades.damage;
    expect(retention.claimDailyLoginReward(save, day2 + 180_000)).toBe(true);
    expect(save.loginStreak.day).toBe(2);
    expect(save.upgrades.damage).toBe(dmgBefore + 1); // Day-2 reward = +1 Damage Level
  });

  it('missing a day still resets the streak', () => {
    const retention = new RetentionSystem();
    const d1 = Date.UTC(2026, 10, 1, 12);
    const save = createDefaultSave(d1);
    retention.claimDailyLoginReward(save, d1);
    retention.syncLoginStreakState(save, Date.UTC(2026, 10, 4, 12));
    expect(save.loginStreak.day).toBe(1);
  });
});

describe('v1.1 Tier 1 — cloud save ordering & sprite retry', () => {
  it('serializes cloud writes and never lets an older snapshot land after a newer one', async () => {
    const written: string[] = [];
    const resolvers: Array<() => void> = [];
    const queue = new CloudSaveQueue(
      (json) =>
        new Promise<void>((resolve) => {
          resolvers.push(() => {
            written.push(json);
            resolve();
          });
        })
    );
    queue.enqueue('v1');
    queue.enqueue('v2');
    queue.enqueue('v3'); // supersedes v2 while v1 is still in flight
    expect(resolvers).toHaveLength(1);
    resolvers.shift()!();
    await Promise.resolve();
    await Promise.resolve();
    expect(resolvers).toHaveLength(1);
    resolvers.shift()!();
    await Promise.resolve();
    expect(written).toEqual(['v1', 'v3']);
  });

  it('keeps writing after a failed cloud write', async () => {
    const written: string[] = [];
    const errors: unknown[] = [];
    let fail = true;
    const queue = new CloudSaveQueue(
      async (json) => {
        if (fail) {
          fail = false;
          throw new Error('offline');
        }
        written.push(json);
      },
      (e) => errors.push(e)
    );
    queue.enqueue('a');
    await Promise.resolve();
    queue.enqueue('b');
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(errors).toHaveLength(1);
    expect(written).toEqual(['b']);
  });

  it('retries a failed lazy sprite after a backoff instead of giving up for the session', async () => {
    const requested: string[] = [];
    let failSkins = true;
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(v: string) {
        requested.push(v);
        const fail = failSkins && v.includes('copper');
        queueMicrotask(() => (fail ? this.onerror?.() : this.onload?.()));
      }
    }
    (globalThis as { Image?: unknown }).Image = FakeImage;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    try {
      const atlas = new SpriteAtlas();
      await atlas.loadAll();
      const skin = { id: 'copper_gear' } as SkinSpec;
      const copperRequests = () => requested.filter((u) => u.includes('copper')).length;

      atlas.getPropSawblade(skin); // first miss -> request (fails)
      await Promise.resolve();
      expect(copperRequests()).toBe(1);
      atlas.getPropSawblade(skin); // inside backoff window -> no new request
      expect(copperRequests()).toBe(1);

      failSkins = false;
      nowSpy.mockReturnValue(1_000_000 + 2_500); // past the 2s backoff
      atlas.getPropSawblade(skin);
      await Promise.resolve();
      expect(copperRequests()).toBe(2);
      expect(atlas.getPropSawblade(skin)).not.toBeNull();
    } finally {
      nowSpy.mockRestore();
      delete (globalThis as { Image?: unknown }).Image;
    }
  });
});

describe('v1.1 — cross-tab save safety', () => {
  function memStorage() {
    const mem = new Map<string, string>();
    return { mem, getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  }

  it('a tab that is superseded by another tab loses ownership exactly once', () => {
    const store = memStorage();
    let lost = 0;
    const a = new TabCoordinator(store, () => lost++, 'tab-a');
    const b = new TabCoordinator(store, () => {}, 'tab-b');
    a.claim(1);
    expect(a.isOwner()).toBe(true);
    b.claim(2);
    // Browsers deliver `storage` events only to the *other* tabs
    a.handleStorageEvent({ key: TAB_OWNER_KEY, newValue: store.getItem(TAB_OWNER_KEY) });
    a.handleStorageEvent({ key: TAB_OWNER_KEY, newValue: store.getItem(TAB_OWNER_KEY) });
    expect(a.isOwner()).toBe(false);
    expect(b.isOwner()).toBe(true);
    expect(lost).toBe(1);
  });

  it('ignores unrelated keys, malformed values and its own claim', () => {
    const store = memStorage();
    let lost = 0;
    const a = new TabCoordinator(store, () => lost++, 'tab-a');
    a.claim();
    a.handleStorageEvent({ key: LOCAL_SAVE_KEY, newValue: '{}' });
    a.handleStorageEvent({ key: TAB_OWNER_KEY, newValue: 'not json' });
    a.handleStorageEvent({ key: TAB_OWNER_KEY, newValue: store.getItem(TAB_OWNER_KEY) });
    expect(a.isOwner()).toBe(true);
    expect(lost).toBe(0);
  });

  it('refuses to overwrite a save that another tab pushed further ahead', () => {
    const store = memStorage();
    const tabA = new SaveManager(store);
    const tabB = new SaveManager(store);
    const loaded = createDefaultSave(1);
    loaded.totalCoinsEarned = 100;
    loaded.coins = 100;
    tabA.saveLocal(loaded);

    // Tab B keeps playing from the same load and saves more progress
    const bSave = tabB.loadLocal();
    bSave.totalCoinsEarned = 900;
    bSave.coins = 400;
    expect(tabB.saveLocalGuarded(bSave).ok).toBe(true);

    // Tab A still holds its stale snapshot and tries to save
    const stale = tabA.saveLocalGuarded(loaded);
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.newer.totalCoinsEarned).toBe(900);
    expect(JSON.parse(store.getItem(LOCAL_SAVE_KEY)!).totalCoinsEarned).toBe(900);
  });

  it('writes normally when its snapshot is level with or ahead of storage', () => {
    const store = memStorage();
    const sm = new SaveManager(store);
    const s = createDefaultSave(1);
    s.totalCoinsEarned = 50;
    expect(sm.saveLocalGuarded(s).ok).toBe(true);
    s.totalCoinsEarned = 50;
    expect(sm.saveLocalGuarded(s).ok).toBe(true);
    s.totalCoinsEarned = 75;
    expect(sm.saveLocalGuarded(s).ok).toBe(true);
    expect(JSON.parse(store.getItem(LOCAL_SAVE_KEY)!).totalCoinsEarned).toBe(75);
  });
});

describe('v1.1 Tier 1 — save, crash telemetry, viewport', () => {
  it('migrates pre-v1.1 saves without magPulseUses / syncedDateKey', () => {
    const legacy = JSON.stringify({ coins: 120, loginStreak: { day: 3, lastClaimDate: '2026-11-27', claimedToday: false } });
    const save = parseAndMigrateSave(legacy);
    expect(save.magPulseUses).toBe(0);
    expect(save.loginStreak.day).toBe(3);
    expect(save.coins).toBe(120);
  });

  it('records crashes into a bounded localStorage ring', () => {
    const mem = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) },
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 25; i++) recordCrash('error', new Error(`boom ${i}`));
    warn.mockRestore();
    const log = readCrashLog();
    expect(log).toHaveLength(20);
    expect(log[19].msg).toContain('boom 24');
    expect(mem.has(CRASH_LOG_KEY)).toBe(true);
  });

  it('caps the canvas backbuffer at 2x DPR on a 3x phone', () => {
    (globalThis as { window?: unknown }).window = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3, addEventListener() {}, removeEventListener() {} };
    (globalThis as { document?: unknown }).document = { documentElement: { style: { setProperty() {} } } };
    const canvas = { width: 0, height: 0, style: {} as Record<string, string> };
    const vm = new ViewportManager(canvas as unknown as HTMLCanvasElement);
    expect(MAX_CANVAS_DPR).toBe(2);
    expect(vm.getLayout().dpr).toBe(2);
    expect(canvas.width).toBe(780);
    expect(canvas.height).toBe(1688);
  });
});
