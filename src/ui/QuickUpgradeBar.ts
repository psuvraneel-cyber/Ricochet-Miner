import type { UpgradeId } from '../config/gameConfig';
import { i18n, type TranslationKey } from '../i18n/translations';
import type { QuickUpgradeChip } from '../systems/QuickUpgrades';
import { formatCompact } from '../utils/format';
import { UI_ICONS, UPGRADE_ICON_URLS } from './uiAssets';

/**
 * Row of one-tap upgrade chips (icon, stat delta, cost). Built with DOM APIs only.
 * Used in the Run Summary, the short-run dock and the desktop flank strip.
 */
export class QuickUpgradeBar {
  readonly el: HTMLDivElement;
  private onBuy: (id: UpgradeId) => void;

  constructor(onBuy: (id: UpgradeId) => void, variant: 'row' | 'column' = 'row') {
    this.onBuy = onBuy;
    this.el = document.createElement('div');
    this.el.className = `rm-quick-bar rm-quick-${variant}`;
    this.el.dataset.interactive = 'true';
  }

  render(chips: QuickUpgradeChip[]): void {
    const nodes = chips.map((chip) => this.renderChip(chip));
    this.el.replaceChildren(...nodes);
    this.el.style.display = chips.length > 0 ? '' : 'none';
  }

  /** Brief pop on the chip that was just bought (re-rendered chip of the same id). */
  flash(id: UpgradeId): void {
    const btn = this.el.querySelector(`[data-quick-upg="${id}"]`) as HTMLElement | null;
    if (!btn) return;
    btn.classList.remove('rm-quick-pop');
    void btn.offsetWidth;
    btn.classList.add('rm-quick-pop');
  }

  private renderChip(chip: QuickUpgradeChip): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `rm-btn rm-quick-chip ${chip.affordable ? 'rm-btn-green' : 'unaffordable'} rm-quick-${chip.role}`;
    btn.dataset.quickUpg = chip.id;
    btn.dataset.interactive = 'true';
    btn.title = i18n.t(`upg_${chip.id}` as TranslationKey);
    btn.setAttribute('aria-label', `${btn.title} ${chip.delta}`);
    if (!chip.affordable) btn.setAttribute('aria-disabled', 'true');

    const icon = document.createElement('img');
    icon.src = UPGRADE_ICON_URLS[chip.id];
    icon.alt = '';
    icon.className = 'rm-quick-icon';

    const col = document.createElement('span');
    col.className = 'rm-quick-col';
    const tag = document.createElement('span');
    tag.className = 'rm-quick-tag';
    tag.textContent = chip.statTag;
    const delta = document.createElement('span');
    delta.className = 'rm-quick-delta';
    delta.textContent = chip.delta;
    const cost = document.createElement('span');
    cost.className = 'rm-quick-cost';
    const coin = document.createElement('img');
    coin.src = UI_ICONS.coinHero;
    coin.alt = '';
    coin.className = 'rm-quick-coin';
    cost.append(coin, document.createTextNode(formatCompact(chip.cost)));
    col.append(tag, delta, cost);

    btn.append(icon, col);
    if (chip.hotkey) {
      const key = document.createElement('span');
      key.className = 'rm-quick-key';
      key.textContent = chip.hotkey;
      btn.appendChild(key);
    }
    if (!chip.affordable) {
      const bar = document.createElement('span');
      bar.className = 'rm-quick-progress';
      bar.style.width = `${Math.round(chip.progress * 100)}%`;
      btn.appendChild(bar);
    }
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (chip.affordable) this.onBuy(chip.id);
    });
    return btn;
  }
}
