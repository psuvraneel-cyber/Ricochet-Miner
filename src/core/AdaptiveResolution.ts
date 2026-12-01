/**
 * Adaptive canvas resolution. The renderer is fill-rate bound: on a phone viewport, 2x density
 * runs at roughly half the frame rate of 1x. Rather than shipping blurry graphics to everyone,
 * start sharp and step the backing-store density down (2 -> 1.5 -> 1.25 -> 1) only on devices that
 * can't keep up. The chosen cap is remembered so the next visit starts smooth.
 *
 * Only ever steps down within a session (no oscillation). A display locked to 30 Hz (iOS Low
 * Power Mode, battery savers) produces steady ~33 ms frames that lower resolution can't fix, so
 * that pattern may cost at most one step, to 1.5x.
 */

export const DPR_STEPS = [2, 1.5, 1.25, 1] as const;
export const DPR_CAP_STORAGE_KEY = 'rm_render_dpr_cap_v1';

/** Frames ignored after start / after a change, while caches warm and the new size settles. */
export const WARMUP_FRAMES = 60;
/** Frames per evaluation window. */
export const WINDOW_FRAMES = 90;
/** Frame gaps longer than this are stalls (tab switch, GC, ad), not render cost. */
const STALL_MS = 250;
/** Median above this (~45 fps) means the device is struggling. */
const SLOW_MEDIAN_MS = 22;
/** 90th percentile above this means visible jank (frequent 3+ frame hitches). */
const JANK_P90_MS = 45;
/** Steady-30 Hz signature: no fast frames at all and no long hitches. */
const STEADY30_MIN_P10_MS = 28;
const STEADY30_MAX_P90_MS = 40;

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function readStoredCap(storage: StorageLike | null): number | null {
  try {
    const v = Number.parseFloat(storage?.getItem(DPR_CAP_STORAGE_KEY) ?? '');
    return (DPR_STEPS as readonly number[]).includes(v) ? v : null;
  } catch {
    return null;
  }
}

function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)))];
}

export class AdaptiveResolution {
  private cap: number;
  private samples: number[] = [];
  private warmup = WARMUP_FRAMES;

  constructor(
    private readonly deviceDpr: number,
    private readonly storage: StorageLike | null,
    private readonly onChange: (cap: number) => void
  ) {
    this.cap = readStoredCap(storage) ?? DPR_STEPS[0];
  }

  /** Current density cap (the viewport applies min(cap, device DPR, global max)). */
  getCap(): number {
    return this.cap;
  }

  /** Density actually in use on this device. */
  effectiveDpr(): number {
    return Math.min(this.cap, Math.max(1, this.deviceDpr || 1));
  }

  /** Feed one frame interval (ms). Returns true when the cap was lowered. */
  sample(frameMs: number): boolean {
    if (!(frameMs > 0) || frameMs > STALL_MS) return false;
    const current = this.effectiveDpr();
    if (current <= 1) return false; // nothing left to lower
    if (this.warmup > 0) {
      this.warmup--;
      return false;
    }
    this.samples.push(frameMs);
    if (this.samples.length < WINDOW_FRAMES) return false;

    const sorted = this.samples.sort((a, b) => a - b);
    this.samples = [];
    const p10 = quantile(sorted, 0.1);
    const median = quantile(sorted, 0.5);
    const p90 = quantile(sorted, 0.9);

    const janky = p90 > JANK_P90_MS;
    const slow = median > SLOW_MEDIAN_MS;
    if (!janky && !slow) return false;

    const steady30 = p10 > STEADY30_MIN_P10_MS && p90 < STEADY30_MAX_P90_MS;
    const lower: number | undefined = DPR_STEPS.find((s) => s < current - 1e-6);
    if (lower === undefined) return false;
    let next: number = lower;
    if (!janky && steady30) {
      // Possibly a 30 Hz display cap: allow one small step, never below 1.5x
      if (current <= 1.5) return false;
      next = Math.max(next, 1.5);
    }

    this.cap = next;
    this.warmup = WARMUP_FRAMES;
    try {
      this.storage?.setItem(DPR_CAP_STORAGE_KEY, String(next));
    } catch {
      // storage blocked: still adapt for this session
    }
    this.onChange(next);
    return true;
  }
}
