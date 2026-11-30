/**
 * Caps how many Vault Relic Drafts one shaft can open. The count lives as long as the shaft (and
 * its relics): it resets with the shaft, not per launch, so a rewarded "extra launch" on the same
 * shaft can't reopen drafts. Only drafts that actually open are counted.
 */
export class VaultDraftGate {
  private opened = 0;

  constructor(readonly maxPerShaft: number = 1) {}

  /** Call when a vault breaks. `tryOpen` must return whether the draft modal actually opened. */
  onVaultBroken(tryOpen: () => boolean): boolean {
    if (this.opened >= this.maxPerShaft) return false;
    if (!tryOpen()) return false;
    this.opened++;
    return true;
  }

  get openedCount(): number {
    return this.opened;
  }

  reset(): void {
    this.opened = 0;
  }
}
