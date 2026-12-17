import {
  SKINS,
  UPGRADES,
  calcDrillDamage,
  calcMaxBounces,
  calcMultiOrbCount,
  calcOreValueMultiplier,
  getAscensionCoinMultiplier,
  type UpgradeId,
} from '../config/gameConfig';
import { i18n, type TranslationKey } from '../i18n/translations';
import { sharedSpriteAtlas } from '../rendering/SpriteAtlas';
import { PlatformSDK } from '../sdk/PlatformSDK';
import type { SaveData } from '../sdk/SaveManager';
import type { RigBuildSummary } from '../systems/BuildSummary';
import type { EconomySystem } from '../systems/EconomySystem';
import type { ProgressionSystem } from '../systems/ProgressionSystem';
import type { SkinSystem } from '../systems/SkinSystem';
import { formatCompact } from '../utils/format';
import { AdButton } from './AdButton';
import { createProgressBar } from './progressBar';
import { svgIcon } from './icons';
import { UI_ICONS, UPGRADE_ICON_URLS } from './uiAssets';

export interface ShopCallbacks {
  onBuyUpgrade: (id: UpgradeId) => void;
  onFreeUpgradeAd: (id: UpgradeId) => void;
  canOfferFreeShards?: boolean;
  onFreeShardsAd?: () => void;
  onEquipSkin: (skinId: string) => void;
  onUnlockSkinCoins: (skinId: string) => void;
  onUnlockSkinAd: (skinId: string) => void;
  onUnlockSkinShards?: (skinId: string) => void;
  getBuildSummary?: () => RigBuildSummary;
  onPrestige: () => void;
  removeAds?: {
    visible: boolean;
    priceString: string;
    onPurchase: () => Promise<void>;
  };
  onClose: () => void;
}

const BANNER_CONTAINER_ID = 'rm-shop-banner-slot';
const MIN_BANNER_WIDTH_PX = 320;
const MIN_BANNER_HEIGHT_PX = 50;
const MIN_VIEWPORT_HEIGHT_FOR_BANNER_PX = 490;

export class ShopOverlay {
  private backdrop: HTMLElement;
  private shellEl: HTMLElement;
  private headerEl: HTMLElement;
  private bodyEl: HTMLElement;
  private bannerEl: HTMLElement;
  private tab: 'upgrades' | 'skins' = 'upgrades';
  /** New-player focus: only these upgrades are listed and the skins tab is hidden (null = everything). */
  focusUpgrades: readonly UpgradeId[] | null = null;
  private isOpen = false;
  private resizeObserver: ResizeObserver | null = null;
  private lastProps: {
    save: SaveData;
    economy: EconomySystem;
    skins: SkinSystem;
    progression: ProgressionSystem;
    freeUpgradeCandidate: UpgradeId | null;
    callbacks: ShopCallbacks;
  } | null = null;

  constructor(root: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'rm-modal-backdrop';
    this.backdrop.style.display = 'none';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop && this.isOpen) {
        const closeCb = this.lastProps?.callbacks.onClose;
        this.close();
        closeCb?.();
      }
    });
    this.backdrop.innerHTML = `
      <div class="arcade-modal-shell">
        <div class="rm-modal-header" data-shop="header"></div>
        <div class="rm-shop-body" data-shop="body" style="display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:0;overflow:hidden;"></div>
        <div id="${BANNER_CONTAINER_ID}" class="rm-banner-slot"></div>
      </div>
    `;
    root.appendChild(this.backdrop);

    this.shellEl = this.backdrop.querySelector('.arcade-modal-shell')!;
    this.headerEl = this.backdrop.querySelector('[data-shop="header"]')!;
    this.bodyEl = this.backdrop.querySelector('[data-shop="body"]')!;
    this.bannerEl = this.backdrop.querySelector(`#${BANNER_CONTAINER_ID}`)!;

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.evaluateBannerViewportFit());
      this.resizeObserver.observe(this.shellEl);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this.evaluateBannerViewportFit());
    }
    PlatformSDK.onAdAvailabilityChange(() => {
      if (this.isOpen && this.lastProps) {
        const p = this.lastProps;
        this.render(p.save, p.economy, p.skins, p.progression, p.freeUpgradeCandidate, p.callbacks);
        this.evaluateBannerViewportFit();
      }
    });
  }

  private evaluateBannerViewportFit(): void {
    if (!this.isOpen) return;

    if (typeof __PLATFORM__ !== 'undefined' && __PLATFORM__ === 'android') {
      // Native AdMob banner lives cleanly in the dedicated bezel outside #app; avoid empty spacer inside modal
      this.bannerEl.classList.add('suppressed');
      this.bannerEl.style.height = '0px';
      this.bannerEl.style.visibility = 'hidden';
      PlatformSDK.requestBanner(BANNER_CONTAINER_ID);
      return;
    }

    if (!PlatformSDK.canShowBanners()) {
      this.suppressBanner();
      return;
    }

    // Measure available modal interior width without shrinking banner below CrazyGames 320x50 floor
    const availW = this.bannerEl.clientWidth || this.shellEl.clientWidth - 44;
    const availH = window.innerHeight;
    if (availW < MIN_BANNER_WIDTH_PX || availH < MIN_VIEWPORT_HEIGHT_FOR_BANNER_PX) {
      this.suppressBanner();
      return;
    }

    this.bannerEl.classList.remove('suppressed');
    this.bannerEl.style.visibility = 'visible';
    this.bannerEl.style.height = availW >= 468 && availH >= 560 ? '60px' : `${MIN_BANNER_HEIGHT_PX}px`;

    // Verify slot does not overflow viewport bounds
    const rect = this.bannerEl.getBoundingClientRect();
    if (
      rect.width < MIN_BANNER_WIDTH_PX ||
      rect.height < MIN_BANNER_HEIGHT_PX ||
      rect.bottom > window.innerHeight ||
      rect.right > window.innerWidth
    ) {
      this.suppressBanner();
      return;
    }

    PlatformSDK.requestBanner(BANNER_CONTAINER_ID);
  }

  private suppressBanner(): void {
    PlatformSDK.clearAllBanners();
    this.bannerEl.classList.add('suppressed');
    this.bannerEl.style.height = '0px';
    this.bannerEl.style.visibility = 'hidden';
  }

  open(
    save: SaveData,
    economy: EconomySystem,
    skins: SkinSystem,
    progression: ProgressionSystem,
    freeUpgradeCandidate: UpgradeId | null,
    callbacks: ShopCallbacks,
    initialTab: 'upgrades' | 'skins' = 'upgrades'
  ): void {
    this.tab = this.focusUpgrades ? 'upgrades' : initialTab;
    this.isOpen = true;
    this.lastProps = { save, economy, skins, progression, freeUpgradeCandidate, callbacks };
    this.render(save, economy, skins, progression, freeUpgradeCandidate, callbacks);
    this.backdrop.style.display = 'flex';
    this.evaluateBannerViewportFit();
  }

  render(
    save: SaveData,
    economy: EconomySystem,
    skins: SkinSystem,
    progression: ProgressionSystem,
    freeUpgradeCandidate: UpgradeId | null,
    callbacks: ShopCallbacks
  ): void {
    if (!this.isOpen) return;
    const prevScroll = this.bodyEl.querySelector('.rm-scroll-area')?.scrollTop ?? 0;
    this.lastProps = { save, economy, skins, progression, freeUpgradeCandidate, callbacks };

    const prestigeBtn = progression.canPrestige(save)
      ? `<button class="rm-btn rm-btn-gold" data-act="prestige">${svgIcon('lightning')} ${i18n.t('prestige_btn')} (+50%)</button>`
      : '';

    this.headerEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">
        <button class="rm-btn ${this.tab === 'upgrades' ? 'rm-btn-primary' : ''}" data-tab="upgrades">
          <img src="${UI_ICONS.drillDamage}" style="width:18px;height:18px;object-fit:contain;" alt="" /> ${i18n.t('upgrades')}
        </button>
        <button class="rm-btn ${this.tab === 'skins' ? 'rm-btn-primary' : ''}" data-tab="skins"${this.focusUpgrades ? ' style="display:none;"' : ''}>
          <img src="${UI_ICONS.armorySkins}" style="width:18px;height:18px;object-fit:contain;" alt="" /> ${i18n.t('skins')}
        </button>
        <span class="rm-wallet-bar">
          <span class="rm-wallet-chip">${svgIcon('coin')} ${formatCompact(save.coins)}</span>
          ${save.shards > 0 || this.tab === 'skins' ? `<span class="rm-wallet-chip shards">${svgIcon('gem')} ${save.shards}</span>` : ''}
        </span>
      </div>
      <button class="rm-btn rm-close-btn" data-act="close" aria-label="Close">${svgIcon('close')}</button>
    `;

    const equippedSkin = skins.getEquippedSkin(save);
    const build = callbacks.getBuildSummary?.() ?? {
      damage: Math.round(calcDrillDamage(save.upgrades.damage, save.prestigeLevel, save.ascensionTier)),
      bounces: calcMaxBounces(save.upgrades.bounces),
      blades: calcMultiOrbCount(save.upgrades.multiorb),
      orbRadiusPx: 14,
      critPct: 0,
      coinMult:
        Math.round(
          calcOreValueMultiplier(save.upgrades.orevalue) *
            getAscensionCoinMultiplier(save.ascensionTier) *
            (equippedSkin.passiveId === 'prospectors_teeth' ? 1.2 : equippedSkin.passiveId === 'midas_magnetism' ? 1.15 : 1) *
            10
        ) / 10,
      tntPct: 8,
      relicCount: 0,
      synergies: { explosive: 0, ricochet: 0, precision: 0, greed: 0 },
    };

    const buildStripHtml = `
      <div class="rm-build-strip" aria-label="${i18n.t('build_stats')}">
        <span class="rm-stat-chip">${i18n.t('dmg_label')}: <b>${formatCompact(build.damage)}</b></span>
        <span class="rm-stat-chip">${i18n.t('bounces')}: <b>${build.bounces}</b></span>
        <span class="rm-stat-chip"><b>${i18n.t('blades_up_fmt').replace('{n}', String(build.blades)).replace(/[!！]/g, '')}</b></span>
        <span class="rm-stat-chip">×<b>${build.coinMult}</b> ${i18n.t('coins')}</span>
        ${build.critPct > 0 ? `<span class="rm-stat-chip">CRIT: <b>${build.critPct}%</b></span>` : ''}
      </div>
    `;

    let bodyHtml = '';
    if (this.tab === 'upgrades') {
      const listed = this.focusUpgrades ? UPGRADES.filter((u) => this.focusUpgrades!.includes(u.id)) : UPGRADES;
      const plaques = listed.map((spec) => {
        const level = economy.getLevel(save, spec.id);
        const maxLevel = economy.getMaxLevel(save, spec.id);
        const maxed = economy.isMaxLevel(save, spec.id);
        const cost = economy.getUpgradeCost(save, spec.id);
        const affordable = economy.canAfford(save, spec.id);
        const freeAdBtn =
          freeUpgradeCandidate === spec.id
            ? AdButton.renderMarkup({
                labelHtml: i18n.t('free_short'),
                attrs: `data-free-upg="${spec.id}" aria-label="${i18n.t('free_upgrade_cta')}"`,
                className: 'rm-btn rm-btn-gold',
                style: 'min-height:40px;padding:4px 8px;font-size:11px;',
                fallbackMode: 'hide',
              })
            : '';

        return `
          <div class="rm-upgrade-plaque">
            <div class="rm-icon-socket">
              <img src="${UPGRADE_ICON_URLS[spec.id]}" alt="" />
            </div>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span style="font-weight:900;font-size:13px;text-shadow:0 2px 0 #120c08;">${i18n.t(spec.nameKey as TranslationKey)}</span>
                <span class="rm-lv-pill">LV. ${level}/${maxLevel}</span>
              </div>
              <div style="font-size:11px;color:#cbd5e1;line-height:1.25;">
                ${i18n.t(spec.descKey as TranslationKey)}
              </div>
            </div>
            <div style="display:flex;gap:5px;align-items:center;">
              ${freeAdBtn}
              <button class="rm-btn rm-buy-btn ${maxed ? '' : affordable ? 'rm-btn-green' : 'unaffordable'}" data-upg="${spec.id}" ${maxed || !affordable ? 'disabled' : ''}>
                ${maxed ? i18n.t('maxed') : `${svgIcon('coin')} ${formatCompact(cost)}`}
              </button>
            </div>
          </div>
        `;
      }).join('');

      const removeAdsHtml =
        callbacks.removeAds?.visible && !save.adsRemoved
          ? `<div class="rm-upgrade-plaque" style="border-color:#fbbf24;background:linear-gradient(180deg, rgba(146,64,14,0.38) 0%, rgba(45,30,21,0.92) 100%);">
              <div class="rm-icon-socket" style="border-color:#fbbf24;">
                ${svgIcon('trophy')}
              </div>
              <div style="flex:1;min-width:0;">
                <div style="font-weight:900;font-size:13px;color:#fde047;text-shadow:0 2px 0 #120c08;">
                  ${i18n.t('remove_ads_title')}
                </div>
                <div style="font-size:11px;color:#fed7aa;line-height:1.25;">
                  ${i18n.t('remove_ads_desc')}
                </div>
              </div>
              <button class="rm-btn rm-btn-gold" style="min-width:74px;min-height:42px;padding:6px 10px;font-size:12px;" data-act="remove-ads">
                ${callbacks.removeAds.priceString}
              </button>
            </div>`
          : '';

      bodyHtml = `
        ${buildStripHtml}
        <div class="rm-scroll-area">
          <div class="rm-upgrade-list">${removeAdsHtml}${plaques}</div>
        </div>
        ${prestigeBtn}
      `;
    } else {
      const skinCards = SKINS.map((skin) => {
        const unlocked = save.unlockedSkins.includes(skin.id);
        const equipped = save.equippedSkin === skin.id;
        const rvDone = save.skinRvProgress[skin.id] ?? 0;
        const thumbUrl = sharedSpriteAtlas.getSkinThumbnailUrl(skin.id);
        let actionHtml = '';
        if (equipped) {
          actionHtml = `<span class="rm-btn rm-btn-gold" style="min-height:34px;font-size:11px;cursor:default;">${svgIcon('check')} ${i18n.t('equipped')}</span>`;
        } else if (unlocked) {
          actionHtml = `<button class="rm-btn rm-btn-green" style="min-height:34px;font-size:11px;" data-equip="${skin.id}">${i18n.t('select_btn')}</button>`;
        } else {
          const canBuyCoin = Boolean(skin.coinCost && save.coins >= skin.coinCost);
          const shardCost = skins.getShardUnlockCost(skin);
          const canBuyShard = Boolean(callbacks.onUnlockSkinShards && shardCost > 0 && save.shards >= shardCost);
          const skinAdBtn = skin.rvCost
            ? AdButton.renderMarkup({
                labelHtml: `${rvDone}/${skin.rvCost}`,
                attrs: `data-rv-skin="${skin.id}"`,
                className: 'rm-btn rm-btn-gold',
                style: 'min-height:34px;font-size:11px;padding:4px 8px;width:100%;',
                fallbackMode: 'hide',
              })
            : '';

          actionHtml = `
            <div style="display:flex;flex-direction:column;gap:4px;align-items:center;width:100%;">
              ${
                skin.coinCost
                  ? `<button class="rm-btn ${canBuyCoin ? 'rm-btn-green' : 'unaffordable'}" style="min-height:34px;font-size:11px;padding:4px 8px;width:100%;" data-coin-unlock="${skin.id}" ${canBuyCoin ? '' : 'disabled'}>
                      ${svgIcon('coin')} ${formatCompact(skin.coinCost)}
                    </button>`
                  : ''
              }
              ${
                callbacks.onUnlockSkinShards && shardCost > 0 && save.shards > 0
                  ? `<button class="rm-btn ${canBuyShard ? 'rm-btn-primary' : 'unaffordable'}" style="min-height:34px;font-size:11px;padding:4px 8px;width:100%;border-color:#c084fc;" data-shard-unlock="${skin.id}" ${canBuyShard ? '' : 'disabled'}>
                      ${svgIcon('gem')} ${i18n.t('unlock_shards').replace('{n}', String(shardCost))}
                    </button>`
                  : ''
              }
              ${skinAdBtn}
              <span style="font-size:10px;color:#cbd5e1;display:inline-flex;align-items:center;gap:3px;">${svgIcon('lock')} ${i18n.t(skin.unlockDescKey as TranslationKey)}</span>
            </div>
          `;
        }

        return `
          <div class="rm-skin-card">
            <div class="rm-skin-showcase" style="border-color:${equipped ? '#fbbf24' : '#8c5a2b'};">
              <img src="${thumbUrl}" alt="${i18n.t(skin.nameKey as TranslationKey)}" />
            </div>
            <div class="rm-skin-name">${i18n.t(skin.nameKey as TranslationKey)}</div>
            <div class="rm-skin-passive">
              <span class="rm-skin-passive-title">${i18n.t(skin.passiveTitleKey as TranslationKey)}</span>
              <span class="rm-skin-passive-desc">${i18n.t(skin.passiveDescKey as TranslationKey)}</span>
            </div>
            ${actionHtml}
          </div>
        `;
      }).join('');

      const freeShardsBtn =
        callbacks.canOfferFreeShards && callbacks.onFreeShardsAd
          ? AdButton.renderMarkup({
              labelHtml: i18n.t('free_2_shards'),
              attrs: 'data-act="free-shards-ad"',
              className: 'rm-btn rm-btn-gold',
              style: 'min-height:36px;font-size:12px;padding:4px 12px;',
              fallbackMode: 'hide',
            })
          : '';
      const freeShardsHtml = freeShardsBtn
        ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:rgba(15,23,42,0.7);border:1px solid rgba(192,132,252,0.4);margin-bottom:8px;">
            <span style="font-size:12px;font-weight:800;color:#e9d5ff;display:inline-flex;align-items:center;gap:5px;">${svgIcon('gem')} ${i18n.t('shards')}</span>
            ${freeShardsBtn}
          </div>`
        : '';

      bodyHtml = `<div class="rm-scroll-area">${freeShardsHtml}<div class="rm-upgrade-grid">${skinCards}</div></div>`;
    }

    this.bodyEl.innerHTML = bodyHtml;
    if (this.tab === 'skins') {
      // Collection pull: show how close each locked blade is
      const cards = this.bodyEl.querySelectorAll('.rm-skin-card');
      SKINS.forEach((skin, i) => {
        const prog = skins.getUnlockProgress(save, skin);
        const card = cards[i];
        if (!prog || !card) return;
        const label =
          prog.unit === 'm'
            ? `${prog.current}/${prog.target}m`
            : prog.unit === 'coins'
            ? `${formatCompact(prog.current)}/${formatCompact(prog.target)}`
            : `${prog.current}/${prog.target}`;
        card.appendChild(createProgressBar(prog.progress, label));
      });
    }

    this.headerEl.querySelector('[data-act="close"]')?.addEventListener('click', () => {
      this.close();
      callbacks.onClose();
    });
    this.headerEl.querySelector('[data-tab="upgrades"]')?.addEventListener('click', () => {
      this.tab = 'upgrades';
      this.render(save, economy, skins, progression, freeUpgradeCandidate, callbacks);
    });
    this.headerEl.querySelector('[data-tab="skins"]')?.addEventListener('click', () => {
      this.tab = 'skins';
      this.render(save, economy, skins, progression, freeUpgradeCandidate, callbacks);
    });
    this.bodyEl.querySelector('[data-act="prestige"]')?.addEventListener('click', callbacks.onPrestige);
    this.bodyEl.querySelector('[data-act="remove-ads"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement | null;
      if (btn) btn.disabled = true;
      try {
        await callbacks.removeAds?.onPurchase();
      } finally {
        if (btn && btn.isConnected) btn.disabled = false;
      }
    });

    this.bodyEl.querySelectorAll('[data-upg]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.upg as UpgradeId;
        callbacks.onBuyUpgrade(id);
      });
    });

    this.bodyEl.querySelectorAll('[data-free-upg]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.freeUpg as UpgradeId;
        callbacks.onFreeUpgradeAd(id);
      });
    });

    this.bodyEl.querySelectorAll('[data-equip]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.equip!;
        callbacks.onEquipSkin(id);
      });
    });

    this.bodyEl.querySelectorAll('[data-coin-unlock]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.coinUnlock!;
        callbacks.onUnlockSkinCoins(id);
      });
    });

    this.bodyEl.querySelectorAll('[data-rv-skin]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.rvSkin!;
        callbacks.onUnlockSkinAd(id);
      });
    });

    this.bodyEl.querySelectorAll('[data-shard-unlock]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.shardUnlock!;
        callbacks.onUnlockSkinShards?.(id);
      });
    });

    this.bodyEl.querySelector('[data-act="free-shards-ad"]')?.addEventListener('click', () => {
      callbacks.onFreeShardsAd?.();
    });

    const scrollEl = this.bodyEl.querySelector('.rm-scroll-area');
    if (scrollEl && prevScroll > 0) scrollEl.scrollTop = prevScroll;
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.lastProps = null;
    this.backdrop.style.display = 'none';
    this.suppressBanner();
  }
}
