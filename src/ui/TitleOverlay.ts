import { toRomanNumeral } from '../config/gameConfig';
import { i18n } from '../i18n/translations';
import { formatCompact, formatMeters } from '../utils/format';
import { svgIcon } from './icons';
import { UI_HOMEPAGE_BG_URL, UI_ICONS, getCrestUrlForTier } from './uiAssets';

export interface TitleOverlayCallbacks {
  onUserGesture?: () => void;
  onPlay: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenUpgrades: () => void;
  onOpenQuests: () => void;
  onOpenStreak: () => void;
  onOpenAchievements: () => void;
}

export class TitleOverlay {
  private el: HTMLDivElement;
  private floatingCrestEl: HTMLDivElement;
  private visible = false;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'rm-title-overlay';
    this.el.style.display = 'none';
    root.appendChild(this.el);

    this.floatingCrestEl = document.createElement('div');
    this.floatingCrestEl.className = 'rm-floating-brand';
    this.floatingCrestEl.style.display = 'none';
    root.appendChild(this.floatingCrestEl);
  }

  showFloatingIntroBanner(logoUrl: string): void {
    this.floatingCrestEl.innerHTML = `<img src="${logoUrl}" alt="Ricochet Miner" />`;
    this.floatingCrestEl.classList.remove('fading');
    this.floatingCrestEl.style.display = 'flex';
  }

  dismissFloatingIntroBanner(): void {
    if (this.floatingCrestEl.style.display === 'none') return;
    this.floatingCrestEl.classList.add('fading');
    window.setTimeout(() => {
      this.floatingCrestEl.style.display = 'none';
      this.floatingCrestEl.classList.remove('fading');
    }, 240);
  }

  show(params: {
    logoUrl: string;
    coins: number;
    shards: number;
    bestDepthMeters: number;
    biomeName: string;
    ascensionTier: number;
    affordableUpgrades: number;
    hasClaimableQuests: boolean;
    canClaimStreak: boolean;
    hasUnclaimedFeats: boolean;
    muted: boolean;
    callbacks: TitleOverlayCallbacks;
  }): void {
    this.dismissFloatingIntroBanner();
    this.visible = true;
    this.el.classList.remove('hiding');
    this.el.style.display = 'flex';

    const tierHtml =
      params.ascensionTier >= 1
        ? `<div class="rm-ascension-crest-pill">
            <img src="${getCrestUrlForTier(params.ascensionTier)}" style="width:18px;height:18px;object-fit:contain;" alt="" />
            <img src="${UI_ICONS.badgeAscensionStar}" style="width:14px;height:14px;object-fit:contain;" alt="" />
            <span>${i18n.t('tier_label').toUpperCase()} ${toRomanNumeral(params.ascensionTier)}</span>
          </div>`
        : '';

    const bestText =
      params.bestDepthMeters > 0
        ? `${i18n.t('best_depth')}: ${formatMeters(params.bestDepthMeters)} · ${params.biomeName}`
        : params.biomeName;

    this.el.innerHTML = `
      <div class="rm-home-stage" style="background-image:url('${UI_HOMEPAGE_BG_URL}');">
        <div class="rm-home-top">
          <div class="rm-home-wallet">
            <span class="rm-pill" data-title="coins">${svgIcon('coin')} ${formatCompact(params.coins)}</span>
            ${
              params.shards > 0
                ? `<span class="rm-pill" style="border-color:#c084fc;" data-title="shards">${svgIcon('gem')} ${params.shards}</span>`
                : ''
            }
          </div>
          <div class="rm-home-utils">
            <button class="rm-btn rm-home-util-btn" data-title="mute" data-interactive="true" aria-label="Sound">
              ${svgIcon(params.muted ? 'soundOff' : 'soundOn')}
            </button>
            <button class="rm-btn rm-home-util-btn" data-title="settings" data-interactive="true" aria-label="${i18n.t('settings')}">
              ${svgIcon('gear')}
            </button>
          </div>
        </div>

        <div class="rm-home-hero">
          <img src="${params.logoUrl}" class="rm-logo-img" alt="Ricochet Miner" />
          <div class="rm-home-best-pill">${svgIcon('pickaxe')} ${bestText}</div>
          ${tierHtml}
        </div>

        <div class="rm-home-spacer" aria-hidden="true"></div>

        <div class="rm-home-bottom">
          <div class="rm-home-play-wrap">
            <button class="rm-btn rm-home-play-btn" data-title="play" data-interactive="true">
              ${svgIcon('play')} ${i18n.t('play_btn')}
            </button>
          </div>

          <div class="rm-home-dock">
            <button class="rm-btn rm-btn-primary rm-home-dock-btn" data-title="upgrades" data-interactive="true">
              <img src="${UI_ICONS.drillDamage}" alt="" />
              <span class="rm-home-dock-lbl">${i18n.t('upgrades')}</span>
              ${params.affordableUpgrades > 0 ? `<span class="rm-badge-count">${params.affordableUpgrades}</span>` : ''}
            </button>
            <button class="rm-btn rm-home-dock-btn" data-title="quests" data-interactive="true">
              <img src="${UI_ICONS.perkCard}" alt="" />
              <span class="rm-home-dock-lbl">${i18n.t('quests')}</span>
              ${params.hasClaimableQuests ? '<span class="rm-dot"></span>' : ''}
            </button>
            <button class="rm-btn rm-home-dock-btn" data-title="streak" data-interactive="true">
              <img src="${UI_ICONS.chest}" alt="" />
              <span class="rm-home-dock-lbl">${i18n.t('streak_short')}</span>
              ${params.canClaimStreak ? '<span class="rm-dot"></span>' : ''}
            </button>
            <button class="rm-btn rm-home-dock-btn" data-title="achievements" data-interactive="true">
              <img src="${UI_ICONS.trophy}" alt="" />
              <span class="rm-home-dock-lbl">${i18n.t('achievements')}</span>
              ${params.hasUnclaimedFeats ? '<span class="rm-dot"></span>' : ''}
            </button>
          </div>
        </div>
      </div>
    `;

    this.el.querySelector('[data-title="play"]')?.addEventListener('click', () => {
      params.callbacks.onUserGesture?.();
      this.hideAnimated(params.callbacks.onPlay);
    });
    this.el.querySelector('[data-title="mute"]')?.addEventListener('click', () => {
      params.callbacks.onUserGesture?.();
      params.callbacks.onToggleMute();
    });
    this.el.querySelector('[data-title="settings"]')?.addEventListener('click', () => {
      params.callbacks.onUserGesture?.();
      params.callbacks.onOpenSettings();
    });
    this.el.querySelector('[data-title="upgrades"]')?.addEventListener('click', () => {
      params.callbacks.onUserGesture?.();
      params.callbacks.onOpenUpgrades();
    });
    this.el.querySelector('[data-title="quests"]')?.addEventListener('click', () => {
      params.callbacks.onUserGesture?.();
      params.callbacks.onOpenQuests();
    });
    this.el.querySelector('[data-title="streak"]')?.addEventListener('click', () => {
      params.callbacks.onUserGesture?.();
      params.callbacks.onOpenStreak();
    });
    this.el.querySelector('[data-title="achievements"]')?.addEventListener('click', () => {
      params.callbacks.onUserGesture?.();
      params.callbacks.onOpenAchievements();
    });
  }

  hideAnimated(onDone: () => void): void {
    if (!this.visible) return;
    this.visible = false;
    this.el.classList.add('hiding');
    window.setTimeout(() => {
      this.el.style.display = 'none';
      this.el.classList.remove('hiding');
      onDone();
    }, 220);
  }

  hideImmediate(): void {
    this.visible = false;
    this.el.style.display = 'none';
  }
}
