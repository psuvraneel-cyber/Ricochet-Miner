import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist', 'standalone');
const OUT_DIR = path.join(ROOT, 'play-store-assets', 'screenshots');
const SAVE_KEY = 'ricochet_miner_save_v1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const fullPath = path.join(rootDir, rel);
      if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function buildSaveData(overrides = {}) {
  const now = Date.now();
  const todayUtc = new Date(now).toISOString().slice(0, 10);
  return {
    version: 1,
    saveTimestamp: now,
    coins: 12450,
    totalCoinsEarned: 85000,
    shards: 14,
    prestigeLevel: 0,
    relicGems: 0,
    ascensionTier: 0,
    ascensionRecords: [],
    unlockedAchievements: [],
    claimedAchievements: [],
    runsCompleted: 14,
    recentRunEarnings: [900, 1100, 1400],
    recentRunCoinsPerMin: 800,
    maxDepthMeters: 492,
    unlockedBiomeIndex: 2,
    selectedBiomeIndex: 0,
    bossGateHpByBiome: {},
    upgrades: {
      damage: 4,
      bounces: 4,
      multiorb: 3,
      orbsize: 2,
      luck: 4,
      orevalue: 3,
      ...overrides.upgrades,
    },
    unlockedSkins: ['steel_sawblade', 'copper_gear', 'emerald_buzzsaw', 'magma_cutter', 'frost_star'],
    equippedSkin: 'magma_cutter',
    skinRvProgress: {},
    overdrivePasses: 0,
    stats: {
      tntDetonated: 28,
      bumpersHit: 42,
      blocksDestroyed: 412,
      vaultsBroken: 5,
      maxBounceCombo: 34,
      runsCompleted: 14,
      ...overrides.stats,
    },
    loginStreak: {
      day: 3,
      lastClaimDate: todayUtc,
      claimedToday: true,
    },
    dailyQuests: {
      dateKey: todayUtc,
      quests: [],
      megaChestClaimed: false,
    },
    settings: {
      muted: true,
      sfxMuted: false,
      musicMuted: false,
      musicVolume: 'high',
      aimMode: 'slingshot',
      localeOverride: 'en',
      ...overrides.settings,
    },
    ftueDone: true,
    lastActiveTimestamp: now,
    ...overrides,
    ...(overrides.upgrades
      ? {
          upgrades: {
            damage: 4,
            bounces: 4,
            multiorb: 3,
            orbsize: 2,
            luck: 4,
            orevalue: 3,
            ...overrides.upgrades,
          },
        }
      : {}),
  };
}

async function createSeededContext(browser, width, height, deviceScaleFactor, saveOverrides) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor,
  });
  const saveJson = JSON.stringify(buildSaveData(saveOverrides));
  await context.addInitScript(
    ({ key, val }) => {
      try {
        window.localStorage.setItem(key, val);
      } catch {
        // ignore
      }
      const injectCursorCss = () => {
        if (!document.head) return;
        const st = document.createElement('style');
        st.textContent = 'html, body, canvas, * { cursor: none !important; }';
        document.head.appendChild(st);
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectCursorCss, { once: true });
      } else {
        injectCursorCss();
      }
    },
    { key: SAVE_KEY, val: saveJson }
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  return { context, page, pageErrors };
}

async function openGamePage(page, url, enterGameplay = true) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: 'html, body, canvas, * { cursor: none !important; }' });
  await page.waitForSelector('#game-canvas', { state: 'visible', timeout: 10000 });
  if (enterGameplay) {
    const playBtn = page.locator('[data-title="play"]');
    if (await playBtn.isVisible().catch(() => false)) {
      await playBtn.click({ force: true });
      await page.waitForTimeout(300);
    }
    await page.waitForSelector('[data-hud="shop"]', { state: 'visible', timeout: 10000 });
  }
}

async function clickSafe(page, selector) {
  const loc = page.locator(selector).first();
  await loc.waitFor({ state: 'visible', timeout: 8000 });
  await loc.click({ force: true });
}

async function smoothSlingshotRelease(page, fromX, fromY, toX, toY, steps = 12) {
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  await page.mouse.move(toX, toY, { steps });
  await page.waitForTimeout(160);
  await page.mouse.up();
}

async function dismissPerkDraftIfOpen(page) {
  const perk = page.locator('[data-perk]').first();
  if (await perk.isVisible().catch(() => false)) {
    await perk.click({ force: true }).catch(() => {});
    await page.waitForTimeout(120);
    return true;
  }
  return false;
}

async function saveVerifiedPng(bufOrPage, outFile, expectedW, expectedH) {
  const buf = Buffer.isBuffer(bufOrPage) ? bufOrPage : await bufOrPage.screenshot();
  await sharp(buf).removeAlpha().png({ compressionLevel: 9 }).toFile(outFile);
  const meta = await sharp(outFile).metadata();
  if (meta.width !== expectedW || meta.height !== expectedH) {
    throw new Error(`${path.basename(outFile)} expected ${expectedW}x${expectedH}, got ${meta.width}x${meta.height}`);
  }
  const kb = (fs.statSync(outFile).size / 1024).toFixed(1);
  console.log(`[PASS] ${path.basename(outFile)}: ${meta.width}x${meta.height} (${kb} KB)`);
}

async function capturePortraitSet(browser, url, opts) {
  const { prefix, vw, vh, scale } = opts;
  const targetW = vw * scale;
  const targetH = vh * scale;

  // 0. Homepage (phone)
  if (prefix === 'phone') {
    const { context, page, pageErrors } = await createSeededContext(browser, vw, vh, scale, {
      coins: 18500,
      shards: 14,
      maxDepthMeters: 492,
      unlockedBiomeIndex: 2,
    });
    await openGamePage(page, url, false);
    await page.waitForTimeout(450);
    await saveVerifiedPng(page, path.join(OUT_DIR, `${prefix}_00_homepage.png`), targetW, targetH);
    if (pageErrors.length) throw new Error(`${prefix}_00 errors: ${pageErrors.join('; ')}`);
    await context.close();
  }

  // 1. Live Title / Shaft View
  {
    const { context, page, pageErrors } = await createSeededContext(browser, vw, vh, scale, {
      maxDepthMeters: 492,
      ascensionTier: 1,
      ascensionRecords: [
        { tier: 1, titleKey: 'asc_tier_1_title', blocksSmashed: 412, maxCombo: 64, timestamp: Date.now() - 3600000 },
      ],
      unlockedBiomeIndex: 2,
    });
    await openGamePage(page, url);
    await page.waitForTimeout(600);
    await saveVerifiedPng(page, path.join(OUT_DIR, `${prefix}_01_live_shaft.png`), targetW, targetH);
    if (pageErrors.length) throw new Error(`${prefix}_01 errors: ${pageErrors.join('; ')}`);
    await context.close();
  }

  // 2. Mid-run Ricochet + TNT Burst
  {
    const { context, page, pageErrors } = await createSeededContext(browser, vw, vh, scale, {
      unlockedBiomeIndex: 1,
      selectedBiomeIndex: 0,
      equippedSkin: 'magma_cutter',
      upgrades: { damage: 4, bounces: 5, multiorb: 3, orbsize: 3, luck: 5, orevalue: 3 },
    });
    await openGamePage(page, url);
    await page.waitForTimeout(350);
    await smoothSlingshotRelease(page, vw * 0.5, vh * 0.36, vw * 0.5 + 14, vh * 0.36 - 95, 10);

    let bestBuf = null;
    let bestScore = -1;
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(115);
      const buf = await page.screenshot();
      const stats = await sharp(buf).stats();
      const score = stats.channels[0].stdev + stats.channels[1].stdev + stats.channels[2].stdev;
      if (score > bestScore) {
        bestScore = score;
        bestBuf = buf;
      }
    }
    await saveVerifiedPng(bestBuf, path.join(OUT_DIR, `${prefix}_02_ricochet_tnt.png`), targetW, targetH);
    if (pageErrors.length) throw new Error(`${prefix}_02 errors: ${pageErrors.join('; ')}`);
    await context.close();
  }

  // 3. Boss Gate Fight (phone set only, or both)
  if (prefix === 'phone') {
    const { context, page, pageErrors } = await createSeededContext(browser, vw, vh, scale, {
      unlockedBiomeIndex: 0,
      selectedBiomeIndex: 0,
      equippedSkin: 'frost_star',
      upgrades: { damage: 14, bounces: 16, multiorb: 4, orbsize: 4, luck: 4, orevalue: 4 },
    });
    await openGamePage(page, url);
    await page.waitForTimeout(350);
    await smoothSlingshotRelease(page, vw * 0.5, vh * 0.36, vw * 0.5 - 8, vh * 0.36 - 98, 8);
    await page.waitForTimeout(150);
    const speedBtn = page.locator('[data-hud="speed"]');
    if (await speedBtn.isVisible().catch(() => false)) {
      await speedBtn.click({ force: true });
    }

    let captured = false;
    for (let i = 0; i < 90; i++) {
      await page.waitForTimeout(120);
      await dismissPerkDraftIfOpen(page);
      const gateVisible = await page.evaluate(() => {
        const el = document.querySelector('.rm-gate-hp-bar');
        return Boolean(el && getComputedStyle(el).display !== 'none');
      });
      if (gateVisible) {
        await page.waitForTimeout(220);
        await dismissPerkDraftIfOpen(page);
        await saveVerifiedPng(page, path.join(OUT_DIR, `${prefix}_03_boss_gate.png`), targetW, targetH);
        captured = true;
        break;
      }
      const relaunch = page.locator('[data-act="relaunch"]');
      if (await relaunch.isVisible().catch(() => false)) {
        await relaunch.click({ force: true });
        await page.waitForTimeout(200);
        await smoothSlingshotRelease(page, vw * 0.5, vh * 0.36, vw * 0.5 + 10, vh * 0.36 - 98, 8);
      }
    }
    if (!captured) {
      throw new Error(`${prefix}_03_boss_gate.png failed to reach active Boss Gate`);
    }
    if (pageErrors.length) throw new Error(`${prefix}_03 errors: ${pageErrors.join('; ')}`);
    await context.close();
  }

  // 4. Upgrades Shop
  {
    const { context, page, pageErrors } = await createSeededContext(browser, vw, vh, scale, {
      coins: 18500,
      shards: 14,
      unlockedBiomeIndex: 3,
      equippedSkin: 'magma_cutter',
    });
    await openGamePage(page, url);
    await page.waitForTimeout(300);
    await clickSafe(page, '[data-hud="shop"]');
    await page.waitForTimeout(300);
    await saveVerifiedPng(page, path.join(OUT_DIR, `${prefix}_04_shop_upgrades.png`), targetW, targetH);
    if (prefix === 'phone') {
      await clickSafe(page, '[data-tab="skins"]');
      await page.waitForTimeout(300);
      await saveVerifiedPng(page, path.join(OUT_DIR, `${prefix}_05_shop_skins.png`), targetW, targetH);
    }
    if (pageErrors.length) throw new Error(`${prefix} shop errors: ${pageErrors.join('; ')}`);
    await context.close();
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log('Building standalone production bundle for Play Store screenshots...');
  execSync('npm run build:standalone', { cwd: ROOT, stdio: 'inherit' });

  const { server, url } = await startStaticServer(DIST_DIR);
  const browser = await chromium.launch({ headless: true });

  try {
    // Phone Portrait: 1080x1920 (540x960 @ 2x)
    await capturePortraitSet(browser, url, { prefix: 'phone', vw: 540, vh: 960, scale: 2 });
    // Tablet Portrait: 1200x1920 (600x960 @ 2x)
    await capturePortraitSet(browser, url, { prefix: 'tablet', vw: 600, vh: 960, scale: 2 });
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
