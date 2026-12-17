export interface Shockwave {
  active: boolean;
  x: number;
  y: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface LaserBeam {
  active: boolean;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface SlashArc {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface CrystalBolt {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  color: string;
}

const SHOCKWAVE_POOL_SIZE = 24;
const LASER_POOL_SIZE = 8;
const SLASH_POOL_SIZE = 20;
const BOLT_POOL_SIZE = 24;

export class JuiceSystem {
  private hitStopTimer = 0;
  private shakeX = 0;
  private shakeY = 0;
  private shakeMagnitude = 0;
  private vignetteAlpha = 0;
  private zoomPulse = 0;
  private shockwaves: Shockwave[] = [];
  private shockwaveCursor = 0;
  private laserBeams: LaserBeam[] = [];
  private laserCursor = 0;
  private slashArcs: SlashArc[] = [];
  private slashCursor = 0;
  private crystalBolts: CrystalBolt[] = [];
  private boltCursor = 0;
  private shakeOffset = { x: 0, y: 0 };
  private screenShakeEnabled = true;
  private reducedMotionEnabled = false;

  constructor() {
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      this.shockwaves.push({
        active: false,
        x: 0,
        y: 0,
        maxRadius: 60,
        life: 0,
        maxLife: 0.28,
        color: '#fb923c',
      });
    }
    for (let i = 0; i < LASER_POOL_SIZE; i++) {
      this.laserBeams.push({
        active: false,
        y: 0,
        life: 0,
        maxLife: 0.22,
        color: '#facc15',
      });
    }
    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      this.slashArcs.push({
        active: false,
        x: 0,
        y: 0,
        angle: 0,
        radius: 36,
        life: 0,
        maxLife: 0.18,
        color: '#67e8f9',
      });
    }
    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      this.crystalBolts.push({
        active: false,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        life: 0,
        maxLife: 0.24,
        color: '#e879f9',
      });
    }
  }

  setMotionPrefs(screenShake: boolean, reducedMotion: boolean): void {
    this.screenShakeEnabled = screenShake;
    this.reducedMotionEnabled = reducedMotion;
    if (!screenShake || reducedMotion) {
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      if (reducedMotion) this.zoomPulse = 0;
    }
  }

  triggerHitStop(seconds: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, Math.min(0.085, seconds));
  }

  triggerShake(magnitudePx: number): void {
    if (!this.screenShakeEnabled || this.reducedMotionEnabled) return;
    this.shakeMagnitude = Math.min(9, Math.max(this.shakeMagnitude, magnitudePx));
  }

  triggerVignette(alpha: number = 0.35): void {
    const capAlpha = this.reducedMotionEnabled ? Math.min(0.28, alpha * 0.55) : alpha;
    this.vignetteAlpha = Math.max(this.vignetteAlpha, Math.min(0.6, capAlpha));
    if (!this.reducedMotionEnabled && this.screenShakeEnabled) {
      this.zoomPulse = Math.max(this.zoomPulse, Math.min(0.018, alpha * 0.04));
    }
  }

  /** Cinematic camera punch-in (bigger than the vignette's micro zoom), decays over ~1s. */
  triggerZoomPunch(amount: number): void {
    if (this.reducedMotionEnabled || !this.screenShakeEnabled) return;
    this.zoomPulse = Math.max(this.zoomPulse, Math.min(0.12, amount));
  }

  addShockwave(x: number, y: number, maxRadius: number, color: string = '#fb923c'): void {
    const sw = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % SHOCKWAVE_POOL_SIZE;
    sw.active = true;
    sw.x = x;
    sw.y = y;
    sw.maxRadius = maxRadius;
    sw.life = 0.28;
    sw.maxLife = 0.28;
    sw.color = color;
  }

  addLaserBeam(y: number, color: string = '#facc15'): void {
    const lb = this.laserBeams[this.laserCursor];
    this.laserCursor = (this.laserCursor + 1) % LASER_POOL_SIZE;
    lb.active = true;
    lb.y = y;
    lb.life = 0.22;
    lb.maxLife = 0.22;
    lb.color = color;
  }

  addSlashArc(
    x: number,
    y: number,
    angle: number,
    radius: number = 38,
    color: string = '#67e8f9'
  ): void {
    const sa = this.slashArcs[this.slashCursor];
    this.slashCursor = (this.slashCursor + 1) % SLASH_POOL_SIZE;
    sa.active = true;
    sa.x = x;
    sa.y = y;
    sa.angle = angle;
    sa.radius = radius;
    sa.life = 0.19;
    sa.maxLife = 0.19;
    sa.color = color;
  }

  addCrystalBolt(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string = '#e879f9'
  ): void {
    const cb = this.crystalBolts[this.boltCursor];
    this.boltCursor = (this.boltCursor + 1) % BOLT_POOL_SIZE;
    cb.active = true;
    cb.x1 = x1;
    cb.y1 = y1;
    cb.x2 = x2;
    cb.y2 = y2;
    cb.life = 0.24;
    cb.maxLife = 0.24;
    cb.color = color;
  }

  consumeHitStop(dt: number): boolean {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return true;
    }
    return false;
  }

  update(dt: number): void {
    if (this.shakeMagnitude > 0.1) {
      const angle = Math.random() * Math.PI * 2;
      this.shakeX = Math.cos(angle) * this.shakeMagnitude;
      this.shakeY = Math.sin(angle) * this.shakeMagnitude;
      this.shakeMagnitude *= Math.pow(0.001, dt);
    } else {
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.vignetteAlpha > 0) {
      this.vignetteAlpha = Math.max(0, this.vignetteAlpha - dt * 1.45);
    }
    if (this.zoomPulse > 0) {
      // Large punches ease out faster so the camera never lingers zoomed in
      this.zoomPulse = Math.max(0, this.zoomPulse - dt * Math.max(0.08, this.zoomPulse * 1.6));
    }

    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
      }
    }

    for (let i = 0; i < LASER_POOL_SIZE; i++) {
      const lb = this.laserBeams[i];
      if (!lb.active) continue;
      lb.life -= dt;
      if (lb.life <= 0) {
        lb.active = false;
      }
    }

    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      const sa = this.slashArcs[i];
      if (!sa.active) continue;
      sa.life -= dt;
      if (sa.life <= 0) sa.active = false;
    }

    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      const cb = this.crystalBolts[i];
      if (!cb.active) continue;
      cb.life -= dt;
      if (cb.life <= 0) cb.active = false;
    }
  }

  getShakeOffset(): { x: number; y: number } {
    this.shakeOffset.x = this.shakeX;
    this.shakeOffset.y = this.shakeY;
    return this.shakeOffset;
  }

  getVignetteAlpha(): number {
    return this.vignetteAlpha;
  }

  getZoomScale(): number {
    return 1 + this.zoomPulse;
  }

  renderWorldEffects(ctx: CanvasRenderingContext2D, shaftWidth: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      const progress = 1 - sw.life / sw.maxLife;
      const radius = sw.maxRadius * progress;
      ctx.globalAlpha = (1 - progress) * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 4.5 * (1 - progress) + 1.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = 0; i < LASER_POOL_SIZE; i++) {
      const lb = this.laserBeams[i];
      if (!lb.active) continue;
      const alpha = lb.life / lb.maxLife;
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = lb.color;
      ctx.fillRect(0, lb.y - 12 * alpha, shaftWidth, 24 * alpha);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, lb.y - 3.5 * alpha, shaftWidth, 7 * alpha);
    }

    // Cleave / Crit Crescent Slash Arcs
    ctx.lineCap = 'round';
    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      const sa = this.slashArcs[i];
      if (!sa.active) continue;
      const t = 1 - sa.life / sa.maxLife;
      const alpha = sa.life / sa.maxLife;
      const r = sa.radius * (0.75 + t * 0.45);
      ctx.save();
      ctx.translate(sa.x, sa.y);
      ctx.rotate(sa.angle);
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = sa.color;
      ctx.lineWidth = 6 * alpha + 1;
      ctx.beginPath();
      ctx.arc(0, 0, r, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2 * alpha;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, -0.7, 0.7);
      ctx.stroke();
      ctx.restore();
    }

    // Geode / Core Crystal Bolts
    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      const cb = this.crystalBolts[i];
      if (!cb.active) continue;
      const alpha = cb.life / cb.maxLife;
      const mx = (cb.x1 + cb.x2) * 0.5 + (cb.y1 - cb.y2) * 0.08;
      const my = (cb.y1 + cb.y2) * 0.5 + (cb.x2 - cb.x1) * 0.08;
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = cb.color;
      ctx.lineWidth = 4.5 * alpha + 1;
      ctx.beginPath();
      ctx.moveTo(cb.x1, cb.y1);
      ctx.quadraticCurveTo(mx, my, cb.x2, cb.y2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * alpha;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cb.x2, cb.y2, 5.5 * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  clear(): void {
    this.hitStopTimer = 0;
    this.shakeMagnitude = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.vignetteAlpha = 0;
    this.zoomPulse = 0;
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      this.shockwaves[i].active = false;
    }
    for (let i = 0; i < LASER_POOL_SIZE; i++) {
      this.laserBeams[i].active = false;
    }
    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      this.slashArcs[i].active = false;
    }
    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      this.crystalBolts[i].active = false;
    }
  }
}
