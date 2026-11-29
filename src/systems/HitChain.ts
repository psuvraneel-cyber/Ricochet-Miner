/**
 * Consecutive-hit chain counter for the on-screen "N× CHAIN" display.
 * Hits further apart than `windowS` restart the chain. A block reported more than once in the
 * same physics tick (hit + destroy events, in either order) is only counted once.
 */
export class HitChain {
  count = 0;
  private lastHitS = Number.NEGATIVE_INFINITY;
  private tickId = Number.NaN;
  private countedThisTick = new Set<number>();

  constructor(
    readonly windowS: number = 1.2,
    readonly milestoneEvery: number = 5
  ) {}

  /**
   * Registers a hit on `blockId` during physics tick `tickId` at run time `nowS`.
   * Returns true when this hit reached a milestone (every `milestoneEvery` hits).
   */
  register(blockId: number, tickId: number, nowS: number): boolean {
    if (tickId !== this.tickId) {
      this.tickId = tickId;
      this.countedThisTick.clear();
    }
    if (this.countedThisTick.has(blockId)) return false;
    this.countedThisTick.add(blockId);
    this.count = nowS - this.lastHitS <= this.windowS ? this.count + 1 : 1;
    this.lastHitS = nowS;
    return this.count % this.milestoneEvery === 0;
  }

  /** True while the chain is at least `minCount` long and still inside its time window. */
  isActive(nowS: number, minCount: number): boolean {
    return this.count >= minCount && nowS - this.lastHitS <= this.windowS;
  }

  reset(): void {
    this.count = 0;
    this.lastHitS = Number.NEGATIVE_INFINITY;
    this.tickId = Number.NaN;
    this.countedThisTick.clear();
  }
}
