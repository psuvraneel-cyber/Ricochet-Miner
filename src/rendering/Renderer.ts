import {
  BIOMES,
  PHYSICS_CONFIG,
  getMuzzlePosition,
  type BiomeSpec,
  type SkinSpec,
} from '../config/gameConfig';
import type { AimFeedback } from '../core/InputManager';
import type { ViewportLayout } from '../core/ViewportManager';
import { formatCompact } from '../utils/format';
import { BiomeTheme } from '../world/BiomeTheme';
import type { BlockEntity, CoinDrop, CompanionDroneState, Orb } from '../world/Entities';
import type { FloatingTextPool } from './FloatingTextPool';
import type { JuiceSystem } from './JuiceSystem';
import type { ParticlePool } from './ParticlePool';
import { SpriteAtlas, sharedSpriteAtlas } from './SpriteAtlas';

export interface RenderSceneState {
  /** 0..1 visual blade power (drives trail length, width, brightness and glow). */
  bladePower?: number;
  cameraY: number;
  baseDepthMeters: number;
  launcherX: number;
  launcherY: number;
  aimAngleRad: number | null;
  isAimingState?: boolean;
  loadedOrbRadius?: number;
  loadedOrbCount?: number;
  turretRecoil?: number;
  heavyTurret?: boolean;
  overclockTimer?: number;
  frenzyActive?: boolean;
  effectiveOrbDamage?: number;
  cleaveRatio?: number;
  tntBlastRadiusPx?: number;
  passedRingIds?: number[];
  magPulseShockwaves?: Array<{ x: number; y: number; radius: number; maxRadius: number; alpha: number }>;
  lightningArcs?: Array<{ x1: number; y1: number; x2: number; y2: number; alpha: number }>;
  drone?: CompanionDroneState | null;
  activeWeakPointCoreIndex?: number | null;
  bossPhase2?: boolean;
  trajectoryDots: Array<{ x: number; y: number }>;
  trajectoryImpact: { x: number; y: number } | null;
  trajectorySecondImpact?: { x: number; y: number } | null;
  targetedBlockId?: number | null;
  secondTargetedBlockId?: number | null;
  trajectoryBounceIdx?: number;
  firstBounceIsWall?: boolean;
  predictedBlastIds?: number[];
  bankShotLabel?: string;
  blastLabel?: string;
  /** Bullseye Crystal (aim bonus target) and whether it can still pay out this launch. */
  bullseyeId?: number | null;
  bullseyeActive?: boolean;
  aimFeedback?: AimFeedback | null;
  orbs: readonly Orb[];
  entities: readonly BlockEntity[];
  coins: readonly CoinDrop[];
  skin: SkinSpec;
  particles: ParticlePool;
  floatingText: FloatingTextPool;
  juice: JuiceSystem;
  timeS: number;
  /** Fixed-timestep render interpolation factor [0..1]. */
  alpha?: number;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private atlas: SpriteAtlas = sharedSpriteAtlas;
  private lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  private currentScale = 1;
  private vignetteCacheKey = '';
  private vignetteCanvas: HTMLCanvasElement | null = null;
  private readonly trailPtsX = new Float64Array(32);
  private readonly trailPtsY = new Float64Array(32);
  private readonly trailLeftX = new Float64Array(32);
  private readonly trailLeftY = new Float64Array(32);
  private readonly trailRightX = new Float64Array(32);
  private readonly trailRightY = new Float64Array(32);

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;
  }

  async preloadAssets(): Promise<void> {
    await this.atlas.loadAll();
  }

  getLogoEmblemUrl(): string {
    return this.atlas.getLogoEmblemUrl();
  }

  prefetchForBiome(biomeIndex: number, skinId?: string): void {
    this.atlas.prefetchForBiome(biomeIndex, skinId);
  }

  render(layout: ViewportLayout, scene: RenderSceneState): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) * 0.001));
    this.lastFrameMs = nowMs;

    const ctx = this.ctx;
    const { cssWidth, cssHeight, dpr, scale, shaftX, topOffsetPx } = layout;
    this.currentScale = scale;
    const snapCamY = Math.round(scene.cameraY * scale) / scale;
    const viewDepth =
      scene.baseDepthMeters +
      (snapCamY / PHYSICS_CONFIG.TILE_SIZE) * PHYSICS_CONFIG.METERS_PER_ROW;
    const biome = BiomeTheme.getBiomeAtDepth(viewDepth);

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = layout.isPortrait && dpr > 1.25 ? 'low' : 'high';

    // 1. Subterranean Desktop Flanks (env_rock_flank.webp tiled seamlessly at 0.65x parallax)
    this.renderRockFlanks(
      ctx,
      cssWidth,
      cssHeight,
      shaftX,
      layout.shaftWidthPx,
      snapCamY,
      scene.baseDepthMeters,
      scale,
      biome,
      layout.isPortrait,
      topOffsetPx,
      scene.timeS
    );

    // 2. Shaft World Transform (supports top HUD clearance & micro zoom-punch)
    const shake = scene.juice.getShakeOffset();
    const zoom = scene.juice.getZoomScale();
    const beamWidthPx = 26 * scale;
    const viewWorldTop = snapCamY - topOffsetPx / scale;
    const viewWorldH = cssHeight / scale + topOffsetPx / scale;

    ctx.save();
    ctx.beginPath();
    ctx.rect(shaftX - beamWidthPx, 0, layout.shaftWidthPx + beamWidthPx * 2, cssHeight);
    ctx.clip();

    if (zoom !== 1) {
      const zcx = shaftX + layout.shaftWidthPx * 0.5;
      const zcy = topOffsetPx + (cssHeight - topOffsetPx) * 0.42;
      ctx.translate(zcx, zcy);
      ctx.scale(zoom, zoom);
      ctx.translate(-zcx, -zcy);
    }

    ctx.translate(shaftX + shake.x * scale, topOffsetPx + shake.y * scale);
    ctx.scale(scale, scale);
    ctx.translate(0, -snapCamY);

    // Inner shaft depth, smooth biome blend, parallax strata & volumetric sunbeams
    this.renderShaftInterior(
      ctx,
      viewWorldTop,
      viewWorldH,
      scene.baseDepthMeters,
      biome,
      scene.timeS,
      Boolean(scene.frenzyActive)
    );

    const minVisibleY = viewWorldTop - 90;
    const maxVisibleY = snapCamY + cssHeight / scale + 90;

    // Subtle warp portal trajectories when entry/exit are near viewport
    this.renderPortalLinks(ctx, scene.entities, minVisibleY, maxVisibleY, scene.timeS);

    // Entities (WebP sprites + dynamic effects)
    for (let i = 0; i < scene.entities.length; i++) {
      const block = scene.entities[i];
      if (!block.alive) continue;
      if (block.y + block.height < minVisibleY || block.y > maxVisibleY) continue;
      this.renderEntity(
        ctx,
        block,
        biome,
        scene.timeS,
        rawDt,
        scene.activeWeakPointCoreIndex ?? null,
        Boolean(scene.bossPhase2)
      );
    }

    // Boss Gate Barrier Energy Tethers linking live cores
    this.renderBossBarrierTethers(ctx, scene.entities, minVisibleY, maxVisibleY, scene.timeS, Boolean(scene.bossPhase2));

    this.renderAmbientGlints(ctx, scene.entities, minVisibleY, maxVisibleY, scene.timeS);

    if (scene.bullseyeId != null) {
      const locked =
        scene.aimAngleRad !== null &&
        (scene.targetedBlockId === scene.bullseyeId ||
          (scene.targetedBlockId == null && scene.secondTargetedBlockId === scene.bullseyeId));
      this.renderBullseye(ctx, scene.entities, scene.bullseyeId, Boolean(scene.bullseyeActive), locked, scene.timeS);
    }

    // Pulsing tactical aim highlights: primary/secondary impact, cleave/1-hit, TNT blast preview & threaded rings
    if (
      scene.aimAngleRad !== null &&
      (scene.targetedBlockId ||
        scene.secondTargetedBlockId ||
        (scene.passedRingIds && scene.passedRingIds.length > 0) ||
        (scene.predictedBlastIds && scene.predictedBlastIds.length > 0))
    ) {
      this.renderTargetHighlights(
        ctx,
        scene.entities,
        scene.targetedBlockId ?? null,
        scene.secondTargetedBlockId ?? null,
        scene.passedRingIds ?? [],
        scene.predictedBlastIds ?? [],
        scene.effectiveOrbDamage ?? 0,
        scene.cleaveRatio ?? PHYSICS_CONFIG.CLEAVE_RATIO,
        scene.tntBlastRadiusPx ?? 150,
        scene.blastLabel ?? '×{n} BLAST!',
        scene.timeS
      );
    }

    // Golden Aim Trajectory & 2nd-Bounce Bank Preview
    if (scene.aimAngleRad !== null && scene.trajectoryDots.length > 0) {
      this.renderTrajectory(
        ctx,
        scene.trajectoryDots,
        scene.trajectoryImpact,
        scene.trajectorySecondImpact ?? null,
        scene.trajectoryBounceIdx ?? scene.trajectoryDots.length,
        Boolean(scene.firstBounceIsWall),
        scene.bankShotLabel ?? 'BANK +25%',
        scene.timeS
      );
    }

    // Ceiling Steel Girder, Rotating Drill Turret & Loaded Blade Preview
    this.renderLauncher(
      ctx,
      scene.launcherX,
      scene.launcherY,
      scene.aimAngleRad,
      scene.turretRecoil ?? 0,
      Boolean(scene.isAimingState),
      scene.skin,
      scene.loadedOrbRadius ?? 14,
      scene.loadedOrbCount ?? 1,
      Boolean(scene.heavyTurret),
      scene.timeS
    );

    if (scene.aimFeedback) {
      this.renderAimFeedback(ctx, scene.aimFeedback, scene.timeS);
    }

    // Companion Auto-Drill Drone
    if (scene.drone && scene.drone.active) {
      this.renderDrone(ctx, scene.drone, scene.timeS);
    }

    // Spinning Metallic Coins (coin_spin_0..3.webp) + Magnet Trails
    for (let i = 0; i < scene.coins.length; i++) {
      const c = scene.coins[i];
      if (!c.alive) continue;
      const frame = (Math.floor(scene.timeS * 10 + i * 1.7) % 4) as 0 | 1 | 2 | 3;
      const coinSprite = this.atlas.getCoinSprite(frame);

      ctx.save();
      if (c.magnetized) {
        const tailX = c.x - c.vx * 0.035;
        const tailY = c.y - c.vy * 0.035;
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }

      if (coinSprite) {
        ctx.drawImage(coinSprite, c.x - 11, c.y - 11, 22, 22);
      } else {
        const spinPhase = scene.timeS * 8.5 + i * 1.17;
        const spinX = Math.max(0.24, Math.abs(Math.cos(spinPhase)));
        ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.beginPath();
        ctx.arc(c.x, c.y, 10.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(c.x, c.y);
        ctx.scale(spinX, 1);

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#181210';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Active Mag-Pulse Shockwave & Magnet Rings
    if (scene.magPulseShockwaves && scene.magPulseShockwaves.length > 0) {
      this.renderMagPulseShockwaves(ctx, scene.magPulseShockwaves);
    }

    // Chain Lightning Electric Arcs
    if (scene.lightningArcs && scene.lightningArcs.length > 0) {
      this.renderLightningArcs(ctx, scene.lightningArcs, scene.timeS);
    }

    // Spinning Sawblade Orbs (prop_sawblade.webp) & Overclock / Frenzy / Comet Trails
    const overclockActive = (scene.overclockTimer ?? 0) > 0;
    const frenzyActive = Boolean(scene.frenzyActive);
    const interpAlpha = scene.alpha ?? 1;
    for (let i = 0; i < scene.orbs.length; i++) {
      const orb = scene.orbs[i];
      if (!orb.alive) continue;
      this.renderOrb(ctx, orb, scene.skin, overclockActive, frenzyActive, scene.timeS, scene.bladePower ?? 0, interpAlpha);
    }

    // World Effects, Particles & Floating Text
    scene.juice.renderWorldEffects(ctx, PHYSICS_CONFIG.SHAFT_WIDTH);
    scene.particles.render(ctx);
    scene.floatingText.render(ctx);

    // Timber Shaft Beams (env_timber_beam.webp) & Swaying Lanterns (prop_lantern.webp)
    this.renderTimberShaftFrame(ctx, viewWorldTop, viewWorldH, biome, scene.timeS);

    ctx.restore();

    // 3. Cached Radial Screen Vignette + Impact Edge Pulse
    const vigCanvas = this.getCachedVignette(cssWidth, cssHeight);
    if (vigCanvas) {
      ctx.drawImage(vigCanvas, 0, 0, cssWidth, cssHeight);
    }
    const vigAlpha = scene.juice.getVignetteAlpha();
    if (vigAlpha > 0.01) {
      ctx.save();
      ctx.strokeStyle = `rgba(249, 115, 22, ${Math.min(0.42, vigAlpha).toFixed(2)})`;
      ctx.lineWidth = 18;
      ctx.strokeRect(0, 0, cssWidth, cssHeight);
      ctx.restore();
    }

    ctx.restore();
  }

  private getCachedVignette(w: number, h: number): HTMLCanvasElement | null {
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (this.vignetteCanvas && this.vignetteCacheKey === key) return this.vignetteCanvas;
    if (typeof document === 'undefined') return null;
    const c = this.vignetteCanvas ?? document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const gctx = c.getContext('2d');
    if (!gctx) return null;
    const cx = c.width * 0.5;
    const cy = c.height * 0.5;
    const outerR = Math.hypot(cx, cy);
    const vig = gctx.createRadialGradient(cx, cy, outerR * 0.52, cx, cy, outerR);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.82, 'rgba(8, 6, 5, 0.22)');
    vig.addColorStop(1, 'rgba(8, 6, 5, 0.52)');
    gctx.clearRect(0, 0, c.width, c.height);
    gctx.fillStyle = vig;
    gctx.fillRect(0, 0, c.width, c.height);
    this.vignetteCanvas = c;
    this.vignetteCacheKey = key;
    return c;
  }

  private drawGlow(
    ctx: CanvasRenderingContext2D,
    key: string,
    innerRgba: string,
    midRgba: string | undefined,
    cx: number,
    cy: number,
    radius: number,
    alpha: number = 1
  ): void {
    const g = this.atlas.getGlowSprite(key, innerRgba, midRgba);
    if (!g) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(g, cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  private renderRockFlanks(
    ctx: CanvasRenderingContext2D,
    cssWidth: number,
    cssHeight: number,
    shaftX: number,
    shaftW: number,
    cameraY: number,
    baseDepthMeters: number,
    scale: number,
    biome: BiomeSpec,
    isPortrait: boolean,
    topOffsetPx: number,
    timeS: number
  ): void {
    ctx.fillStyle = biome.index === 0 ? '#16110e' : biome.palette.bgBottom;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    if (isPortrait) return;

    const rightX = shaftX + shaftW;
    const rightW = cssWidth - rightX;
    const flankTex = this.atlas.getEnvRockFlank(biome);

    if (flankTex) {
      const tileW = Math.max(shaftX, rightW, 320);
      const texW = flankTex.width || 512;
      const texH = flankTex.height || 768;
      const tileH = Math.round((texH / texW) * tileW);
      const scrollRaw = cameraY * 0.65 * scale;
      const baseTile = Math.floor(scrollRaw / tileH);
      const scrollY = scrollRaw - baseTile * tileH;

      // Mirrored parity rock tiling eliminates horizontal seam bands while staying seamless across scroll
      const drawFlankColumn = (isRight: boolean) => {
        for (let idx = -1; idx <= Math.ceil((cssHeight + scrollY) / tileH); idx++) {
          const y = idx * tileH - scrollY;
          const tileParity = ((baseTile + idx) % 2 + 2) % 2;
          if (tileParity === 1) {
            ctx.save();
            ctx.translate(0, y + tileH);
            ctx.scale(1, -1);
            ctx.drawImage(flankTex, 0, -1, tileW, tileH + 2);
            ctx.restore();
          } else {
            ctx.drawImage(flankTex, 0, y - 1, tileW, tileH + 2);
          }
        }

        // Animated ambient flank crystal/torch motes (gives wide screens living depth)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let m = 0; m < 10; m++) {
          const px = ((m * 97 + (isRight ? 43 : 19)) % Math.max(60, tileW - 30)) + 15;
          const drift = ((m * 113 + timeS * (12 + (m % 3) * 5) - scrollRaw * 0.25) % cssHeight + cssHeight) % cssHeight;
          const glowA = 0.22 + 0.18 * Math.sin(timeS * 2.5 + m * 1.4);
          ctx.fillStyle = this.hexToRgba(biome.palette.glow, glowA);
          ctx.beginPath();
          ctx.arc(px, drift, 1.8 + (m % 3) * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      };

      // Left flank
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, shaftX, cssHeight);
      ctx.clip();
      ctx.translate(shaftX - tileW, 0);
      drawFlankColumn(false);
      ctx.restore();

      // Right flank (horizontally mirrored outward away from shaft)
      ctx.save();
      ctx.beginPath();
      ctx.rect(rightX, 0, rightW, cssHeight);
      ctx.clip();
      ctx.translate(rightX + tileW, 0);
      ctx.scale(-1, 1);
      drawFlankColumn(true);
      ctx.restore();
    }

    // Soft radial/edge vignette focusing attention onto the central mine shaft
    const leftVig = ctx.createLinearGradient(0, 0, shaftX, 0);
    leftVig.addColorStop(0, 'rgba(6, 5, 4, 0.72)');
    leftVig.addColorStop(0.75, 'rgba(6, 5, 4, 0.22)');
    leftVig.addColorStop(1, 'rgba(6, 5, 4, 0.05)');
    ctx.fillStyle = leftVig;
    ctx.fillRect(0, 0, shaftX, cssHeight);

    const rightVig = ctx.createLinearGradient(rightX, 0, cssWidth, 0);
    rightVig.addColorStop(0, 'rgba(6, 5, 4, 0.05)');
    rightVig.addColorStop(0.25, 'rgba(6, 5, 4, 0.22)');
    rightVig.addColorStop(1, 'rgba(6, 5, 4, 0.72)');
    ctx.fillStyle = rightVig;
    ctx.fillRect(rightX, 0, rightW, cssHeight);

    // Uniform mathematical depth ruler along far-left edge (10m, 20m, 30m...)
    this.renderDepthRuler(ctx, cssWidth, cssHeight, cameraY, baseDepthMeters, scale, topOffsetPx, isPortrait);
  }

  private renderDepthRuler(
    ctx: CanvasRenderingContext2D,
    cssWidth: number,
    cssHeight: number,
    cameraY: number,
    baseDepthMeters: number,
    scale: number,
    topOffsetPx: number,
    isPortrait: boolean
  ): void {
    const pxPerMeter = PHYSICS_CONFIG.TILE_SIZE / PHYSICS_CONFIG.METERS_PER_ROW;
    const minDepth = Math.max(0, Math.floor((baseDepthMeters + cameraY / pxPerMeter) / 10) * 10);
    const maxDepth = minDepth + Math.ceil(cssHeight / (pxPerMeter * scale * 10)) * 10 + 10;
    const minSafeY = isPortrait ? topOffsetPx + 20 : cssWidth < 1000 ? 182 : 158;

    ctx.save();
    ctx.font = '700 12px "Lilita One", "Fredoka", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (let d = minDepth; d <= maxDepth; d += 5) {
      const worldY = (d - baseDepthMeters) * pxPerMeter;
      const screenY = topOffsetPx + (worldY - cameraY) * scale;
      if (screenY < minSafeY || screenY > cssHeight - 16) continue;

      const isMajor = d % 10 === 0;
      ctx.fillStyle = isMajor ? '#fde68a' : 'rgba(226, 232, 240, 0.55)';
      ctx.fillRect(0, screenY - 1, isMajor ? 14 : 7, 2);
      if (isMajor && d > 0) {
        ctx.strokeStyle = '#181210';
        ctx.lineWidth = 3.5;
        ctx.strokeText(`${d}m`, 18, screenY);
        ctx.fillText(`${d}m`, 18, screenY);
      }
    }
    ctx.restore();
  }

  private renderShaftInterior(
    ctx: CanvasRenderingContext2D,
    cameraY: number,
    viewH: number,
    baseDepthMeters: number,
    biome: BiomeSpec,
    timeS: number,
    frenzyActive: boolean
  ): void {
    const pxPerMeter = PHYSICS_CONFIG.TILE_SIZE / PHYSICS_CONFIG.METERS_PER_ROW;
    const viewMidDepth = baseDepthMeters + (cameraY + viewH * 0.4) / pxPerMeter;
    const nextBiome = BIOMES[biome.index + 1];
    let bgTop = biome.index === 0 ? '#1b130f' : biome.palette.bgTop;
    let bgBot = biome.index === 0 ? '#241913' : biome.palette.bgBottom;
    let glowHex = biome.palette.glow;

    if (nextBiome && Number.isFinite(biome.endDepthM)) {
      const distToEdge = biome.endDepthM - viewMidDepth;
      if (distToEdge < 20 && distToEdge > -5) {
        const blend = Math.max(0, Math.min(1, (20 - distToEdge) / 25));
        bgTop = this.lerpHex(bgTop, nextBiome.palette.bgTop, blend);
        bgBot = this.lerpHex(bgBot, nextBiome.palette.bgBottom, blend);
        glowHex = this.lerpHex(glowHex, nextBiome.palette.glow, blend);
      }
    }

    const bgGrad = ctx.createLinearGradient(0, cameraY, 0, cameraY + viewH);
    bgGrad.addColorStop(0, bgTop);
    bgGrad.addColorStop(1, bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, cameraY, PHYSICS_CONFIG.SHAFT_WIDTH, viewH);

    // Subtle parallax background mine cross-braces & rock strata arches (0.35x depth illusion)
    ctx.save();
    const braceSpacing = 260;
    const parallaxOffset = cameraY * 0.35;
    const firstBrace = Math.floor((cameraY - parallaxOffset - 120) / braceSpacing) * braceSpacing;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.strokeStyle = this.hexToRgba(glowHex, 0.06);
    ctx.lineWidth = 2;
    for (let by = firstBrace; by < cameraY + viewH + braceSpacing; by += braceSpacing) {
      const drawY = by + parallaxOffset;
      ctx.fillRect(0, drawY, PHYSICS_CONFIG.SHAFT_WIDTH, 18);
      ctx.beginPath();
      ctx.moveTo(0, drawY + 18);
      ctx.lineTo(52, drawY + 62);
      ctx.moveTo(PHYSICS_CONFIG.SHAFT_WIDTH, drawY + 18);
      ctx.lineTo(PHYSICS_CONFIG.SHAFT_WIDTH - 52, drawY + 62);
      ctx.stroke();
    }
    ctx.restore();

    // Diagonal volumetric sunbeams / biome energy rays
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const rx = 70 + i * 165 + Math.sin(timeS * 0.4 + i) * 12;
      const rg = ctx.createLinearGradient(rx, cameraY, rx + 90, cameraY + viewH * 0.75);
      rg.addColorStop(0, this.hexToRgba(glowHex, frenzyActive ? 0.22 : 0.14));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(rx - 30, cameraY);
      ctx.lineTo(rx + 42, cameraY);
      ctx.lineTo(rx + 150, cameraY + viewH);
      ctx.lineTo(rx + 40, cameraY + viewH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Subtle tile grid + side shaft ambient occlusion vignette
    const ts = PHYSICS_CONFIG.TILE_SIZE;
    const startY = Math.floor(cameraY / ts) * ts;
    const endY = cameraY + viewH + ts;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = 0.02;
    ctx.lineWidth = 1;
    for (let x = ts; x < PHYSICS_CONFIG.SHAFT_WIDTH; x += ts) {
      ctx.beginPath();
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
      ctx.stroke();
    }
    for (let y = startY; y <= endY; y += ts) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(PHYSICS_CONFIG.SHAFT_WIDTH, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Stenciled depth milestone lines directly on backwall every 25m
    const minDepthMarker = Math.max(25, Math.floor((baseDepthMeters + cameraY / pxPerMeter) / 25) * 25);
    const maxDepthMarker = minDepthMarker + Math.ceil(viewH / (pxPerMeter * 25)) * 25 + 25;
    ctx.font = '700 11px "Lilita One", "Fredoka", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    for (let d = minDepthMarker; d <= maxDepthMarker; d += 25) {
      const wy = (d - baseDepthMeters) * pxPerMeter;
      if (wy < cameraY - 20 || wy > cameraY + viewH + 20) continue;
      const isBiomeEdge = BIOMES.some((b) => b.startDepthM === d && d > 0);
      ctx.strokeStyle = isBiomeEdge ? this.hexToRgba(glowHex, 0.35) : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = isBiomeEdge ? 2 : 1;
      ctx.setLineDash(isBiomeEdge ? [10, 6] : [4, 8]);
      ctx.beginPath();
      ctx.moveTo(10, wy);
      ctx.lineTo(PHYSICS_CONFIG.SHAFT_WIDTH - 10, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = isBiomeEdge ? this.hexToRgba(glowHex, 0.55) : 'rgba(255, 255, 255, 0.16)';
      ctx.fillText(`${d}m`, PHYSICS_CONFIG.SHAFT_WIDTH - 12, wy - 4);
    }

    // Biome-flavored ambient motes (embers rise in Magma, snow falls in Subzero, etc.)
    const riseSign = biome.index === 2 || biome.index === 4 ? -1 : 1;
    for (let i = 0; i < 22; i++) {
      const mx =
        (((i * 89 + Math.sin(timeS * 0.7 + i) * 24) % PHYSICS_CONFIG.SHAFT_WIDTH) +
          PHYSICS_CONFIG.SHAFT_WIDTH) %
        PHYSICS_CONFIG.SHAFT_WIDTH;
      const my =
        cameraY +
        (((i * 67 + timeS * riseSign * (11 + (i % 4) * 3.5)) % viewH) + viewH) % viewH;
      ctx.globalAlpha = 0.25 + 0.25 * Math.sin(timeS * 2.2 + i);
      ctx.fillStyle = i % 3 === 0 ? biome.palette.accent : glowHex;
      ctx.beginPath();
      ctx.arc(mx, my, i % 4 === 0 ? 2.2 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner shaft edge shadow (makes timber walls pop with real recessed depth)
    const wallShadowL = ctx.createLinearGradient(0, 0, 26, 0);
    wallShadowL.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    wallShadowL.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wallShadowL;
    ctx.fillRect(0, cameraY, 26, viewH);

    const wallShadowR = ctx.createLinearGradient(PHYSICS_CONFIG.SHAFT_WIDTH - 26, 0, PHYSICS_CONFIG.SHAFT_WIDTH, 0);
    wallShadowR.addColorStop(0, 'rgba(0, 0, 0, 0)');
    wallShadowR.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
    ctx.fillStyle = wallShadowR;
    ctx.fillRect(PHYSICS_CONFIG.SHAFT_WIDTH - 26, cameraY, 26, viewH);

    ctx.restore();
  }

  private renderPortalLinks(
    ctx: CanvasRenderingContext2D,
    entities: readonly BlockEntity[],
    minY: number,
    maxY: number,
    timeS: number
  ): void {
    const byId = new Map<number, BlockEntity>();
    for (let i = 0; i < entities.length; i++) {
      if (entities[i].alive && entities[i].kind === 'portal_exit') {
        byId.set(entities[i].id, entities[i]);
      }
    }
    if (byId.size === 0) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.24)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -timeS * 38;
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      if (!e.alive || e.kind !== 'portal_entry' || e.portalTargetId == null) continue;
      const exit = byId.get(e.portalTargetId);
      if (!exit) continue;
      if ((e.y < minY && exit.y < minY) || (e.y > maxY && exit.y > maxY)) continue;
      const x1 = e.x + e.width * 0.5;
      const y1 = e.y + e.height * 0.5;
      const x2 = exit.x + exit.width * 0.5;
      const y2 = exit.y + exit.height * 0.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) * 0.5 + 32, (y1 + y2) * 0.5, x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderBossBarrierTethers(
    ctx: CanvasRenderingContext2D,
    entities: readonly BlockEntity[],
    minY: number,
    maxY: number,
    timeS: number,
    bossPhase2: boolean
  ): void {
    const cores: BlockEntity[] = [];
    for (let i = 0; i < entities.length; i++) {
      const b = entities[i];
      if (b.alive && b.kind === 'boss_core' && b.y + b.height >= minY && b.y <= maxY) {
        cores.push(b);
      }
    }
    if (cores.length === 0) return;
    const rowY = cores[0].y + cores[0].height * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.45 + 0.35 * Math.sin(timeS * (bossPhase2 ? 14 : 6));
    ctx.strokeStyle = bossPhase2
      ? `rgba(244, 63, 94, ${pulse.toFixed(2)})`
      : `rgba(251, 146, 60, ${(pulse * 0.75).toFixed(2)})`;
    ctx.lineWidth = bossPhase2 ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(8, rowY);
    for (let seg = 1; seg <= 16; seg++) {
      const sx = 8 + ((PHYSICS_CONFIG.SHAFT_WIDTH - 16) * seg) / 16;
      const jitter = Math.sin(timeS * 24 + seg * 1.9) * (bossPhase2 ? 5 : 2.5);
      ctx.lineTo(sx, rowY + jitter);
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderTimberShaftFrame(
    ctx: CanvasRenderingContext2D,
    cameraY: number,
    viewH: number,
    biome: BiomeSpec,
    timeS: number
  ): void {
    const beamW = 24;
    const beamTex = this.atlas.getEnvTimberBeam(biome);
    ctx.save();

    if (beamTex) {
      const texW = beamTex.width || 128;
      const texH = beamTex.height || 512;
      const tileH = Math.round((texH / texW) * beamW);
      const startY = Math.floor((cameraY - 20) / tileH) * tileH;
      const endY = cameraY + viewH + tileH;

      for (let y = startY; y < endY; y += tileH) {
        ctx.drawImage(beamTex, -beamW, y, beamW, tileH + 1);
        ctx.drawImage(beamTex, PHYSICS_CONFIG.SHAFT_WIDTH, y, beamW, tileH + 1);
      }
    } else {
      ctx.fillStyle = '#6b3e1e';
      ctx.fillRect(-beamW, cameraY - 20, beamW, viewH + 40);
      ctx.fillRect(PHYSICS_CONFIG.SHAFT_WIDTH, cameraY - 20, beamW, viewH + 40);
    }

    // Wall Sconces centered strictly on pillar beams so they never overlap Col 0 or Col 8
    const step = PHYSICS_CONFIG.TILE_SIZE * 5;
    const startLanternY = Math.floor(cameraY / step) * step + 120;
    const lanternTex = this.atlas.getPropLantern(biome);

    for (let sy = startLanternY; sy < cameraY + viewH + step; sy += step) {
      const flicker = 0.85 + 0.15 * Math.sin(timeS * 11 + sy);
      const swayRad = Math.sin(timeS * 2.4 + sy * 0.01) * 0.035; // +-2 degrees

      for (const lx of [-beamW * 0.5, PHYSICS_CONFIG.SHAFT_WIDTH + beamW * 0.5]) {
        // Additive golden light pool casting softly inward over the shaft (pre-baked glow sprite)
        this.drawGlow(
          ctx,
          `lantern_${biome.index}`,
          this.hexToRgba(biome.palette.glow, 0.34),
          undefined,
          lx,
          sy + 16,
          86 * flicker,
          flicker
        );

        // Iron mounting hook centered on timber beam
        ctx.strokeStyle = '#181210';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lx, sy - 4);
        ctx.lineTo(lx, sy + 2);
        ctx.stroke();

        // Swaying lantern sprite sized to stay strictly within beam bounds (no Col 0 / Col 8 overlap)
        if (lanternTex) {
          ctx.save();
          ctx.translate(lx, sy);
          ctx.rotate(swayRad);
          const rawAspect = (lanternTex.width || 100) / (lanternTex.height || 160);
          const lw = Math.min(beamW - 4, 30 * rawAspect);
          const lh = lw / rawAspect;
          ctx.drawImage(lanternTex, -lw * 0.5, 0, lw, lh);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  private renderTrajectory(
    ctx: CanvasRenderingContext2D,
    dots: Array<{ x: number; y: number }>,
    impactPoint: { x: number; y: number } | null,
    secondImpactPoint: { x: number; y: number } | null,
    bounceStartIdx: number,
    firstBounceIsWall: boolean,
    bankShotLabel: string,
    timeS: number
  ): void {
    const pulseOffset = (timeS * 6.5) % 1;
    // Soft glowing guide line underneath beads for crisp continuity
    if (dots.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = 3;
      for (let i = 1; i < dots.length; i++) {
        const isPost = i >= bounceStartIdx;
        ctx.strokeStyle = isPost ? 'rgba(56, 189, 248, 0.22)' : 'rgba(253, 224, 71, 0.28)';
        ctx.beginPath();
        ctx.moveTo(dots[i - 1].x, dots[i - 1].y);
        ctx.lineTo(dots[i].x, dots[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = 0; i < dots.length; i++) {
      const dot = dots[i];
      const isPostBounce = i >= bounceStartIdx;
      const alpha =
        (isPostBounce ? 0.68 : 1) *
        (1 - i / (dots.length + 3.5)) *
        (0.78 + 0.22 * Math.sin((i - pulseOffset) * 1.6));
      const r = Math.max(2.0, (isPostBounce ? 3.8 : 5.0) - i * 0.14);
      ctx.fillStyle = isPostBounce
        ? `rgba(56, 189, 248, ${alpha.toFixed(2)})`
        : `rgba(255, 224, 102, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, r, 0, Math.PI * 2);
      ctx.fill();
      if (!isPostBounce && i % 2 === 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.65).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (impactPoint) {
      ctx.save();
      const ringR = 9.5 + Math.sin(timeS * 8) * 2.0;
      ctx.strokeStyle = 'rgba(255, 216, 77, 0.96)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(impactPoint.x, impactPoint.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 216, 77, 0.42)';
      ctx.beginPath();
      ctx.arc(impactPoint.x, impactPoint.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (secondImpactPoint) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(secondImpactPoint.x, secondImpactPoint.y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (firstBounceIsWall && impactPoint) {
      const clampedX = Math.max(46, Math.min(PHYSICS_CONFIG.SHAFT_WIDTH - 46, impactPoint.x + (impactPoint.x < 40 ? 44 : -44)));
      const badgeY = Math.max(96, impactPoint.y - 16);
      const fontScale = Math.max(1, 0.85 / this.currentScale);
      const fontPx = Math.round(10 * fontScale);
      const padH = Math.round(18 * fontScale);
      ctx.save();
      ctx.font = `800 ${fontPx}px "Lilita One", "Fredoka", system-ui, sans-serif`;
      const tw = Math.max(Math.round(58 * fontScale), ctx.measureText(bankShotLabel).width + 14);
      ctx.fillStyle = 'rgba(12, 10, 9, 0.9)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(clampedX - tw * 0.5, badgeY - padH * 0.5, tw, padH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(bankShotLabel, clampedX, badgeY);
      ctx.restore();
    }
  }

  private renderLauncher(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    aimAngleRad: number | null,
    turretRecoil: number,
    isAimingState: boolean,
    skin: SkinSpec,
    loadedOrbRadius: number,
    loadedOrbCount: number,
    heavyTurret: boolean,
    timeS: number
  ): void {
    const angle = aimAngleRad ?? Math.PI * 0.5;
    const rx = x - Math.cos(angle) * turretRecoil * 6;
    const ry = y - Math.sin(angle) * turretRecoil * 6;
    const pivotY = ry + PHYSICS_CONFIG.MUZZLE_PIVOT_OFFSET_Y;

    // Render loaded sawblade inside turret muzzle jaws before firing
    if (isAimingState) {
      const muzzle = getMuzzlePosition(x, y, angle);
      const loadedR = Math.min(18, loadedOrbRadius);
      ctx.save();
      ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
      ctx.beginPath();
      ctx.arc(muzzle.x, muzzle.y, loadedR + 4, 0, Math.PI * 2);
      ctx.fill();

      const bladeImg = this.atlas.getPropSawblade(skin);
      ctx.translate(muzzle.x, muzzle.y);
      ctx.rotate(timeS * 4.5);
      if (bladeImg) {
        ctx.drawImage(bladeImg, -loadedR, -loadedR, loadedR * 2, loadedR * 2);
      } else {
        ctx.fillStyle = skin.primaryColor;
        ctx.beginPath();
        ctx.arc(0, 0, loadedR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Idle ready sight chevrons when not actively dragging yet
      if (aimAngleRad === null) {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const cy = muzzle.y + 20 + i * 16;
          const alpha = 0.28 + 0.24 * Math.sin(timeS * 5 - i * 0.9);
          ctx.strokeStyle = `rgba(255, 224, 102, ${alpha.toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(muzzle.x - 6, cy - 4);
          ctx.lineTo(muzzle.x, cy + 2);
          ctx.lineTo(muzzle.x + 6, cy - 4);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    ctx.save();
    // Riveted dark-steel horizontal ceiling girder
    const railGrad = ctx.createLinearGradient(0, y - 42, 0, y - 24);
    railGrad.addColorStop(0, '#475569');
    railGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = railGrad;
    ctx.fillRect(0, y - 42, PHYSICS_CONFIG.SHAFT_WIDTH, 16);
    ctx.strokeStyle = '#181210';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(0, y - 42, PHYSICS_CONFIG.SHAFT_WIDTH, 16);

    for (let rxPos = 24; rxPos < PHYSICS_CONFIG.SHAFT_WIDTH; rxPos += 48) {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(rxPos, y - 34, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const turretTex = this.atlas.getPropTurret(heavyTurret);
    ctx.translate(rx, pivotY);
    ctx.rotate(angle - Math.PI * 0.5);

    if (turretTex) {
      const th = 66;
      const tw = ((turretTex.width || 180) / (turretTex.height || 220)) * th;
      ctx.drawImage(turretTex, -tw * 0.5, 0, tw, th);
    } else {
      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#181210';
      ctx.lineWidth = 2.5;
      ctx.fillRect(-14, 0, 28, 34);
      ctx.strokeRect(-14, 0, 28, 34);
    }

    ctx.restore();

    // Subtle xN Multi-Orb volley badge beside turret nozzle while aiming
    if (isAimingState && loadedOrbCount > 1) {
      const badgeX = x + 44;
      const badgeY = y + 8;
      ctx.save();
      ctx.fillStyle = 'rgba(24, 18, 16, 0.88)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(badgeX - 18, badgeY - 11, 36, 22, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = '900 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`x${loadedOrbCount}`, badgeX, badgeY + 1);
      ctx.restore();
    }
  }

  /**
   * Makes a still shaft feel alive: gold ore twinkles (each block on its own ~2.6s cycle) and TNT
   * fuses spit tiny sparks. Strokes and small rects only, so it's cheap every frame.
   */
  private renderAmbientGlints(
    ctx: CanvasRenderingContext2D,
    entities: readonly BlockEntity[],
    minY: number,
    maxY: number,
    timeS: number
  ): void {
    ctx.save();
    for (let i = 0; i < entities.length; i++) {
      const b = entities[i];
      if (!b.alive || b.y + b.height < minY || b.y > maxY) continue;
      if (b.kind === 'ore') {
        const h = ((b.id * 2654435761) >>> 0) / 4294967296; // stable per-block hash 0..1
        const phase = (timeS / 2.6 + h) % 1;
        if (phase > 0.22) continue;
        const k = Math.sin((phase / 0.22) * Math.PI); // 0 -> 1 -> 0
        const gx = b.x + b.width * (0.25 + 0.5 * h);
        const gy = b.y + b.height * (0.25 + 0.3 * ((h * 7) % 1));
        const r = 4 + 10 * k;
        ctx.globalAlpha = 0.95 * k;
        ctx.strokeStyle = '#fffbeb';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(gx - r, gy);
        ctx.lineTo(gx + r, gy);
        ctx.moveTo(gx, gy - r);
        ctx.lineTo(gx, gy + r);
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(gx - 1.5, gy - 1.5, 3, 3);
      } else if (b.kind === 'tnt') {
        const fx = b.x + b.width * 0.5;
        const fy = b.y + 3;
        for (let s = 0; s < 3; s++) {
          const t = (timeS * 3.1 + b.id * 0.71 + s * 0.33) % 1;
          ctx.globalAlpha = 1 - t;
          ctx.fillStyle = s === 0 ? '#fde047' : '#fb923c';
          const dx = Math.sin((b.id + s) * 12.9898 + Math.floor(timeS * 3.1 + s * 0.33) * 4.1) * 7 * t;
          ctx.fillRect(fx + dx - 1.5, fy - 12 * t - 1.5, 3, 3);
        }
      }
    }
    ctx.restore();
  }

  /**
   * Bullseye Crystal: a pulsing cyan diamond ring with a floating gem marker. Turns gold and
   * brighter when the current aim line would make it the blade's first contact ("locked").
   * Cheap (strokes only, no gradients or blur) since it draws every frame.
   */
  private renderBullseye(
    ctx: CanvasRenderingContext2D,
    entities: readonly BlockEntity[],
    id: number,
    active: boolean,
    locked: boolean,
    timeS: number
  ): void {
    let b: BlockEntity | null = null;
    for (let i = 0; i < entities.length; i++) {
      if (entities[i].id === id) {
        b = entities[i];
        break;
      }
    }
    if (!b || !b.alive) return;
    const cx = b.x + b.width * 0.5;
    const cy = b.y + b.height * 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(timeS * (locked ? 14 : 6));
    const alpha = active ? 1 : 0.35;
    const rgb = locked ? '253, 224, 71' : '103, 232, 249';
    ctx.save();
    ctx.globalAlpha = alpha;
    // Tint the block itself so it reads as special even at a glance
    ctx.fillStyle = `rgba(${rgb}, ${(0.18 + 0.14 * pulse).toFixed(2)})`;
    ctx.fillRect(b.x, b.y, b.width, b.height);
    // Rotating diamond ring
    const r = Math.max(b.width, b.height) * (0.78 + 0.08 * pulse);
    ctx.translate(cx, cy);
    ctx.rotate(timeS * (locked ? 2.4 : 0.9));
    ctx.strokeStyle = `rgba(${rgb}, ${(0.6 + 0.4 * pulse).toFixed(2)})`;
    ctx.lineWidth = locked ? 4 : 3;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    // Floating gem marker above the block
    ctx.save();
    ctx.globalAlpha = alpha;
    const gy = b.y - 16 - 5 * Math.sin(timeS * 3);
    const gs = 9 + (locked ? 2 * pulse : 0);
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, gy - gs);
    ctx.lineTo(cx + gs * 0.8, gy);
    ctx.lineTo(cx, gy + gs);
    ctx.lineTo(cx - gs * 0.8, gy);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  private renderTargetHighlights(
    ctx: CanvasRenderingContext2D,
    entities: readonly BlockEntity[],
    primaryId: number | null,
    secondaryId: number | null,
    passedRingIds: readonly number[],
    predictedBlastIds: readonly number[],
    effectiveDamage: number,
    cleaveRatio: number,
    tntBlastRadiusPx: number,
    blastLabel: string,
    timeS: number
  ): void {
    const pulse = 0.55 + 0.45 * Math.sin(timeS * 10);
    const ringSet = passedRingIds.length > 0 ? new Set(passedRingIds) : null;
    const blastSet = predictedBlastIds.length > 0 ? new Set(predictedBlastIds) : null;
    const tntSources: BlockEntity[] = [];

    for (let i = 0; i < entities.length; i++) {
      const b = entities[i];
      if (!b.alive) continue;
      if (ringSet && b.kind === 'power_ring' && ringSet.has(b.id)) {
        const cx = b.x + b.width * 0.5;
        const cy = b.y + b.height * 0.5;
        ctx.save();
        ctx.strokeStyle = `rgba(253, 224, 71, ${(0.75 + 0.25 * pulse).toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(cx, cy, (b.radius || 24) + 5 + pulse * 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const isPrimary = b.id === primaryId;
      const isSecondary = !isPrimary && b.id === secondaryId;
      if (!isPrimary && !isSecondary) continue;

      if (b.kind === 'tnt') tntSources.push(b);

      ctx.save();
      if (b.kind === 'bumper' || b.kind === 'portal_entry') {
        const cx = b.x + b.width * 0.5;
        const cy = b.y + b.height * 0.5;
        ctx.strokeStyle = isPrimary
          ? `rgba(253, 224, 71, ${(0.65 + 0.35 * pulse).toFixed(2)})`
          : 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = isPrimary ? 3 : 2;
        ctx.beginPath();
        ctx.arc(cx, cy, b.radius + 4 + (isPrimary ? pulse * 2 : 0), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const canCleave =
          effectiveDamage > 0 && Number.isFinite(b.hp) && effectiveDamage >= cleaveRatio * b.hp;
        const canKill =
          effectiveDamage > 0 && Number.isFinite(b.hp) && effectiveDamage >= b.hp;
        const pad = isPrimary ? 2.5 + pulse * 1.5 : 1.5;
        const col = canCleave
          ? `rgba(34, 211, 238, ${(0.8 + 0.2 * pulse).toFixed(2)})`
          : isPrimary
          ? `rgba(253, 224, 71, ${(0.78 + 0.22 * pulse).toFixed(2)})`
          : 'rgba(56, 189, 248, 0.65)';
        ctx.strokeStyle = col;
        ctx.fillStyle = canCleave
          ? `rgba(34, 211, 238, ${(0.14 + 0.1 * pulse).toFixed(2)})`
          : isPrimary
          ? `rgba(253, 224, 71, ${(0.12 + 0.1 * pulse).toFixed(2)})`
          : 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = isPrimary ? 3 : 2;
        if (!isPrimary) ctx.setLineDash([5, 4]);
        ctx.fillRect(b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2);
        ctx.strokeRect(b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2);

        if (isPrimary && (canCleave || canKill)) {
          ctx.setLineDash([]);
          const tag = canCleave ? 'CLEAVE!' : '1-HIT!';
          const fontScale = Math.max(1, 0.85 / this.currentScale);
          const fontPx = Math.round(9.5 * fontScale);
          const pillH = Math.round(14 * fontScale);
          ctx.font = `800 ${fontPx}px "Lilita One", "Fredoka", system-ui, sans-serif`;
          const tw = Math.max(Math.round(38 * fontScale), ctx.measureText(tag).width + 12);
          const tagX = b.x + b.width * 0.5;
          const tagY = b.y - Math.round(9 * fontScale);
          ctx.fillStyle = 'rgba(12, 10, 9, 0.9)';
          ctx.strokeStyle = canCleave ? 'rgba(34, 211, 238, 0.92)' : 'rgba(253, 224, 71, 0.92)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(tagX - tw * 0.5, tagY - pillH * 0.5, tw, pillH, 5);
          ctx.fill();
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = canCleave ? '#67e8f9' : '#fde047';
          ctx.fillText(tag, tagX, tagY);
        }
      }
      ctx.restore();
    }

    // Tactical TNT Blast Radius Preview Ring + affected chain-reaction highlights
    if (tntSources.length > 0) {
      for (const tnt of tntSources) {
        const tx = tnt.x + tnt.width * 0.5;
        const ty = tnt.y + tnt.height * 0.5;
        ctx.save();
        ctx.strokeStyle = `rgba(251, 146, 60, ${(0.55 + 0.3 * pulse).toFixed(2)})`;
        ctx.fillStyle = 'rgba(251, 146, 60, 0.07)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 6]);
        ctx.lineDashOffset = -timeS * 28;
        ctx.beginPath();
        ctx.arc(tx, ty, tntBlastRadiusPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        for (let i = 0; i < entities.length; i++) {
          const other = entities[i];
          if (!other.alive || other.id === tnt.id || !Number.isFinite(other.hp)) continue;
          const ox = other.x + other.width * 0.5;
          const oy = other.y + other.height * 0.5;
          const inChain =
            (blastSet && blastSet.has(other.id)) ||
            Math.hypot(ox - tx, oy - ty) <= tntBlastRadiusPx + other.width * 0.4;
          if (inChain) {
            const isChainTnt = other.kind === 'tnt';
            ctx.strokeStyle = isChainTnt
              ? `rgba(248, 113, 113, ${(0.78 + 0.22 * pulse).toFixed(2)})`
              : `rgba(251, 191, 36, ${(0.45 + 0.25 * pulse).toFixed(2)})`;
            ctx.lineWidth = isChainTnt ? 2.5 : 1.5;
            ctx.strokeRect(other.x - 1, other.y - 1, other.width + 2, other.height + 2);
          }
        }
        const totalBlast = Math.max(predictedBlastIds.length, 0);
        if (totalBlast >= 2) {
          const bLabel = blastLabel.replace('{n}', String(totalBlast));
          const fontScale = Math.max(1, 0.85 / this.currentScale);
          const fontPx = Math.round(10.5 * fontScale);
          const pillH = Math.round(16 * fontScale);
          ctx.font = `800 ${fontPx}px "Lilita One", "Fredoka", system-ui, sans-serif`;
          const btw = Math.max(Math.round(54 * fontScale), ctx.measureText(bLabel).width + 14);
          const tagY = tnt.y - Math.round(10 * fontScale);
          ctx.fillStyle = 'rgba(24, 14, 10, 0.92)';
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(tx - btw * 0.5, tagY - pillH * 0.5, btw, pillH, 6);
          ctx.fill();
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#fde047';
          ctx.fillText(bLabel, tx, tagY);
        }
        ctx.restore();
      }
    }
  }

  private renderAimFeedback(ctx: CanvasRenderingContext2D, fb: AimFeedback, timeS: number): void {
    if (!fb.dragging) return;
    ctx.save();
    if (fb.mode === 'slingshot') {
      const ringColor = fb.canceled
        ? 'rgba(248, 113, 113, 0.9)'
        : 'rgba(255, 224, 102, 0.72)';
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(fb.originWorld.x, fb.originWorld.y, fb.deadzoneWorldRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (fb.canceled) {
        const cx = fb.originWorld.x;
        const cy = fb.originWorld.y;
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy - 6);
        ctx.lineTo(cx + 6, cy + 6);
        ctx.moveTo(cx + 6, cy - 6);
        ctx.lineTo(cx - 6, cy + 6);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(fb.originWorld.x, fb.originWorld.y);
        ctx.lineTo(fb.currentWorld.x, fb.currentWorld.y);
        ctx.stroke();

        const handleR = 6 + Math.sin(timeS * 8) * 0.8;
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#181210';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(fb.currentWorld.x, fb.currentWorld.y, handleR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (fb.canceled) {
      const cx = fb.currentWorld.x;
      const cy = fb.currentWorld.y;
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 16, 0, Math.PI * 2);
      ctx.moveTo(cx - 5, cy - 5);
      ctx.lineTo(cx + 5, cy + 5);
      ctx.moveTo(cx + 5, cy - 5);
      ctx.lineTo(cx - 5, cy + 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderEntity(
    ctx: CanvasRenderingContext2D,
    b: BlockEntity,
    biome: BiomeSpec,
    timeS: number,
    rawDt: number,
    activeWeakPointCoreIndex: number | null = null,
    bossPhase2: boolean = false
  ): void {
    const targetX = b.x;
    const visX = b.renderX ?? targetX;
    const nextVisX =
      Math.abs(targetX - visX) < 0.4 ? targetX : visX + (targetX - visX) * Math.min(1, rawDt * 24);
    b.renderX = nextVisX;
    // hitPunch and ringPulseTimer are owned/decayed by PhysicsEngine.step
    const punch = b.hitPunch ?? 0;
    const drawX = nextVisX + (b.hitDirX ?? 0) * punch * 3.8;
    const drawY = b.y + (b.hitDirY ?? 0) * punch * 3.8;
    const cx = drawX + b.width * 0.5;
    const cy = drawY + b.height * 0.5;

    if (b.kind === 'power_ring') {
      const r = b.radius || 24;
      const flared = (b.ringPulseTimer ?? 0) > 0;
      const pulse = 1 + Math.sin(timeS * 5 + b.id) * 0.06 + (flared ? 0.22 : 0);
      ctx.save();
      ctx.translate(cx, cy);
      this.drawGlow(
        ctx,
        flared ? 'ring_flare' : 'ring_idle',
        flared ? 'rgba(253, 224, 71, 0.86)' : 'rgba(34, 211, 238, 0.58)',
        flared ? 'rgba(250, 204, 21, 0.35)' : 'rgba(56, 189, 248, 0.24)',
        0,
        0,
        r * 1.75 * pulse
      );

      ctx.rotate(timeS * 2.2);
      ctx.strokeStyle = flared ? '#fde047' : '#38bdf8';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.arc(0, 0, r * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, (r - 1.5) * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let p = 0; p < 3; p++) {
        const a = (Math.PI * 2 * p) / 3;
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * pulse, Math.sin(a) * r * pulse, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.rotate(-timeS * 2.2);
      const fontPx = Math.round(9.5 * Math.max(1, 0.85 / this.currentScale));
      ctx.font = `800 ${fontPx}px "Lilita One", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 3.2;
      ctx.strokeText('+25%', 0, 1);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('+25%', 0, 1);
      ctx.restore();
      return;
    }

    if (
      b.kind === 'pickup_split' ||
      b.kind === 'pickup_magnet' ||
      b.kind === 'pickup_overclock'
    ) {
      const bob = Math.sin(timeS * 4.5 + b.id) * 4;
      const sprite = this.atlas.getBlockSprite(b.kind, biome, b.col, b.row);
      const glowColor =
        b.kind === 'pickup_split'
          ? 'rgba(34, 211, 238, 0.55)'
          : b.kind === 'pickup_magnet'
          ? 'rgba(250, 204, 21, 0.55)'
          : 'rgba(249, 115, 22, 0.58)';
      ctx.save();
      ctx.translate(cx, cy + bob);
      this.drawGlow(ctx, `pickup_${b.kind}`, glowColor, undefined, 0, 0, b.radius * 1.45);
      if (sprite) {
        const s = b.radius * 2.3;
        ctx.drawImage(sprite, -s * 0.5, -s * 0.5, s, s);
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (b.kind === 'goblin') {
      this.renderGoblin(ctx, b, biome, timeS);
      return;
    }

    if (b.kind === 'boss_shard') {
      const shardSprite = this.atlas.getBlockSprite('boss_shard', biome, b.col, b.row);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(timeS * 5 + b.id);
      this.drawGlow(ctx, 'boss_shard', 'rgba(244, 63, 94, 0.65)', undefined, 0, 0, b.radius * 1.4);
      if (shardSprite) {
        const s = b.radius * 2.1;
        ctx.drawImage(shardSprite, -s * 0.5, -s * 0.5, s, s);
      } else {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (b.kind === 'portal_entry' || b.kind === 'portal_exit') {
      ctx.save();
      const isEntry = b.kind === 'portal_entry';
      const portalTex = this.atlas.getPropPortal(isEntry);
      ctx.translate(cx, cy);

      const pulse = 1 + Math.sin(timeS * 4.5 + b.id) * 0.08;
      this.drawGlow(
        ctx,
        isEntry ? 'portal_entry' : 'portal_exit',
        isEntry ? 'rgba(34, 211, 238, 0.55)' : 'rgba(251, 146, 60, 0.55)',
        undefined,
        0,
        0,
        b.radius * 1.45 * pulse
      );

      ctx.rotate(timeS * (isEntry ? 2.4 : -2.4));
      if (portalTex) {
        const size = b.radius * 2.55;
        ctx.drawImage(portalTex, -size * 0.5, -size * 0.5, size, size);
      } else {
        ctx.strokeStyle = isEntry ? '#28e0d8' : '#fb923c';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (b.kind === 'bumper') {
      ctx.save();
      const isAmber = b.id % 2 === 0;
      const bumperTex = this.atlas.getPropBumper(isAmber);
      const bp = b.bumperPulse ?? 0;
      const springScale = bp > 0.001 ? 0.28 * Math.sin(bp * Math.PI) : 0;
      const squash = 1 + Math.sin(timeS * 5 + b.id) * 0.03 + springScale;
      ctx.translate(cx, cy);
      // Soft grounded drop shadow
      ctx.fillStyle = 'rgba(6, 5, 4, 0.42)';
      ctx.beginPath();
      ctx.arc(2, 4, b.radius * 0.96, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(squash, squash);
      if (bumperTex) {
        const size = b.radius * 2.45;
        ctx.drawImage(bumperTex, -size * 0.5, -size * 0.5, size, size);
      } else {
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      if (b.hitFlashTimer > 0) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 1.15, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    const sprite = this.atlas.getBlockSprite(b.kind === 'geode' ? 'granite' : b.kind, biome, b.col, b.row);
    ctx.save();

    // Grounded 3D drop shadow behind block
    ctx.fillStyle = 'rgba(6, 5, 4, 0.45)';
    ctx.beginPath();
    ctx.roundRect(drawX + 3, drawY + 5, b.width, b.height, 7);
    ctx.fill();

    if (punch > 0.01) {
      const ax = Math.abs(b.hitDirX ?? 0);
      const ay = Math.abs(b.hitDirY ?? 0);
      const sx = 1 + ay * punch * 0.14 - ax * punch * 0.12;
      const sy = 1 + ax * punch * 0.14 - ay * punch * 0.12;
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      ctx.translate(-cx, -cy);
    }

    if (b.kind === 'boss_core') {
      const pulse = 0.55 + 0.35 * Math.sin(timeS * 5 + b.id);
      this.drawGlow(ctx, 'boss_core', 'rgba(251, 146, 60, 0.6)', 'rgba(244, 63, 94, 0.32)', cx, cy, b.width * 0.78, pulse);
    } else if (b.kind === 'vault') {
      this.drawGlow(ctx, 'vault', 'rgba(250, 204, 21, 0.36)', undefined, cx, cy, b.width * 0.75);
    } else if (b.kind === 'geode') {
      const gPulse = 0.65 + 0.35 * Math.sin(timeS * 4.2 + b.id);
      this.drawGlow(ctx, 'geode', 'rgba(232, 121, 249, 0.7)', 'rgba(56, 189, 248, 0.3)', cx, cy, b.width * 0.92, gPulse);
    }

    if (sprite) {
      ctx.drawImage(sprite, drawX, drawY, b.width, b.height);
    } else {
      ctx.fillStyle = biome.palette.strataFill;
      ctx.fillRect(drawX, drawY, b.width, b.height);
    }
    // Subtle dark wash over plain strata so high-value ores, TNT, geodes & blades pop
    if (b.kind === 'strata') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(drawX, drawY, b.width, b.height);
    }

    if (b.kind === 'geode') {
      // Faceted crystalline spikes placed along the block's corners/rim so the center HP stays crisp
      ctx.save();
      ctx.translate(cx, cy);
      const spikes: Array<[number, number, number, string]> = [
        [-21, -18, -0.65, '#e879f9'],
        [20, -19, 0.6, '#38bdf8'],
        [0, -24, 0, '#f0abfc'],
        [-19, 17, -2.35, '#c084fc'],
        [20, 17, 2.35, '#67e8f9'],
      ];
      for (const [sx, sy, rot, col] of spikes) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);
        ctx.fillStyle = col;
        ctx.strokeStyle = '#181210';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(5, 2);
        ctx.lineTo(0, 5);
        ctx.lineTo(-5, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Crisp crystalline facet highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(2.2, -1);
        ctx.lineTo(0, 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    if (b.kind === 'laser') {
      const glint = 0.55 + 0.45 * Math.sin(timeS * 8 + b.id);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(253, 224, 71, ${(0.65 * glint).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(drawX + 5, cy, 4.5, 0, Math.PI * 2);
      ctx.arc(drawX + b.width - 5, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (b.kind === 'boss_core') {
      const isWeakPoint =
        activeWeakPointCoreIndex !== null && b.bossCoreIndex === activeWeakPointCoreIndex;
      ctx.save();
      ctx.strokeStyle = isWeakPoint
        ? '#fde047'
        : bossPhase2
        ? 'rgba(244, 63, 94, 0.92)'
        : 'rgba(253, 186, 116, 0.85)';
      ctx.lineWidth = isWeakPoint ? 3 : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, b.width * 0.34, 0, Math.PI * 2);
      ctx.stroke();

      if (isWeakPoint) {
        const rot = timeS * 2.8;
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.4;
        const r = b.width * 0.48;
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI * 0.5) * k;
          ctx.beginPath();
          ctx.arc(0, 0, r, a - 0.32, a + 0.32);
          ctx.stroke();
        }
        ctx.rotate(-rot);
        const fontPx = Math.round(10 * Math.max(1, 0.85 / this.currentScale));
        ctx.font = `800 ${fontPx}px "Lilita One", system-ui, sans-serif`;
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#181210';
        ctx.lineWidth = 3;
        ctx.textAlign = 'center';
        ctx.strokeText('2.0x CRIT', 0, -b.height * 0.56);
        ctx.fillText('2.0x CRIT', 0, -b.height * 0.56);
      }
      ctx.restore();
    }

    // TNT staggered chain fuse flash, hit flash, or Thermite Burn DoT overlay
    if ((b.tntFuseTimer ?? 0) > 0) {
      const fusePulse = 0.55 + 0.45 * Math.sin((b.tntFuseTimer ?? 0) * 140);
      ctx.fillStyle = `rgba(255, 224, 130, ${(0.45 + fusePulse * 0.4).toFixed(2)})`;
      ctx.fillRect(drawX + 2, drawY + 2, b.width - 4, b.height - 4);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(drawX + 1.5, drawY + 1.5, b.width - 3, b.height - 3);
    } else if (b.hitFlashTimer > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fillRect(drawX + 2, drawY + 2, b.width - 4, b.height - 4);
    } else if ((b.burnTimer ?? 0) > 0) {
      ctx.fillStyle = 'rgba(249, 115, 22, 0.28)';
      ctx.fillRect(drawX + 2, drawY + 2, b.width - 4, b.height - 4);
      for (let f = 0; f < 3; f++) {
        const t = (timeS * 4 + f * 0.33 + b.id * 0.17) % 1;
        const fx = drawX + 10 + f * 17;
        const fy = drawY + b.height - 6 - t * 24;
        ctx.fillStyle = t < 0.5 ? 'rgba(253, 224, 71, 0.8)' : 'rgba(249, 115, 22, 0.6)';
        ctx.beginPath();
        ctx.arc(fx, fy, 3 * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Progressive Stage 2 crack_stage_1/2/3.webp overlay (with vector fallback)
    if (Number.isFinite(b.hp) && b.maxHp > 0) {
      const ratio = b.hp / b.maxHp;
      if (ratio < 0.78) {
        const stage: 1 | 2 | 3 = ratio < 0.28 ? 3 : ratio < 0.52 ? 2 : 1;
        const crackSprite = this.atlas.getCrackSprite(stage);
        if (crackSprite) {
          ctx.save();
          ctx.globalAlpha = 0.92;
          ctx.drawImage(crackSprite, drawX, drawY, b.width, b.height);
          ctx.restore();
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.rect(drawX + 2, drawY + 2, b.width - 4, b.height - 4);
          ctx.clip();

          ctx.strokeStyle = 'rgba(24, 18, 16, 0.78)';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          this.traceJaggedCracks(ctx, drawX, drawY, b.width, b.height, cx, cy, ratio, b.id);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 224, 102, 0.92)';
          ctx.lineWidth = 1.6;
          this.traceJaggedCracks(ctx, drawX, drawY, b.width, b.height, cx, cy, ratio, b.id);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (b.kind !== 'tnt' && (b.hp < b.maxHp || b.hp >= 10)) {
        const label = formatCompact(Math.ceil(b.hp));
        ctx.font = '700 17px "Lilita One", "Fredoka", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = '#181210';
        ctx.strokeText(label, cx, cy + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, cx, cy + 1);
      }
    }

    ctx.restore();
  }

  private traceJaggedCracks(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    cx: number,
    cy: number,
    ratio: number,
    seed: number
  ): void {
    const jitter = ((seed % 5) - 2) * 1.4;
    ctx.beginPath();
    if (ratio <= 0.78) {
      ctx.moveTo(x + 6, y + 6);
      ctx.lineTo(x + w * 0.28 + jitter, y + h * 0.34);
      ctx.lineTo(x + w * 0.42 - jitter, y + h * 0.3);
      ctx.lineTo(cx, cy);
    }
    if (ratio <= 0.5) {
      ctx.moveTo(x + w - 6, y + 8);
      ctx.lineTo(x + w * 0.72 - jitter, y + h * 0.28);
      ctx.lineTo(x + w * 0.58 + jitter, y + h * 0.44);
      ctx.lineTo(cx - 2, cy + 2);
    }
    if (ratio <= 0.25) {
      ctx.moveTo(x + 8, y + h - 6);
      ctx.lineTo(x + w * 0.32 - jitter, y + h * 0.68);
      ctx.lineTo(x + w * 0.46 + jitter, y + h * 0.56);
      ctx.lineTo(cx + 3, cy - 2);
      ctx.moveTo(cx + 4, cy + 3);
      ctx.lineTo(x + w * 0.76, y + h * 0.76);
      ctx.lineTo(x + w - 7, y + h - 9);
    }
  }

  private renderDrone(ctx: CanvasRenderingContext2D, drone: CompanionDroneState, timeS: number): void {
    const dy = drone.y + Math.sin(drone.bobPhase) * 5;
    if (drone.beamTimer > 0 && drone.targetX !== null && drone.targetY !== null) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(drone.x, dy);
      ctx.lineTo(drone.targetX, drone.targetY);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    const droneTex = this.atlas.getPropDrone();
    ctx.save();
    ctx.translate(drone.x, dy);
    ctx.rotate(Math.sin(timeS * 3) * 0.08);
    if (droneTex) {
      ctx.drawImage(droneTex, -24, -24, 48, 48);
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderMagPulseShockwaves(
    ctx: CanvasRenderingContext2D,
    waves: Array<{ x: number; y: number; radius: number; maxRadius: number; alpha: number }>
  ): void {
    const magnetRing = this.atlas.getVfxRing('magnet');
    const shockwave = this.atlas.getAdditiveVfxSprite('shockwave_ring');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const w of waves) {
      ctx.globalAlpha = Math.max(0, Math.min(1, w.alpha));
      if (magnetRing) {
        const size = w.radius * 2;
        ctx.drawImage(magnetRing, w.x - w.radius, w.y - w.radius, size, size);
      }
      if (shockwave) {
        const size = w.radius * 2.15;
        ctx.drawImage(shockwave, w.x - size * 0.5, w.y - size * 0.5, size, size);
      }
      if (!magnetRing && !shockwave) {
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private renderLightningArcs(
    ctx: CanvasRenderingContext2D,
    arcs: Array<{ x1: number; y1: number; x2: number; y2: number; alpha: number }>,
    timeS: number
  ): void {
    const boltImg = this.atlas.getAdditiveVfxSprite('lightning_bolt');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const a of arcs) {
      ctx.globalAlpha = Math.max(0, Math.min(1, a.alpha));
      const dx = a.x2 - a.x1;
      const dy = a.y2 - a.y1;
      const len = Math.hypot(dx, dy);
      if (len < 2) continue;
      if (boltImg) {
        ctx.save();
        ctx.translate(a.x1, a.y1);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.drawImage(boltImg, 0, -18, len, 36);
        ctx.restore();
      }
      // Crisp multi-segment core arc
      const nx = -dy / len;
      const ny = dx / len;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      for (let s = 1; s < 4; s++) {
        const t = s / 4;
        const jit = Math.sin(timeS * 48 + s * 3.1 + a.x1) * 10;
        ctx.lineTo(a.x1 + dx * t + nx * jit, a.y1 + dy * t + ny * jit);
      }
      ctx.lineTo(a.x2, a.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Treasure Goblin: a scurrying, glowing treasure chest trailed by orbiting coins. */
  private renderGoblin(ctx: CanvasRenderingContext2D, b: BlockEntity, biome: BiomeSpec, timeS: number): void {
    const cx = b.x + b.width * 0.5;
    const cy = b.y + b.height * 0.5;
    const r = b.radius || 22;
    const dir = (b.vx ?? 1) >= 0 ? 1 : -1;
    const hop = Math.abs(Math.sin(timeS * 14 + b.id)) * 5;
    const urgent = (b.lifeS ?? 99) < 2.5;
    ctx.save();
    ctx.translate(cx, cy - hop);
    // Speed lines streaming behind it (unmistakably alive, unlike a static vault)
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.7)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ly = (i - 1) * r * 0.45;
      const len = r * (0.9 + 0.35 * Math.sin(timeS * 22 + i * 2));
      ctx.beginPath();
      ctx.moveTo(-dir * r * 1.15, ly);
      ctx.lineTo(-dir * (r * 1.15 + len), ly);
      ctx.stroke();
    }
    ctx.restore();
    // Bright gold aura (pulses red-gold when it is about to escape)
    const pulse = 0.65 + 0.25 * Math.sin(timeS * (urgent ? 18 : 6));
    this.drawGlow(
      ctx,
      urgent ? 'goblin_urgent' : 'goblin_idle',
      urgent ? 'rgba(251, 146, 60, 0.9)' : 'rgba(253, 224, 71, 0.9)',
      urgent ? 'rgba(249, 115, 22, 0.28)' : 'rgba(250, 204, 21, 0.28)',
      0,
      0,
      r * 2.4,
      pulse
    );
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // Twinkling star above its head
    const star = this.atlas.getAdditiveVfxSprite('spark_star');
    if (star) {
      const ss = r * (1.1 + 0.35 * Math.sin(timeS * 9));
      ctx.globalAlpha = 0.9;
      ctx.drawImage(star, -ss * 0.5, -r * 1.75 - ss * 0.5, ss, ss);
    }
    ctx.restore();
    // Spinning dashed gold ring
    ctx.save();
    ctx.rotate(timeS * 3);
    ctx.strokeStyle = urgent ? '#fb923c' : '#fde047';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // Orbiting coins
    for (let i = 0; i < 3; i++) {
      const a = timeS * 5 + (i * Math.PI * 2) / 3;
      const frame = (Math.floor(timeS * 10 + i) % 4) as 0 | 1 | 2 | 3;
      const coin = this.atlas.getCoinSprite(frame);
      const ox = Math.cos(a) * r * 1.35;
      const oy = Math.sin(a) * r * 0.6 - r * 0.2;
      if (coin) {
        ctx.drawImage(coin, ox - 7, oy - 7, 14, 14);
      } else {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(ox, oy, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Distinctive Treasure Goblin Mine-Cart silhouette (emerald goblin pilot + coin sack + spinning wheels)
    ctx.rotate(Math.sin(timeS * 14 + b.id) * 0.1 + dir * 0.06);
    ctx.scale(dir, 1);
    const wheelSpin = timeS * 16;
    // Goblin head & pointed ears peeking behind gold pile
    ctx.fillStyle = '#22c55e';
    ctx.strokeStyle = '#181210';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(2, -r * 0.48, r * 0.52, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Pointy goblin ear
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, -r * 0.52);
    ctx.lineTo(-r * 0.95, -r * 0.85);
    ctx.lineTo(-r * 0.42, -r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Glowing yellow miner goggles
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(r * 0.28, -r * 0.52, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Overflowing gold sack inside cart
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.22, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Brass-trimmed oak mine cart body
    ctx.fillStyle = biome.index >= 4 ? '#334155' : '#78350f';
    ctx.beginPath();
    ctx.roundRect(-r * 0.95, -r * 0.22, r * 1.9, r * 0.88, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-r * 0.95, -r * 0.14, r * 1.9, r * 0.22);
    // Spinning iron cart wheels
    for (const wx of [-r * 0.55, r * 0.55]) {
      ctx.save();
      ctx.translate(wx, r * 0.68);
      ctx.rotate(wheelSpin);
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#181210';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawTaperedRibbon(
    ctx: CanvasRenderingContext2D,
    ptsX: Float64Array,
    ptsY: Float64Array,
    startIdx: number,
    count: number,
    maxHalfW: number
  ): void {
    const n = count - startIdx;
    if (n < 2) return;
    let lastDx = 0;
    let lastDy = 1;
    for (let k = 0; k < n; k++) {
      const idx = startIdx + k;
      let dx = 0;
      let dy = 0;
      if (k < n - 1) {
        dx = ptsX[idx + 1] - ptsX[idx];
        dy = ptsY[idx + 1] - ptsY[idx];
      } else {
        dx = ptsX[idx] - ptsX[idx - 1];
        dy = ptsY[idx] - ptsY[idx - 1];
      }
      const len = Math.hypot(dx, dy);
      if (len > 1e-4) {
        lastDx = dx / len;
        lastDy = dy / len;
      }
      const nx = -lastDy;
      const ny = lastDx;
      const t = (k + 1) / n;
      const hw = maxHalfW * t;
      this.trailLeftX[k] = ptsX[idx] + nx * hw;
      this.trailLeftY[k] = ptsY[idx] + ny * hw;
      this.trailRightX[k] = ptsX[idx] - nx * hw;
      this.trailRightY[k] = ptsY[idx] - ny * hw;
    }

    ctx.beginPath();
    ctx.moveTo(this.trailLeftX[0], this.trailLeftY[0]);
    for (let k = 1; k < n; k++) {
      ctx.lineTo(this.trailLeftX[k], this.trailLeftY[k]);
    }
    for (let k = n - 1; k >= 0; k--) {
      ctx.lineTo(this.trailRightX[k], this.trailRightY[k]);
    }
    ctx.closePath();
    ctx.fill();

    const tipIdx = startIdx + n - 1;
    ctx.beginPath();
    ctx.arc(ptsX[tipIdx], ptsY[tipIdx], maxHalfW, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderOrb(
    ctx: CanvasRenderingContext2D,
    orb: Orb,
    skin: SkinSpec,
    overclockActive: boolean = false,
    frenzyActive: boolean = false,
    timeS: number = 0,
    bladePower: number = 0,
    alpha: number = 1
  ): void {
    const interp = Math.max(0, Math.min(1, alpha));
    const rx = orb.prevX + (orb.x - orb.prevX) * interp;
    const ry = orb.prevY + (orb.y - orb.prevY) * interp;
    const ringBuff = Math.max(0, (orb.damageMult ?? 1) - 1);
    const power = Math.max(0.22, Math.min(1, bladePower + ringBuff * 0.5 + (frenzyActive ? 0.3 : 0)));
    const lowBounces = orb.bouncesLeft <= 2 || orb.overheatDraining;
    const trailColor = lowBounces
      ? '#f59e0b'
      : overclockActive || orb.isOverdrive
      ? '#22d3ee'
      : frenzyActive
      ? '#fb923c'
      : skin.trailColor;
    const comboScale = 1 + Math.min(0.45, orb.comboCount * 0.028 + ringBuff * 0.25);

    // Batched polygon comet ribbon trail (3 polygon fills instead of ~62 per-segment stroke calls)
    if (orb.trail.length > 1) {
      const visiblePts = Math.min(31, Math.round(14 + 14 * power));
      const trailStart = Math.max(0, orb.trail.length - visiblePts);
      const ptsN = orb.trail.length - trailStart;
      for (let i = 0; i < ptsN; i++) {
        this.trailPtsX[i] = orb.trail[trailStart + i].x;
        this.trailPtsY[i] = orb.trail[trailStart + i].y;
      }
      // Anchor final point smoothly at the interpolated orb head
      this.trailPtsX[ptsN - 1] = rx;
      this.trailPtsY[ptsN - 1] = ry;

      const halfWidth = orb.radius * 0.625 * comboScale * (1 + 0.3 * power);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = trailColor;
      ctx.globalAlpha = 0.2 + 0.14 * power;
      this.drawTaperedRibbon(ctx, this.trailPtsX, this.trailPtsY, 0, ptsN, halfWidth * 1.9);

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.68 + 0.2 * power;
      this.drawTaperedRibbon(ctx, this.trailPtsX, this.trailPtsY, 0, ptsN, halfWidth);

      const coreStart = Math.max(0, ptsN - 6);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#fffbeb';
      ctx.globalAlpha = 0.55;
      this.drawTaperedRibbon(ctx, this.trailPtsX, this.trailPtsY, coreStart, ptsN, halfWidth * 0.36);
      ctx.restore();
    }

    // Supercharged aura from Power Rings or Frenzy
    if (ringBuff > 0 || frenzyActive) {
      const glowR = orb.radius * (1.85 + ringBuff * 0.45);
      this.drawGlow(
        ctx,
        frenzyActive ? 'orb_frenzy' : 'orb_ring',
        frenzyActive ? 'rgba(251, 146, 60, 0.55)' : 'rgba(253, 224, 71, 0.5)',
        undefined,
        rx,
        ry,
        glowR
      );
    }

    // Overclock spinning aura + cleave arc around live blades
    if (overclockActive || orb.isOverdrive) {
      const overdriveRing = this.atlas.getVfxRing('overdrive');
      const cleaveArc = this.atlas.getAdditiveVfxSprite('cleave_arc');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(rx, ry);
      ctx.rotate(timeS * 7);
      if (overdriveRing) {
        const s = orb.radius * 3.5;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(overdriveRing, -s * 0.5, -s * 0.5, s, s);
      }
      if (cleaveArc) {
        const s = orb.radius * 3.1;
        ctx.globalAlpha = 0.75;
        ctx.rotate(-timeS * 12);
        ctx.drawImage(cleaveArc, -s * 0.5, -s * 0.5, s, s);
      }
      ctx.restore();
    }

    // Slamsurge manual precision charge glow
    if (orb.slamSurgeTimer && orb.slamSurgeTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(rx, ry, orb.radius + 9 + Math.sin(timeS * 28) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Bounce energy perimeter arc & skin signature aura
    const bounceRatio = Math.max(0, Math.min(1, orb.bouncesLeft / Math.max(1, orb.maxBounces)));
    ctx.save();
    ctx.strokeStyle = lowBounces ? '#f59e0b' : overclockActive ? '#38bdf8' : ringBuff > 0 ? '#67e8f9' : '#ffe066';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(rx, ry, orb.radius + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * bounceRatio);
    ctx.stroke();

    // Signature skin aura accents so every unlocked blade feels distinct in flight
    if (skin.passiveId === 'arc_discharge') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = timeS * 14 + (i * Math.PI) / 2;
        const r1 = orb.radius * 1.1;
        const r2 = orb.radius * 1.75;
        ctx.moveTo(rx + Math.cos(a) * r1, ry + Math.sin(a) * r1);
        ctx.lineTo(rx + Math.cos(a + 0.18) * ((r1 + r2) * 0.55), ry + Math.sin(a + 0.18) * ((r1 + r2) * 0.55));
        ctx.lineTo(rx + Math.cos(a - 0.1) * r2, ry + Math.sin(a - 0.1) * r2);
      }
      ctx.stroke();
      ctx.restore();
    } else if (skin.passiveId === 'phase_cleave' || skin.passiveId === 'thermite_edge' || skin.passiveId === 'shatter_chill') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = skin.trailColor;
      ctx.globalAlpha = 0.62;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(rx, ry, orb.radius + 8, timeS * 9, timeS * 9 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle velocity squash-and-stretch along flight direction
    const speedMag = Math.hypot(orb.vx, orb.vy);
    const velAngle = Math.atan2(orb.vy, orb.vx);
    const stretch = 1 + Math.min(0.11, (speedMag / 1400) * 0.11);
    ctx.translate(rx, ry);
    ctx.rotate(velAngle);
    ctx.scale(stretch, 1 / Math.sqrt(stretch));
    ctx.rotate(-velAngle + orb.rotation);
    const bladeTex = this.atlas.getPropSawblade(skin);
    if (bladeTex) {
      const size = orb.radius * 2.45;
      ctx.drawImage(bladeTex, -size * 0.5, -size * 0.5, size, size);
    } else {
      ctx.fillStyle = skin.primaryColor;
      ctx.beginPath();
      ctx.arc(0, 0, orb.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private lerpHex(hexA: string, hexB: string, t: number): string {
    const a = hexA.replace('#', '');
    const b = hexB.replace('#', '');
    if (a.length !== 6 || b.length !== 6) return hexA;
    const clamped = Math.max(0, Math.min(1, t));
    const ar = parseInt(a.slice(0, 2), 16);
    const ag = parseInt(a.slice(2, 4), 16);
    const ab = parseInt(a.slice(4, 6), 16);
    const br = parseInt(b.slice(0, 2), 16);
    const bg = parseInt(b.slice(2, 4), 16);
    const bb = parseInt(b.slice(4, 6), 16);
    const rr = Math.round(ar + (br - ar) * clamped);
    const rg = Math.round(ag + (bg - ag) * clamped);
    const rb = Math.round(ab + (bb - ab) * clamped);
    return `rgb(${rr}, ${rg}, ${rb})`;
  }

  private hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(255, 191, 71, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
