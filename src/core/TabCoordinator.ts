import type { StorageLike } from '../sdk/SaveManager';

/** localStorage key holding the id of the tab currently allowed to play and save. */
export const TAB_OWNER_KEY = 'ricochet_miner_tab_owner';

interface OwnerRecord {
  id: string;
  t: number;
}

function makeTabId(): string {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c?.randomUUID) return c.randomUUID();
  } catch {
    // fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Single-writer coordination across browser tabs. The most recently opened (or re-activated)
 * tab owns the save; any other tab is told via the `storage` event that it lost ownership, so it
 * can pause and stop writing a stale snapshot over newer progress.
 */
export class TabCoordinator {
  readonly tabId: string;
  private owner = false;

  constructor(
    private readonly storage: StorageLike | null,
    private readonly onLostOwnership: () => void,
    tabId: string = makeTabId()
  ) {
    this.tabId = tabId;
  }

  /** Become the owning tab (boot, or the player chose "play here"). */
  claim(nowMs: number = Date.now()): void {
    this.owner = true;
    const rec: OwnerRecord = { id: this.tabId, t: nowMs };
    try {
      this.storage?.setItem(TAB_OWNER_KEY, JSON.stringify(rec));
    } catch {
      // Storage unavailable: behave as a lone tab
    }
  }

  isOwner(): boolean {
    return this.owner;
  }

  /** Feed `window` `storage` events here (they only fire for writes made by *other* tabs). */
  handleStorageEvent(e: { key: string | null; newValue: string | null }): void {
    if (e.key !== TAB_OWNER_KEY || !e.newValue || !this.owner) return;
    let rec: OwnerRecord | null = null;
    try {
      rec = JSON.parse(e.newValue) as OwnerRecord;
    } catch {
      return;
    }
    if (rec && typeof rec.id === 'string' && rec.id !== this.tabId) {
      this.owner = false;
      this.onLostOwnership();
    }
  }

  /** Called when a guarded save found newer progress on disk written by another tab. */
  markLostOwnership(): void {
    if (!this.owner) return;
    this.owner = false;
    this.onLostOwnership();
  }
}
