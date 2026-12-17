import type { ArtifactId, ArtifactSpec } from '../config/gameConfig';
import { i18n, type TranslationKey } from '../i18n/translations';
import {
  RELIC_REROLL_SHARDS,
  getArtifactSynergy,
  type ArtifactSynergyTag,
} from '../systems/ArtifactSystem';
import { svgIcon } from './icons';
import { AdButton } from './AdButton';
import { UI_ICONS } from './uiAssets';

export interface PerkDraftOptions {
  choices: ArtifactSpec[];
  currentStacks: Partial<Record<ArtifactId, number>>;
  source: 'vault' | 'boss';
  shards?: number;
  activeSynergies?: Partial<Record<ArtifactSynergyTag, number>>;
  onSelect: (id: ArtifactId) => void;
  onReroll?: () => ArtifactSpec[] | null;
  onFreeRerollAd?: () => Promise<ArtifactSpec[] | null>;
  freeRerollAdUsed?: boolean;
}

export class PerkDraftModal {
  private backdrop: HTMLElement;
  private isOpen = false;

  constructor(root: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'rm-modal-backdrop';
    this.backdrop.style.display = 'none';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    root.appendChild(this.backdrop);
  }

  get openState(): boolean {
    return this.isOpen;
  }

  show(opts: PerkDraftOptions): void {
    this.isOpen = true;
    this.renderDraft(opts);
    this.backdrop.style.display = 'flex';
  }

  private renderDraft(opts: PerkDraftOptions): void {
    const title = opts.source === 'boss' ? i18n.t('perk_draft_boss_title') : i18n.t('perk_draft_title');
    const shards = opts.shards ?? 0;
    const canReroll = Boolean(opts.onReroll && shards >= RELIC_REROLL_SHARDS);

    const cardsHtml = opts.choices
      .map((spec) => {
        const current = opts.currentStacks[spec.id] ?? 0;
        const badgeText = current > 0 ? `${i18n.t('perk_stack')} ${current + 1}` : i18n.t('perk_new');
        const synTag = getArtifactSynergy(spec.id);
        const synLabel = i18n.t(`synergy_${synTag}` as TranslationKey);
        const hasSynMatch = (opts.activeSynergies?.[synTag] ?? 0) > 0;
        return `
          <button class="rm-perk-card ${hasSynMatch ? 'is-synergy' : ''}" data-interactive="true" data-perk="${spec.id}" style="border-color:${spec.accentColor};">
            <div class="rm-perk-badge" style="background:${spec.accentColor};">${badgeText}</div>
            <span class="rm-synergy-tag ${hasSynMatch ? 'match' : ''}">
              ${hasSynMatch ? `${i18n.t('synergy_match')} • ${synLabel}` : synLabel}
            </span>
            <div class="rm-perk-icon-wrap">
              <img src="${UI_ICONS.perkCard}" class="rm-perk-card-bg" alt="" />
              <span class="rm-perk-ico">${svgIcon(spec.icon)}</span>
            </div>
            <div class="rm-perk-title">${i18n.t(spec.nameKey as TranslationKey)}</div>
            <div class="rm-perk-desc">${i18n.t(spec.descKey as TranslationKey)}</div>
          </button>
        `;
      })
      .join('');

    const freeRerollBtn =
      !canReroll && opts.onFreeRerollAd && !opts.freeRerollAdUsed
        ? AdButton.renderMarkup({
            labelHtml: i18n.t('free_reroll_ad'),
            attrs: 'data-act="reroll-ad"',
            className: 'rm-btn rm-btn-gold',
            style: 'min-height:42px;flex:1;',
            fallbackMode: 'hide',
          })
        : '';

    const rerollHtml = opts.onReroll
      ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-shrink:0;flex-wrap:wrap;">
          <span class="rm-wallet-chip shards">${svgIcon('gem')} ${shards}</span>
          <button class="rm-btn ${canReroll ? 'rm-btn-gold' : 'unaffordable'}" data-act="reroll" style="min-height:42px;flex:1;" ${canReroll ? '' : 'disabled'}>
            ${svgIcon('restart')} ${i18n.t('reroll_relic').replace('{n}', String(RELIC_REROLL_SHARDS))}
          </button>
          ${freeRerollBtn}
        </div>`
      : '';

    this.backdrop.innerHTML = `
      <div class="arcade-modal-shell rm-perk-modal-shell">
        <div class="rm-title-ribbon-wrap">
          <img src="${UI_ICONS.titleRibbon}" class="rm-title-ribbon-bg" alt="" />
          <div class="rm-title-ribbon-txt">${title}</div>
        </div>
        <div class="rm-perk-sub">${i18n.t('perk_draft_subtitle')}</div>
        <div class="rm-scroll-area"><div class="rm-perk-grid">${cardsHtml}</div></div>
        ${rerollHtml}
      </div>
    `;

    this.backdrop.querySelectorAll('[data-perk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.perk as ArtifactId;
        this.hide();
        opts.onSelect(id);
      });
    });

    this.backdrop.querySelector('[data-act="reroll"]')?.addEventListener('click', () => {
      if (!opts.onReroll) return;
      const nextChoices = opts.onReroll();
      if (nextChoices && nextChoices.length > 0) {
        this.renderDraft({
          ...opts,
          choices: nextChoices,
          shards: Math.max(0, (opts.shards ?? 0) - RELIC_REROLL_SHARDS),
        });
      }
    });

    const freeRerollEl = this.backdrop.querySelector<HTMLButtonElement>('[data-act="reroll-ad"]');
    freeRerollEl?.addEventListener('click', async () => {
      if (!opts.onFreeRerollAd || freeRerollEl.disabled) return;
      freeRerollEl.disabled = true;
      const nextChoices = await opts.onFreeRerollAd();
      if (!this.isOpen) return;
      if (nextChoices && nextChoices.length > 0) {
        this.renderDraft({
          ...opts,
          choices: nextChoices,
          freeRerollAdUsed: true,
        });
      } else {
        freeRerollEl.disabled = false;
      }
    });
  }

  hide(): void {
    this.isOpen = false;
    this.backdrop.style.display = 'none';
  }
}
