export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  numericCoinTotal: number | null;
}

const TEXT_POOL_SIZE = 48;

function parseNumericPopup(text: string): number | null {
  if (!text.startsWith('+')) return null;
  const raw = text.slice(1).trim();
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export class FloatingTextPool {
  private pool: FloatingText[] = [];
  private cursor = 0;

  constructor() {
    for (let i = 0; i < TEXT_POOL_SIZE; i++) {
      this.pool.push({
        active: false,
        x: 0,
        y: 0,
        vy: -55,
        text: '',
        color: '#fbbf24',
        scale: 1,
        life: 0,
        maxLife: 0.75,
        numericCoinTotal: null,
      });
    }
  }

  spawn(x: number, y: number, text: string, color: string = '#fbbf24', scale: number = 1): void {
    const coinAmount = parseNumericPopup(text);

    // Coalesce fresh nearby "+N" coin popups so chain explosions stay legible instead of stacking 15 "+2"s
    if (coinAmount !== null) {
      for (let i = 0; i < TEXT_POOL_SIZE; i++) {
        const existing = this.pool[i];
        if (!existing.active || existing.numericCoinTotal === null) continue;
        if (existing.life < existing.maxLife * 0.62) continue;
        const dx = existing.x - x;
        const dy = existing.y - y;
        if (dx * dx + dy * dy <= 44 * 44) {
          existing.numericCoinTotal += coinAmount;
          existing.text = `+${existing.numericCoinTotal}`;
          existing.x = (existing.x + x) * 0.5;
          existing.y = Math.min(existing.y, y) - 2;
          existing.scale = Math.min(1.55, Math.max(existing.scale, scale) + 0.06);
          existing.life = Math.min(existing.maxLife, existing.life + 0.14);
          return;
        }
      }
    }

    // Stagger overlapping callouts cleanly vertically so CRIT / BOOM / BANK read distinctly
    let spawnY = y;
    let overlapCount = 0;
    for (let i = 0; i < TEXT_POOL_SIZE; i++) {
      const existing = this.pool[i];
      if (!existing.active || existing.life < existing.maxLife * 0.7) continue;
      if (Math.abs(existing.x - x) < 54 && Math.abs(existing.y - spawnY) < 20) {
        overlapCount++;
      }
    }
    if (overlapCount > 0) {
      spawnY -= Math.min(48, overlapCount * 16);
    }

    const item = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % TEXT_POOL_SIZE;
    item.active = true;
    item.x = x + (Math.random() - 0.5) * 14;
    item.y = spawnY;
    item.vy = -65;
    item.text = text;
    item.color = color;
    item.scale = scale;
    item.life = 0.75;
    item.maxLife = 0.75;
    item.numericCoinTotal = coinAmount;
  }

  update(dt: number): void {
    for (let i = 0; i < TEXT_POOL_SIZE; i++) {
      const t = this.pool[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.96;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < TEXT_POOL_SIZE; i++) {
      const t = this.pool[i];
      if (!t.active) continue;
      const elapsed = 1 - t.life / t.maxLife;
      const pop = elapsed < 0.16 ? 0.85 + (elapsed / 0.16) * 0.3 : 1.15 - (elapsed - 0.16) * 0.18;
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.45);
      ctx.globalAlpha = alpha;
      const fontSize = Math.round(16 * t.scale * pop);
      ctx.font = `700 ${fontSize}px 'Lilita One', 'Fredoka', system-ui, sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(24, 18, 16, 0.92)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    for (let i = 0; i < TEXT_POOL_SIZE; i++) {
      this.pool[i].active = false;
      this.pool[i].numericCoinTotal = null;
    }
  }
}
