import { PHYSICS_CONFIG } from '../config/gameConfig';
import type { ViewportLayout } from '../core/ViewportManager';
import { i18n } from '../i18n/translations';

const SVG_NS = 'http://www.w3.org/2000/svg';

type SvgChild = [tag: string, attrs: Record<string, string>];

/** Builds an inline SVG icon from static shape data with DOM APIs (no HTML string parsing). */
function buildSvg(size: number, children: SvgChild[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  for (const [tag, attrs] of children) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

const RETICLE_SHAPES: SvgChild[] = [
  ['circle', { cx: '18', cy: '18', r: '11', stroke: '#fde047', 'stroke-width': '2.5', 'stroke-dasharray': '4 3' }],
  ['circle', { cx: '18', cy: '18', r: '4', fill: '#fbbf24', stroke: '#181210', 'stroke-width': '2' }],
  ['path', { d: 'M18 3v6M18 27v6M3 18h6M27 18h6', stroke: '#fde047', 'stroke-width': '2.5', 'stroke-linecap': 'round' }],
];

// Fingertip pointing UP at the target (tip at top-centre of the glyph)
const FINGER_SHAPES: SvgChild[] = [
  [
    'path',
    {
      d: 'M15 6a3 3 0 0 1 6 0v11l5.5 1.6a3 3 0 0 1 2.1 3.4L27.4 30a3 3 0 0 1-3 2.5H15.8a3 3 0 0 1-2.5-1.3l-5-7.4a2.4 2.4 0 0 1 3.6-3.1L15 23V6z',
      fill: '#fffbeb',
      stroke: '#1a1310',
      'stroke-width': '2.2',
      'stroke-linejoin': 'round',
    },
  ],
];

// Upward pull arrow for the opt-in slingshot mode (drag UP = launch DOWN)
const PULL_UP_SHAPES: SvgChild[] = [
  ['path', { d: 'M18 30V14m0 0l-5 5m5-5l5 5', stroke: '#fde047', 'stroke-width': '3.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
  ['circle', { cx: '18', cy: '8', r: '5', fill: '#fbbf24', stroke: '#1a1310', 'stroke-width': '2.5' }],
];

/** World-space centre of the guaranteed Run-1 TNT (ShaftGenerator.spawnFtueRow: row 5, col 4). */
export const FTUE_TARGET_WORLD = {
  x: 4 * PHYSICS_CONFIG.TILE_SIZE + PHYSICS_CONFIG.TILE_SIZE * 0.5,
  y: 5 * PHYSICS_CONFIG.TILE_SIZE + PHYSICS_CONFIG.TILE_SIZE * 0.5,
};

export class FTUEOverlay {
  private el: HTMLDivElement;
  private pillEl: HTMLDivElement;
  private markerEl: HTMLDivElement;
  private glyphEl: HTMLDivElement;
  private glyphs: Record<'pull' | 'tap' | 'click', SVGSVGElement>;
  private aimMode: 'direct' | 'slingshot' = 'direct';
  private touch = false;
  private visible = false;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'rm-ftue';
    this.pillEl = document.createElement('div');
    this.pillEl.className = 'rm-pill rm-ftue-pill';
    this.pillEl.style.borderColor = '#fde047';
    this.pillEl.style.color = '#fde047';
    this.el.appendChild(this.pillEl);
    root.appendChild(this.el);

    // Pulsing marker that sits ON the Run-1 TNT so "what to do" needs no reading
    this.markerEl = document.createElement('div');
    this.markerEl.className = 'rm-ftue-marker';
    const ring = document.createElement('div');
    ring.className = 'rm-ftue-ring';
    this.glyphEl = document.createElement('div');
    this.glyphEl.className = 'rm-ftue-glyph';
    this.markerEl.append(ring, this.glyphEl);
    root.appendChild(this.markerEl);

    this.glyphs = {
      pull: buildSvg(38, PULL_UP_SHAPES),
      tap: buildSvg(40, FINGER_SHAPES),
      click: buildSvg(34, RETICLE_SHAPES),
    };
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
    let variant: 'pull' | 'tap' | 'click';
    if (this.aimMode === 'slingshot') {
      // Slingshot: pull back UP to launch down; the marker still shows the target
      variant = 'pull';
      this.pillEl.textContent = i18n.t('drag_to_shoot');
    } else if (this.touch) {
      variant = 'tap';
      this.pillEl.textContent = i18n.t('tap_the_tnt');
    } else {
      variant = 'click';
      this.pillEl.textContent = i18n.t('click_the_tnt');
    }
    this.glyphEl.className = `rm-ftue-glyph rm-ftue-glyph-${variant}`;
    this.glyphEl.replaceChildren(this.glyphs[variant]);
  }
}
