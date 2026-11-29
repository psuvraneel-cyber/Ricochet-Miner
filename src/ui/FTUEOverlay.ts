import { PHYSICS_CONFIG } from '../config/gameConfig';
import type { ViewportLayout } from '../core/ViewportManager';
import { i18n } from '../i18n/translations';

const RETICLE_SVG = `<svg viewBox="0 0 36 36" width="34" height="34" fill="none"><circle cx="18" cy="18" r="11" stroke="#fde047" stroke-width="2.5" stroke-dasharray="4 3"/><circle cx="18" cy="18" r="4" fill="#fbbf24" stroke="#181210" stroke-width="2"/><path d="M18 3v6M18 27v6M3 18h6M27 18h6" stroke="#fde047" stroke-width="2.5" stroke-linecap="round"/></svg>`;

// Fingertip pointing UP at the target (tip at top-centre of the glyph)
const FINGER_SVG = `<svg viewBox="0 0 36 36" width="40" height="40" fill="none"><path d="M15 6a3 3 0 0 1 6 0v11l5.5 1.6a3 3 0 0 1 2.1 3.4L27.4 30a3 3 0 0 1-3 2.5H15.8a3 3 0 0 1-2.5-1.3l-5-7.4a2.4 2.4 0 0 1 3.6-3.1L15 23V6z" fill="#fffbeb" stroke="#1a1310" stroke-width="2.2" stroke-linejoin="round"/></svg>`;

// Upward pull arrow for the opt-in slingshot mode (drag UP = launch DOWN)
const PULL_UP_SVG = `<svg viewBox="0 0 36 36" width="38" height="38" fill="none"><path d="M18 30V14m0 0l-5 5m5-5l5 5" stroke="#fde047" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18" cy="8" r="5" fill="#fbbf24" stroke="#1a1310" stroke-width="2.5"/></svg>`;

/** World-space centre of the guaranteed Run-1 TNT (ShaftGenerator.spawnFtueRow: row 5, col 4). */
export const FTUE_TARGET_WORLD = {
  x: 4 * PHYSICS_CONFIG.TILE_SIZE + PHYSICS_CONFIG.TILE_SIZE * 0.5,
  y: 5 * PHYSICS_CONFIG.TILE_SIZE + PHYSICS_CONFIG.TILE_SIZE * 0.5,
};

export class FTUEOverlay {
  private el: HTMLDivElement;
  private pillEl: HTMLElement;
  private markerEl: HTMLDivElement;
  private aimMode: 'direct' | 'slingshot' = 'direct';
  private touch = false;
  private visible = false;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'rm-ftue';
    this.el.innerHTML = `
      <div class="rm-pill rm-ftue-pill" style="border-color:#fde047;color:#fde047;"></div>
    `;
    root.appendChild(this.el);
    this.pillEl = this.el.querySelector('.rm-ftue-pill')!;

    // Pulsing marker that sits ON the Run-1 TNT so "what to do" needs no reading
    this.markerEl = document.createElement('div');
    this.markerEl.className = 'rm-ftue-marker';
    this.markerEl.innerHTML = `<div class="rm-ftue-ring"></div><div class="rm-ftue-glyph"></div>`;
    root.appendChild(this.markerEl);
    this.refreshText();
  }

  setAimMode(mode: 'direct' | 'slingshot'): void {
    this.aimMode = mode;
    this.refreshText();
  }

  setTouchInput(touch: boolean): void {
    this.touch = touch;
    this.refreshText();
  }

  updateLayout(layout: ViewportLayout): void {
    const tx = layout.shaftX + FTUE_TARGET_WORLD.x * layout.scale;
    const ty = layout.topOffsetPx + FTUE_TARGET_WORLD.y * layout.scale;
    // Pill floats in the empty Row 2-3 corridor between the turret and the first block row
    const pillWorldY = 150;
    this.el.style.top = `${Math.round(layout.topOffsetPx + pillWorldY * layout.scale)}px`;
    this.markerEl.style.left = `${Math.round(tx)}px`;
    this.markerEl.style.top = `${Math.round(ty)}px`;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.el.style.display = visible ? 'block' : 'none';
    this.markerEl.style.display = visible ? 'block' : 'none';
  }

  isVisible(): boolean {
    return this.visible;
  }

  refreshText(): void {
    const glyph = this.markerEl.querySelector('.rm-ftue-glyph') as HTMLElement;
    if (this.aimMode === 'slingshot') {
      // Slingshot: pull back UP to launch down; the marker still shows the target
      glyph.className = 'rm-ftue-glyph rm-ftue-glyph-pull';
      glyph.innerHTML = PULL_UP_SVG;
      this.pillEl.textContent = i18n.t('drag_to_shoot');
    } else if (this.touch) {
      glyph.className = 'rm-ftue-glyph rm-ftue-glyph-tap';
      glyph.innerHTML = FINGER_SVG;
      this.pillEl.textContent = i18n.t('tap_the_tnt');
    } else {
      glyph.className = 'rm-ftue-glyph rm-ftue-glyph-click';
      glyph.innerHTML = RETICLE_SVG;
      this.pillEl.textContent = i18n.t('click_the_tnt');
    }
  }
}
