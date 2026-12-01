import { describe, expect, it } from 'vitest';
import {
  AdaptiveResolution,
  DPR_CAP_STORAGE_KEY,
  WARMUP_FRAMES,
  WINDOW_FRAMES,
} from '../src/core/AdaptiveResolution';

function memStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

/** Feed one warm-up + one evaluation window built from a repeating frame-time pattern. */
function feedWindow(r: AdaptiveResolution, pattern: number[]): boolean {
  let changed = false;
  for (let i = 0; i < WARMUP_FRAMES + WINDOW_FRAMES; i++) changed = r.sample(pattern[i % pattern.length]) || changed;
  return changed;
}

describe('AdaptiveResolution', () => {
  it('keeps full sharpness on a device that holds 60 fps', () => {
    const changes: number[] = [];
    const r = new AdaptiveResolution(3, memStorage(), (c) => changes.push(c));
    for (let w = 0; w < 5; w++) feedWindow(r, [16.7, 16.6, 16.8, 17.5]);
    expect(changes).toEqual([]);
    expect(r.effectiveDpr()).toBe(2);
  });

  it('steps down 2 -> 1.5 -> 1.25 -> 1 on a janky device, then stops', () => {
    const changes: number[] = [];
    const r = new AdaptiveResolution(2.75, memStorage(), (c) => changes.push(c));
    const janky = [16.7, 33.3, 66.7, 33.3, 50, 16.7, 100, 33.3];
    for (let w = 0; w < 6; w++) feedWindow(r, janky);
    expect(changes).toEqual([1.5, 1.25, 1]);
    expect(r.effectiveDpr()).toBe(1);
  });

  it('a steady 30 Hz display (low-power mode) costs at most one step, to 1.5x', () => {
    const changes: number[] = [];
    const r = new AdaptiveResolution(3, memStorage(), (c) => changes.push(c));
    for (let w = 0; w < 5; w++) feedWindow(r, [33.3, 33.4, 33.2, 33.5]);
    expect(changes).toEqual([1.5]);
  });

  it('ignores stalls (tab switches, ads) and waits out the warm-up', () => {
    const changes: number[] = [];
    const r = new AdaptiveResolution(2, memStorage(), (c) => changes.push(c));
    for (let i = 0; i < 500; i++) r.sample(i % 2 ? 400 : 1000); // stalls: no warm-up used, nothing counted
    expect(changes).toEqual([]);
    for (let i = 0; i < WARMUP_FRAMES + WINDOW_FRAMES - 1; i++) r.sample(70);
    expect(changes).toEqual([]); // one frame short of a full window
    r.sample(70);
    expect(changes).toEqual([1.5]);
  });

  it('never touches a 1x display', () => {
    const changes: number[] = [];
    const r = new AdaptiveResolution(1, memStorage(), (c) => changes.push(c));
    for (let w = 0; w < 3; w++) feedWindow(r, [80]);
    expect(changes).toEqual([]);
  });

  it('remembers the lowered cap for the next visit and ignores junk values', () => {
    const storage = memStorage();
    const r = new AdaptiveResolution(2, storage, () => {});
    feedWindow(r, [60, 70, 33]);
    expect(storage.data[DPR_CAP_STORAGE_KEY]).toBe('1.5');
    expect(new AdaptiveResolution(2, storage, () => {}).getCap()).toBe(1.5);
    expect(new AdaptiveResolution(2, memStorage({ [DPR_CAP_STORAGE_KEY]: '0.3' }), () => {}).getCap()).toBe(2);
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    const r2 = new AdaptiveResolution(2, throwing, () => {});
    expect(r2.getCap()).toBe(2);
    expect(feedWindow(r2, [70])).toBe(true); // still adapts without storage
  });
});
