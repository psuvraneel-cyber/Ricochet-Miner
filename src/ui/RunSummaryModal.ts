import { toRomanNumeral } from '../config/gameConfig';
import { i18n } from '../i18n/translations';
import { PlatformSDK } from '../sdk/PlatformSDK';
import type { UpgradeId } from '../config/gameConfig';
import type { NextGoal } from '../systems/NextGoal';
import type { QuickUpgradeChip } from '../systems/QuickUpgrades';
import { formatCompact, formatMeters } from '../utils/format';
import { AdButton } from './AdButton';
import { QuickUpgradeBar } from './QuickUpgradeBar';
import { svgIcon } from './icons';
import { UI_ICONS } from './uiAssets';

export interface RunSummaryOptions {
  coinsEarned: number;
  maxDepthMeters: number;
  coinsWallet?: number;
  shardsWallet?: number;
  isNewBest: boolean;
  affordableUpgradeCount: number;
  showDoubleAd: boolean;
  showExtraLaunchAd: boolean;
  clearedBiome6ViaElevator?: boolean;
  currentAscensionTier?: number;
  onStartZeroMeterRun?: () => void;
  onRelaunch: () => void;
  onOpenShop: () => void;
  onDoubleAd: () => void;
  onExtraLaunchAd: () => void;
  onSummaryTick?: (progress01: number) => void;
  /** "Come back tomorrow" hooks: daily reward / tomorrow preview / offline haul teaser. */
  retention?: Array<{ text: string; iconUrl?: string; actionLabel?: string; onAction?: () => void }>;
  /** Concrete "one more run" goal shown under the stats. */
  nextGoal?: NextGoal;
  /** One-tap upgrades shown right above Launch Again (no shop round-trip). */
  quick?: {
    getChips: () => QuickUpgradeChip[];
    onBuy: (id: UpgradeId) => boolean;
    getAffordableCount: () => number;
    /** Point a brand-new player at one upgrade (pulsing chip + hint) until they buy something. */
    guide?: { id: UpgradeId; hint: string };
  };
  /** Run telemetry highlights shown as compact badges below stats. */
  highlights?: {
    blocksSmashed: number;
    maxCombo: number;
    tntCount: number;
  };
}

export class RunSummaryModal {
  private backdrop: HTMLElement;
  private isOpen = false;
  private refreshQuickFn: (() => void) | null = null;
  private lastOpts: RunSummaryOptions | null = null;
  private animRafId: number | null = null;

  constructor(root: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'rm-modal-backdrop';
    this.backdrop.style.display = 'none';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    root.appendChild(this.backdrop);

    PlatformSDK.onAdAvailabilityChange(() => {
      if (this.isOpen && this.lastOpts) {
        this.show(this.lastOpts);
      }
    });
  }

  show(opts: RunSummaryOptions): void {
    this.isOpen = true;
    this.lastOpts = opts;
    const nextRoman = toRomanNumeral((opts.currentAscensionTier ?? 0) + 1);
    const teaserHtml = opts.clearedBiome6ViaElevator
      ? `
        <div class="rm-teaser-banner">
          <img src="${UI_ICONS.badgeZeroSkip}" style="width:42px;height:42px;object-fit:contain;flex-shrink:0;" alt="" />
          <div style="flex:1;min-width:0;">
            <div style="font-weight:900;font-size:13px;color:#fde047;">${i18n.t('elevator_clear_title')}</div>
            <div style="font-size:11px;color:#fffbeb;line-height:1.3;">${i18n.t('elevator_clear_desc').replace('{tier}', nextRoman)}</div>
          </div>
          <button class="rm-btn rm-btn-gold" style="min-height:38px;padding:6px 10px;font-size:11px;flex-shrink:0;" data-act="start0m">
            ${i18n.t('start_0m_run')}
          </button>
        </div>
      `
      : '';

    const extraBtn = opts.showExtraLaunchAd
      ? AdButton.renderMarkup({
          labelHtml: i18n.t('extra_launch_cta'),
          attrs: 'data-act="extra"',
          className: 'rm-btn rm-btn-gold',
          style: 'min-height:48px;',
          fallbackMode: 'hide',
        })
      : '';

    const doubleBtn = opts.showDoubleAd
      ? AdButton.renderMarkup({
          labelHtml: `${svgIcon('coin')} ${i18n.t('double_run_cta')}`,
          attrs: 'data-act="double"',
          className: 'rm-btn rm-btn-gold',
          style: 'min-height:48px;',
          fallbackMode: 'hide',
        })
      : '';

    const highlightsHtml = opts.highlights
      ? `<div class="rm-run-highlights">
          <span class="rm-highlight-pill">${i18n.t('stat_blocks')}: <b>${opts.highlights.blocksSmashed}</b></span>
          <span class="rm-highlight-pill">${i18n.t('stat_chain')}: <b>${opts.highlights.maxCombo}x</b></span>
          ${opts.highlights.tntCount > 0 ? `<span class="rm-highlight-pill">${i18n.t('stat_tnt')}: <b>${opts.highlights.tntCount}</b></span>` : ''}
        </div>`
      : '';

    const walletHtml =
      typeof opts.coinsWallet === 'number'
        ? `<div class="rm-wallet-bar" style="justify-content:center;">
            <span class="rm-wallet-chip">${svgIcon('coin')} ${formatCompact(opts.coinsWallet)}</span>
            ${(opts.shardsWallet ?? 0) > 0 ? `<span class="rm-wallet-chip shards">${svgIcon('gem')} ${opts.shardsWallet}</span>` : ''}
          </div>`
        : '';

    this.backdrop.innerHTML = `
      <div class="arcade-modal-shell">
        <img src="${UI_ICONS.trophy}" class="rm-crown-icon" style="width:56px;height:56px;" alt="" />
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex-shrink:0;">
          ${opts.isNewBest ? `<div class="rm-new-best">${i18n.t('new_best_badge')}</div>` : ''}
          <div class="rm-header-plaque">${i18n.t('run_complete')}</div>
          ${walletHtml}
        </div>

        <div class="rm-scroll-area" style="display:flex;flex-direction:column;gap:8px;">
          ${teaserHtml}

          <div class="rm-stat-row">
            <div class="rm-stat-plaque">
              <img src="${UI_ICONS.coinStack}" style="width:34px;height:34px;object-fit:contain;" alt="" />
              <div style="font-size:11px;color:#cbd5e1;font-weight:800;">${i18n.t('earned_coins')}</div>
              <div data-sum="coins" style="font-size:21px;font-weight:900;color:#fbbf24;text-shadow:0 2px 0 #120c08;">${formatCompact(opts.coinsEarned)}</div>
            </div>
            <div class="rm-stat-plaque">
              <img src="${UI_ICONS.drillDamage}" style="width:34px;height:34px;object-fit:contain;" alt="" />
              <div style="font-size:11px;color:#cbd5e1;font-weight:800;">${i18n.t('max_depth')}</div>
              <div style="font-size:21px;font-weight:900;color:#fffbeb;text-shadow:0 2px 0 #120c08;">${formatMeters(opts.maxDepthMeters)}</div>
            </div>
          </div>
          ${highlightsHtml}
        </div>

        <div style="display:flex;flex-direction:column;gap:7px;flex-shrink:0;">
          <div style="display:flex;gap:8px;">
            <button class="rm-btn rm-btn-green" style="flex:1;min-height:48px;" data-act="relaunch">
              ${svgIcon('play')} ${i18n.t('launch_again')}
            </button>
            <button class="rm-btn rm-btn-primary" style="flex:1;min-height:48px;" data-act="shop">
              <img src="${UI_ICONS.drillDamage}" style="width:20px;height:20px;object-fit:contain;" alt="" />
              ${i18n.t('upgrades')}
              ${opts.affordableUpgradeCount > 0 ? `<span class="rm-badge-count">${opts.affordableUpgradeCount}</span>` : ''}
            </button>
          </div>

          ${extraBtn}
          ${doubleBtn}
        </div>
      </div>
    `;
    this.backdrop.style.display = 'flex';

    this.backdrop.querySelector('[data-act="start0m"]')?.addEventListener('click', () => {
      this.hide();
      opts.onStartZeroMeterRun?.();
    });
    this.backdrop.querySelector('[data-act="relaunch"]')?.addEventListener('click', () => {
      this.hide();
      opts.onRelaunch();
    });
    this.backdrop.querySelector('[data-act="shop"]')?.addEventListener('click', () => {
      this.hide();
      opts.onOpenShop();
    });
    this.mountNextGoal(opts.nextGoal);
    this.mountRetention(opts.retention);
    this.mountQuickUpgrades(opts);
    this.backdrop.querySelector('[data-act="double"]')?.addEventListener('click', opts.onDoubleAd);
    this.backdrop.querySelector('[data-act="extra"]')?.addEventListener('click', opts.onExtraLaunchAd);
      this.animateCoinsEarned(opts.coinsEarned, opts.onSummaryTick);
  }

  private animateCoinsEarned(target: number, onTick?: (progress01: number) => void): void {
    if (this.animRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.animRafId);
      this.animRafId = null;
    }
    const el = this.backdrop.querySelector('[data-sum="coins"]') as HTMLElement | null;
    if (!el || target <= 0 || typeof requestAnimationFrame !== 'function') return;
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationMs = 420;
    const step = (now: number) => {
      if (!this.isOpen) return;
      const t = Math.min(1, (now - startMs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = formatCompact(Math.round(target * eased));
      onTick?.(t);
      if (t < 1) {
        this.animRafId = requestAnimationFrame(step);
      } else {
        el.textContent = formatCompact(target);
        this.animRafId = null;
      }
    };
    this.animRafId = requestAnimationFrame(step);
  }

  private mountRetention(lines: RunSummaryOptions['retention']): void {
    const relaunch = this.backdrop.querySelector('[data-act="relaunch"]');
    const buttonsRow = relaunch?.parentElement;
    if (!lines || lines.length === 0 || !buttonsRow?.parentElement) return;
    const strip = document.createElement('div');
    strip.className = 'rm-retention-strip';
    for (const line of lines) {
      const row = document.createElement('div');
      row.className = 'rm-retention-line';
      if (line.iconUrl) {
        const img = document.createElement('img');
        img.src = line.iconUrl;
        img.alt = '';
        row.appendChild(img);
      }
      const text = document.createElement('span');
      text.textContent = line.text;
      row.appendChild(text);
      if (line.actionLabel && line.onAction) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rm-btn rm-btn-gold';
        btn.dataset.act = 'retention-action';
        btn.textContent = line.actionLabel;
        const cb = line.onAction;
        btn.addEventListener('click', () => {
          this.hide();
          cb();
        });
        row.appendChild(btn);
      }
      strip.appendChild(row);
    }
    // Last thing before the action buttons
    buttonsRow.parentElement.insertBefore(strip, buttonsRow);
  }

  private mountNextGoal(goal: NextGoal | undefined): void {
    const statRow = this.backdrop.querySelector('.rm-stat-row');
    if (!goal || !statRow?.parentElement) return;
    const bar = document.createElement('div');
    bar.className = `rm-goal-bar rm-goal-${goal.kind}`;
    const fill = document.createElement('div');
    fill.className = 'rm-goal-fill';
    fill.style.width = `${Math.round(goal.progress * 100)}%`;
    const text = document.createElement('div');
    text.className = 'rm-goal-text';
    text.textContent = goal.text;
    bar.append(fill, text);
    statRow.parentElement.insertBefore(bar, statRow.nextSibling);
  }

  private mountQuickUpgrades(opts: RunSummaryOptions): void {
    const quick = opts.quick;
    const relaunch = this.backdrop.querySelector('[data-act="relaunch"]');
    const buttonsRow = relaunch?.parentElement;
    if (!quick || !buttonsRow?.parentElement) return;
    let guiding = Boolean(quick.guide);
    let hintEl: HTMLElement | null = null;
    const applyGuide = (): void => {
      if (!guiding || !quick.guide) return;
      const chip = bar.el.querySelector<HTMLElement>(`[data-quick-upg="${quick.guide.id}"]`);
      if (!chip || chip.classList.contains('unaffordable')) {
        guiding = false;
        hintEl?.remove();
        return;
      }
      chip.classList.add('rm-quick-guide');
    };
    const bar = new QuickUpgradeBar((id) => {
      if (!quick.onBuy(id)) return;
      if (guiding) {
        guiding = false;
        hintEl?.remove();
        hintEl = null;
      }
      bar.render(quick.getChips());
      applyGuide();
      bar.flash(id);
      const badge = this.backdrop.querySelector('[data-act="shop"] .rm-badge-count') as HTMLElement | null;
      const n = quick.getAffordableCount();
      if (badge) {
        badge.textContent = String(n);
        badge.style.display = n > 0 ? '' : 'none';
      }
    });
    bar.render(quick.getChips());
    buttonsRow.parentElement.insertBefore(bar.el, buttonsRow);
    if (quick.guide) {
      hintEl = document.createElement('div');
      hintEl.className = 'rm-quick-hint';
      hintEl.textContent = `↓ ${quick.guide.hint} ↓`;
      buttonsRow.parentElement.insertBefore(hintEl, bar.el);
    }
    applyGuide();
    this.refreshQuickFn = () => {
      bar.render(quick.getChips());
      applyGuide();
    };
  }

  /** Re-render the quick chips after a purchase made elsewhere (e.g. 1-6 hotkeys). */
  refreshQuick(): void {
    if (this.isOpen) this.refreshQuickFn?.();
  }

  isShowing(): boolean {
    return this.isOpen;
  }

  hide(): void {
    this.isOpen = false;
    this.lastOpts = null;
    if (this.animRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.animRafId);
      this.animRafId = null;
    }
    this.backdrop.style.display = 'none';
  }
}
