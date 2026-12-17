import type { MusicVolumeLevel } from '../audio/AudioEngine';
import { i18n, type SupportedLocale } from '../i18n/translations';
import { openExternalUrl } from '../native/AndroidBridge';
import type { SaveData } from '../sdk/SaveManager';
import { svgIcon } from './icons';
import { UI_SETTINGS_FRAME_URL } from './uiAssets';

const LOCALES: Array<{ code: SupportedLocale; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' },
  { code: 'es', label: 'Español' },
  { code: 'pt', label: 'Português' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
];

export interface SettingsCallbacks {
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onSetMusicVolume: (level: MusicVolumeLevel) => void;
  onToggleAimMode: () => void;
  onToggleScreenShake?: () => void;
  onToggleReducedMotion?: () => void;
  onToggleHaptics?: () => void;
  onRestorePurchases?: () => Promise<void>;
  cloudSave?: {
    configured: boolean;
    signedIn: boolean;
    playerName?: string;
    onSyncOrSignIn: () => Promise<void>;
  };
  onShowPrivacyOptions?: () => void;
  hasPrivacyOptions?: boolean;
  onSelectLocale: (locale: SupportedLocale) => void;
  onConfirmReset: () => void;
  onClose: () => void;
}

export class SettingsModal {
  private backdrop: HTMLElement;
  private confirmingReset = false;
  private lastClose: (() => void) | null = null;

  constructor(root: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'rm-modal-backdrop';
    this.backdrop.style.display = 'none';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.hide();
        this.lastClose?.();
      }
    });
    root.appendChild(this.backdrop);
  }

  open(save: SaveData, locale: SupportedLocale, callbacks: SettingsCallbacks): void {
    this.confirmingReset = false;
    this.lastClose = callbacks.onClose;
    this.render(save, locale, callbacks);
    this.backdrop.style.display = 'flex';
  }

  render(save: SaveData, locale: SupportedLocale, callbacks: SettingsCallbacks): void {
    this.lastClose = callbacks.onClose;
    if (this.confirmingReset) {
      this.backdrop.innerHTML = `
        <div class="rm-settings-shell" style="background-image:url('${UI_SETTINGS_FRAME_URL}');">
          <div class="rm-settings-title" style="color:#fca5a5;">${i18n.t('reset_progress')}</div>
          <button type="button" class="rm-settings-close-hit" data-set="cancel-reset" aria-label="Close"></button>
          <div class="rm-settings-body" style="justify-content:center;gap:14px;">
            <p style="margin:0;text-align:center;color:#fef3c7;font-size:14px;line-height:1.45;font-weight:700;">
              ${i18n.t('reset_confirm_desc')}
            </p>
            <div style="display:flex;gap:10px;">
              <button class="rm-btn rm-btn-primary" style="flex:1;" data-set="cancel-reset">${i18n.t('cancel_btn')}</button>
              <button class="rm-btn rm-btn-crimson" style="flex:1;" data-set="confirm-reset">${i18n.t('confirm_reset_btn')}</button>
            </div>
          </div>
        </div>
      `;
      this.backdrop.querySelectorAll('[data-set="cancel-reset"]').forEach((el) => {
        el.addEventListener('click', () => {
          this.confirmingReset = false;
          this.render(save, locale, callbacks);
        });
      });
      this.backdrop.querySelector('[data-set="confirm-reset"]')?.addEventListener('click', () => {
        this.hide();
        callbacks.onConfirmReset();
      });
      return;
    }

    const langOpts = LOCALES.map(
      (l) => `<option value="${l.code}" ${l.code === locale ? 'selected' : ''}>${l.label}</option>`
    ).join('');
    const musicVol: MusicVolumeLevel =
      save.settings.musicVolume ?? (save.settings.musicMuted ? 'off' : 'high');
    const screenShakeOn = save.settings.screenShake !== false;
    const reducedMotionOn = Boolean(save.settings.reducedMotion);
    const hapticsOn = save.settings.haptics !== false;

    const hapticsRowHtml = callbacks.onToggleHaptics
      ? `<button type="button" class="rm-set-card" data-set="haptics">
          <span class="rm-set-lbl">${svgIcon('pickaxe')} ${i18n.t('haptics_label')}</span>
          <span class="rm-set-pill ${hapticsOn ? 'on' : 'off'}">${hapticsOn ? i18n.t('vol_on') : i18n.t('vol_off')}</span>
        </button>`
      : '';

    const privacyRowHtml =
      callbacks.hasPrivacyOptions && callbacks.onShowPrivacyOptions
        ? `<button type="button" class="rm-set-card" data-set="privacy">
            <span class="rm-set-lbl">${svgIcon('globe')} ${i18n.t('privacy_ads_btn')}</span>
            <span class="rm-set-pill blue">›</span>
          </button>`
        : '';

    const restoreRowHtml = callbacks.onRestorePurchases
      ? `<button type="button" class="rm-set-card" data-set="restore-iap">
          <span class="rm-set-lbl">${svgIcon('trophy')} ${i18n.t('restore_purchases_btn')}</span>
          <span class="rm-set-pill ${save.adsRemoved ? 'on' : 'gold'}">${save.adsRemoved ? '✓' : '›'}</span>
        </button>`
      : '';

    const cloudSaveRowHtml = callbacks.cloudSave
      ? `<button type="button" class="rm-set-card" data-set="cloud-sync">
          <span class="rm-set-lbl">${svgIcon('globe')} ${i18n.t('cloud_save_label')}</span>
          <span class="rm-set-pill ${callbacks.cloudSave.signedIn ? 'on' : callbacks.cloudSave.configured ? 'blue' : 'off'}" style="font-size:10px;padding:3px 8px;">
            ${
              callbacks.cloudSave.signedIn
                ? `✓ ${callbacks.cloudSave.playerName || i18n.t('cloud_synced_status')}`
                : callbacks.cloudSave.configured
                ? i18n.t('cloud_sign_in')
                : i18n.t('cloud_local_status')
            }
          </span>
        </button>`
      : '';

    const legalRowsHtml =
      typeof __PLATFORM__ !== 'undefined' && __PLATFORM__ === 'android'
        ? `<div class="rm-set-legal-row">
            <button type="button" class="rm-set-legal-btn" data-set="privacy-policy">
              ${svgIcon('globe')} <span>${i18n.t('privacy_policy_btn')}</span>
            </button>
            <button type="button" class="rm-set-legal-btn" data-set="terms">
              ${svgIcon('questClipboard')} <span>${i18n.t('terms_btn')}</span>
            </button>
            <a class="rm-set-legal-btn" href="mailto:psuvraneel@gmail.com?subject=Ricochet%20Miner%20Support" data-set="support">
              ${svgIcon('pickaxe')} <span>${i18n.t('support_btn')}</span>
            </a>
          </div>`
        : '';

    this.backdrop.innerHTML = `
      <div class="rm-settings-shell" style="background-image:url('${UI_SETTINGS_FRAME_URL}');">
        <div class="rm-settings-title">${i18n.t('settings')}</div>
        <button type="button" class="rm-settings-close-hit" data-set="close" aria-label="Close"></button>

        <div class="rm-settings-body">
          <button type="button" class="rm-set-card" data-set="sfx">
            <span class="rm-set-lbl">${svgIcon(save.settings.sfxMuted ? 'soundOff' : 'soundOn')} ${i18n.t('sfx_label')}</span>
            <span class="rm-set-pill ${save.settings.sfxMuted ? 'off' : 'on'}">${save.settings.sfxMuted ? i18n.t('vol_off') : i18n.t('vol_on')}</span>
          </button>

          <div class="rm-set-card" style="cursor:default;" role="group" aria-label="${i18n.t('music_label')}">
            <span class="rm-set-lbl" style="cursor:pointer;" data-set="music">${svgIcon(musicVol === 'off' ? 'soundOff' : 'soundOn')} ${i18n.t('music_label')}</span>
            <span class="rm-set-seg">
              <button type="button" class="rm-set-seg-btn ${musicVol === 'off' ? 'active-off' : ''}" data-set="music-vol" data-vol="off">${i18n.t('vol_off')}</button>
              <button type="button" class="rm-set-seg-btn ${musicVol === 'low' ? 'active-low' : ''}" data-set="music-vol" data-vol="low">${i18n.t('vol_low')}</button>
              <button type="button" class="rm-set-seg-btn ${musicVol === 'high' ? 'active-high' : ''}" data-set="music-vol" data-vol="high">${i18n.t('vol_high')}</button>
            </span>
          </div>

          <button type="button" class="rm-set-card" data-set="aim">
            <span class="rm-set-lbl">${svgIcon('orb')} ${i18n.t('aim_mode_label')}</span>
            <span class="rm-set-pill gold">‹ ${save.settings.aimMode === 'slingshot' ? i18n.t('aim_slingshot') : i18n.t('aim_direct')} ›</span>
          </button>

          <button type="button" class="rm-set-card" data-set="shake">
            <span class="rm-set-lbl">${svgIcon('blast')} ${i18n.t('screen_shake')}</span>
            <span class="rm-set-pill ${screenShakeOn ? 'on' : 'off'}">${screenShakeOn ? i18n.t('vol_on') : i18n.t('vol_off')}</span>
          </button>

          <button type="button" class="rm-set-card" data-set="motion">
            <span class="rm-set-lbl">${svgIcon('fastForward')} ${i18n.t('reduced_motion')}</span>
            <span class="rm-set-pill ${reducedMotionOn ? 'gold' : 'off'}">${reducedMotionOn ? i18n.t('vol_on') : i18n.t('vol_off')}</span>
          </button>

          ${hapticsRowHtml}

          <label class="rm-set-card" style="cursor:default;">
            <span class="rm-set-lbl">${svgIcon('globe')} ${i18n.t('language_label')}</span>
            <select data-set="lang" style="background:#181210;color:#fde68a;border:1.5px solid #c98a36;border-radius:999px;padding:3px 10px;font-weight:900;font-size:11.5px;min-height:30px;">
              ${langOpts}
            </select>
          </label>

          ${cloudSaveRowHtml}
          ${restoreRowHtml}
          ${privacyRowHtml}
          ${legalRowsHtml}

          <div class="rm-stat-plaque" style="align-items:flex-start;padding:7px 9px;border-color:#5c3d28;flex-shrink:0;">
            <div style="font-size:10px;font-weight:900;color:#fbbf24;text-transform:uppercase;">${i18n.t('controls_title')}</div>
            <div style="font-size:10.5px;color:#cbd5e1;line-height:1.35;font-weight:700;">${i18n.t('controls_desc')}</div>
          </div>

          <button type="button" class="rm-btn rm-btn-crimson" data-set="reset" style="min-height:42px;margin-top:2px;flex-shrink:0;">
            ${i18n.t('reset_progress')}
          </button>
        </div>
      </div>
    `;

    this.backdrop.querySelector('[data-set="close"]')?.addEventListener('click', () => {
      this.hide();
      callbacks.onClose();
    });
    this.backdrop.querySelector('[data-set="sfx"]')?.addEventListener('click', () => {
      callbacks.onToggleSfx();
      this.render(save, locale, callbacks);
    });
    this.backdrop.querySelector('[data-set="music"]')?.addEventListener('click', () => {
      callbacks.onToggleMusic();
      this.render(save, locale, callbacks);
    });
    this.backdrop.querySelectorAll('[data-set="music-vol"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vol = (btn as HTMLElement).dataset.vol as MusicVolumeLevel;
        callbacks.onSetMusicVolume(vol);
        this.render(save, locale, callbacks);
      });
    });
    this.backdrop.querySelector('[data-set="aim"]')?.addEventListener('click', () => {
      callbacks.onToggleAimMode();
      this.render(save, locale, callbacks);
    });
    this.backdrop.querySelector('[data-set="shake"]')?.addEventListener('click', () => {
      callbacks.onToggleScreenShake?.();
      this.render(save, locale, callbacks);
    });
    this.backdrop.querySelector('[data-set="motion"]')?.addEventListener('click', () => {
      callbacks.onToggleReducedMotion?.();
      this.render(save, locale, callbacks);
    });
    this.backdrop.querySelector('[data-set="haptics"]')?.addEventListener('click', () => {
      callbacks.onToggleHaptics?.();
      this.render(save, locale, callbacks);
    });
    this.backdrop.querySelector('[data-set="privacy"]')?.addEventListener('click', () => {
      callbacks.onShowPrivacyOptions?.();
    });
    this.backdrop.querySelector('[data-set="restore-iap"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement | null;
      if (btn) btn.disabled = true;
      try {
        await callbacks.onRestorePurchases?.();
      } finally {
        if (btn && btn.isConnected) {
          btn.disabled = false;
          this.render(save, locale, callbacks);
        }
      }
    });
    this.backdrop.querySelector('[data-set="cloud-sync"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement | null;
      if (btn) btn.disabled = true;
      try {
        await callbacks.cloudSave?.onSyncOrSignIn();
      } finally {
        if (btn && btn.isConnected) {
          btn.disabled = false;
          this.render(save, locale, callbacks);
        }
      }
    });
    if (typeof __PLATFORM__ !== 'undefined' && __PLATFORM__ === 'android') {
      this.backdrop.querySelector('[data-set="privacy-policy"]')?.addEventListener('click', () => {
        void openExternalUrl('https://psuvraneel-cyber.github.io/ricochet-miner/privacy.html');
      });
      this.backdrop.querySelector('[data-set="terms"]')?.addEventListener('click', () => {
        void openExternalUrl('https://psuvraneel-cyber.github.io/ricochet-miner/terms.html');
      });
    }
    this.backdrop.querySelector('[data-set="lang"]')?.addEventListener('change', (e) => {
      const next = (e.target as HTMLSelectElement).value as SupportedLocale;
      callbacks.onSelectLocale(next);
      this.render(save, next, callbacks);
    });
    this.backdrop.querySelector('[data-set="reset"]')?.addEventListener('click', () => {
      this.confirmingReset = true;
      this.render(save, locale, callbacks);
    });
  }

  hide(): void {
    this.backdrop.style.display = 'none';
  }
}
