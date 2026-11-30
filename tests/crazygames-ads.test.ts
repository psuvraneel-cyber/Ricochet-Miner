import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformSDKManager } from '../src/sdk/PlatformSDK';
import { CrazyGamesAdapter } from '../src/sdk/adapters/CrazyGamesAdapter';

type Callbacks = { adStarted?: () => void; adFinished?: () => void; adError?: (e: unknown) => void };
type Outcome = 'finish' | 'error' | 'adblock' | 'reject' | 'reject-then-start';

/**
 * Behaves like the CrazyGames SDK v3 ad module: requestAd/hasAdblock are async class methods
 * that read `this`, so calling them detached rejects before any callback fires.
 */
class FakeAdModule {
  requestInProgress = false;
  calls = 0;
  /** What a bound hasAdblock() reports; tests set true, which differs from the adapter's fallback (false). */
  adblockDetected = false;
  lateStart: (() => void) | null = null;
  constructor(private outcome: Outcome) {}

  async requestAd(_type: 'midgame' | 'rewarded', cb?: Callbacks): Promise<void> {
    if (this.requestInProgress) return;
    this.calls++;
    if (this.outcome === 'reject') throw new Error('internal SDK failure');
    if (this.outcome === 'reject-then-start') {
      this.lateStart = () => cb?.adStarted?.();
      throw new Error('internal SDK failure');
    }
    this.requestInProgress = true;
    cb?.adStarted?.();
    await Promise.resolve();
    this.requestInProgress = false;
    if (this.outcome === 'finish') cb?.adFinished?.();
    else cb?.adError?.({ code: this.outcome === 'adblock' ? 'adblock' : 'unfilled' });
  }

  async hasAdblock(): Promise<boolean> {
    return this.requestInProgress ? false : this.adblockDetected;
  }
}

const originalWindow = (globalThis as Record<string, unknown>).window;

function installSdk(ad: FakeAdModule): void {
  (globalThis as Record<string, unknown>).window = {
    CrazyGames: { SDK: { environment: 'crazygames', init: async () => {}, ad, game: {} } },
  };
}

async function cgAdapter(outcome: Outcome) {
  const ad = new FakeAdModule(outcome);
  installSdk(ad);
  const adapter = new CrazyGamesAdapter();
  await adapter.init();
  return { adapter, ad };
}

afterEach(() => {
  vi.useRealTimers();
  (globalThis as Record<string, unknown>).window = originalWindow;
});

describe('CrazyGames ads (SDK v3 method binding)', () => {
  it('grants the reward when a rewarded ad finishes (no 60s freeze)', async () => {
    vi.useFakeTimers();
    const { adapter, ad } = await cgAdapter('finish');
    let started = 0;
    adapter.setAdCallbacks({ onAdStarted: () => started++ });
    const pending = adapter.showRewardedAd('rv_double_run');
    await vi.advanceTimersByTimeAsync(10); // far below the 60s safety timeout
    await expect(pending).resolves.toEqual({ rewarded: true, reason: 'finished' });
    expect(ad.calls).toBe(1);
    expect(started).toBe(1);
  });

  it('midgame ads complete too', async () => {
    vi.useFakeTimers();
    const { adapter } = await cgAdapter('finish');
    const pending = adapter.showMidgameAd();
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toEqual({ rewarded: true, reason: 'finished' });
  });

  it('maps adError to error / adblock', async () => {
    vi.useFakeTimers();
    for (const [outcome, reason] of [['error', 'error'], ['adblock', 'adblock']] as const) {
      const { adapter } = await cgAdapter(outcome);
      const pending = adapter.showRewardedAd('rv_extra_launch');
      await vi.advanceTimersByTimeAsync(10);
      await expect(pending).resolves.toEqual({ rewarded: false, reason });
    }
  });

  it('releases the game at once when requestAd rejects without calling any callback', async () => {
    vi.useFakeTimers();
    const { adapter } = await cgAdapter('reject');
    let ended = 0;
    adapter.setAdCallbacks({ onAdEnded: () => ended++ });
    const pending = adapter.showRewardedAd('rv_free_upgrade');
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toEqual({ rewarded: false, reason: 'error' });
    expect(ended).toBe(1);
  });

  it('hasAdblock calls the SDK as a method (a detached call would fall back to false)', async () => {
    const { adapter, ad } = await cgAdapter('finish');
    ad.adblockDetected = true;
    await expect(adapter.hasAdblock()).resolves.toBe(true);
    ad.adblockDetected = false;
    await expect(adapter.hasAdblock()).resolves.toBe(false);
  });

  it('ignores an adStarted that arrives after the request already settled', async () => {
    vi.useFakeTimers();
    const { adapter, ad } = await cgAdapter('reject-then-start');
    let started = 0;
    adapter.setAdCallbacks({ onAdStarted: () => started++ });
    const pending = adapter.showRewardedAd('rv_double_run');
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toEqual({ rewarded: false, reason: 'error' });
    ad.lateStart?.();
    expect(started).toBe(0);
  });

  it('end to end: the ad shield is lifted and the reward granted through PlatformSDKManager', async () => {
    vi.useFakeTimers();
    const { adapter } = await cgAdapter('finish');
    const sdk = new PlatformSDKManager(adapter);
    const initP = sdk.init();
    await vi.advanceTimersByTimeAsync(10);
    await initP;
    const events: string[] = [];
    sdk.setAdLifecycleCallbacks({ onBeforeAd: () => events.push('before'), onAfterAd: () => events.push('after') });
    const pending = sdk.showRewardedAd('rv_double_run');
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toEqual({ rewarded: true, reason: 'finished' });
    expect(events).toEqual(['before', 'after']);
    expect(sdk.canShowRewardedAds()).toBe(true);
  });
});
