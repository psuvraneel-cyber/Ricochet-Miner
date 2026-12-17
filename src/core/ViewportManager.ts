import { PHYSICS_CONFIG } from '../config/gameConfig';

export interface ViewportLayout {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  scale: number;
  shaftX: number;
  shaftWidthPx: number;
  topOffsetPx: number;
  isPortrait: boolean;
}

const TIMBER_BEAM_WORLD_W = 24;
export const MAX_CANVAS_DPR = 2;

export class ViewportManager {
  private canvas: HTMLCanvasElement;
  private layout: ViewportLayout;
  private onResizeCb: ((layout: ViewportLayout) => void) | null = null;
  /** Density cap set by AdaptiveResolution (never above MAX_CANVAS_DPR). */
  private dprCap: number = MAX_CANVAS_DPR;
  private customTopSafeOffsetPx: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.layout = this.computeLayout();
    this.applyCanvasSize();
    window.addEventListener('resize', this.handleResize);
  }

  onResize(cb: (layout: ViewportLayout) => void): void {
    this.onResizeCb = cb;
  }

  getLayout(): ViewportLayout {
    return this.layout;
  }

  /** Ensure portrait world origin clears the live dynamic HUD stack without covering the turret. */
  setTopSafeOffset(px: number): void {
    const clean = Math.max(0, Math.round(px));
    if (this.customTopSafeOffsetPx === clean) return;
    this.customTopSafeOffsetPx = clean;
    this.handleResize();
  }

  /** Lower (or restore) the backing-store density cap and resize the canvas if it changes. */
  setDprCap(cap: number): void {
    const next = Math.min(MAX_CANVAS_DPR, Math.max(1, cap));
    if (next === this.dprCap) return;
    this.dprCap = next;
    this.handleResize();
  }

  private handleResize = (): void => {
    this.layout = this.computeLayout();
    this.applyCanvasSize();
    this.onResizeCb?.(this.layout);
  };

  private computeLayout(): ViewportLayout {
    const parent = this.canvas.parentElement;
    const rawW = parent && parent.clientWidth > 0 ? parent.clientWidth : window.innerWidth;
    const rawH = parent && parent.clientHeight > 0 ? parent.clientHeight : window.innerHeight;
    const cssWidth = Math.max(320, rawW);
    const cssHeight = Math.max(360, rawH);
    // Cap at 2x: a 3x full-screen backbuffer on a 390x844 phone is 11.3 MB and ~3x the raster
    // cost (measured 14-18 fps vs 48-54 fps at 1.5x under identical load), with no visible gain.
    const dpr = Math.min(MAX_CANVAS_DPR, this.dprCap, Math.max(1, window.devicePixelRatio || 1));
    const isPortrait = cssHeight > cssWidth * 1.05;

    // Reserve room for left/right timber beams (24px world each) so lanterns & beams never clip
    const totalWorldW = PHYSICS_CONFIG.SHAFT_WIDTH + TIMBER_BEAM_WORLD_W * 2;
    const widthRatio = cssWidth < 1100 ? 0.44 : 0.48;
    const scale = isPortrait
      ? cssWidth / totalWorldW
      : Math.min(cssWidth * widthRatio, 560) / PHYSICS_CONFIG.SHAFT_WIDTH;
    const shaftWidthPx = PHYSICS_CONFIG.SHAFT_WIDTH * scale;
    const shaftX = (cssWidth - shaftWidthPx) * 0.5;
    // Offset playable world cleanly below top HUD bar on vertical/portrait phones so the drill turret stays 100% visible
    const basePortraitOffset = Math.round(Math.min(106, Math.max(86, cssHeight * 0.105)));
    const topOffsetPx = isPortrait
      ? Math.max(basePortraitOffset, Math.min(180, this.customTopSafeOffsetPx ?? basePortraitOffset))
      : 0;

    return {
      cssWidth,
      cssHeight,
      dpr,
      scale,
      shaftX,
      shaftWidthPx,
      topOffsetPx,
      isPortrait,
    };
  }

  private applyCanvasSize(): void {
    const { cssWidth, cssHeight, dpr, shaftX, shaftWidthPx, topOffsetPx } = this.layout;
    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;
    if (typeof document !== 'undefined') {
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--rm-shaft-x', `${Math.round(shaftX)}px`);
      rootStyle.setProperty('--rm-shaft-w', `${Math.round(shaftWidthPx)}px`);
      rootStyle.setProperty('--rm-top-offset', `${Math.round(topOffsetPx)}px`);
    }
  }

  clientToWorld(clientX: number, clientY: number, cameraY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const { shaftX, scale, topOffsetPx } = this.layout;
    return {
      x: (cssX - shaftX) / scale,
      y: (cssY - topOffsetPx) / scale + cameraY,
    };
  }

  destroy(): void {
    window.removeEventListener('resize', this.handleResize);
  }
}
