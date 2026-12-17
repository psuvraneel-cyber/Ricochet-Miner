import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const rootDir = process.cwd();
const resDir = path.join(rootDir, 'android/app/src/main/res');
const storeDir = path.join(rootDir, 'play-store-assets');
const emblemPath = path.join(rootDir, 'src/assets/logo_emblem.webp');
const flankPath = path.join(rootDir, 'src/assets/env_flank_b1.webp');
const homepageBgPath = path.join(rootDir, 'src/assets/ui_homepage_bg.webp');

if (!fs.existsSync(emblemPath)) {
  throw new Error(`Missing source emblem artwork at ${emblemPath}`);
}
if (!fs.existsSync(resDir)) {
  throw new Error(`Missing android/ res directory at ${resDir}. Run npx cap add android first.`);
}

fs.mkdirSync(storeDir, { recursive: true });

// 1. Update adaptive launcher background color to rich dark cavern (#181210)
fs.writeFileSync(
  path.join(resDir, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#181210</color>\n</resources>\n`
);

// Check also drawable/ic_launcher_background.xml
const bgXmlPath = path.join(resDir, 'drawable/ic_launcher_background.xml');
if (fs.existsSync(bgXmlPath)) {
  fs.writeFileSync(
    bgXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android">\n    <solid android:color="#181210"/>\n</shape>\n`
  );
}

const emblemMeta = await sharp(emblemPath).metadata();
console.log(`Source emblem: ${emblemMeta.width}x${emblemMeta.height}`);

const MIPMAPS = [
  { density: 'mdpi', legacy: 48, fg: 108 },
  { density: 'hdpi', legacy: 72, fg: 162 },
  { density: 'xhdpi', legacy: 96, fg: 216 },
  { density: 'xxhdpi', legacy: 144, fg: 324 },
  { density: 'xxxhdpi', legacy: 192, fg: 432 },
];

async function makeBackgroundCanvas(size) {
  const svg = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="g" cx="50%" cy="45%" r="65%">
          <stop offset="0%" stop-color="#3a281d"/>
          <stop offset="70%" stop-color="#1a1310"/>
          <stop offset="100%" stop-color="#090d16"/>
        </radialGradient>
      </defs>
      <rect width="${size}" height="${size}" fill="url(#g)"/>
    </svg>`
  );
  return sharp(svg).png().toBuffer();
}

for (const m of MIPMAPS) {
  const dir = path.join(resDir, `mipmap-${m.density}`);
  fs.mkdirSync(dir, { recursive: true });

  // Adaptive foreground (kept within 66% safe area of 108dp grid)
  const fgInner = Math.round(m.fg * 0.68);
  const fgOverlay = await sharp(emblemPath)
    .resize(fgInner, fgInner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: m.fg,
      height: m.fg,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: fgOverlay, gravity: 'center' }])
    .png()
    .toFile(path.join(dir, 'ic_launcher_foreground.png'));

  // Legacy square icon
  const bg = await makeBackgroundCanvas(m.legacy);
  const legInner = Math.round(m.legacy * 0.84);
  const legOverlay = await sharp(emblemPath)
    .resize(legInner, legInner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp(bg)
    .composite([{ input: legOverlay, gravity: 'center' }])
    .png()
    .toFile(path.join(dir, 'ic_launcher.png'));

  // Legacy round icon (masked to circle)
  const circleMask = Buffer.from(
    `<svg width="${m.legacy}" height="${m.legacy}"><circle cx="${m.legacy / 2}" cy="${m.legacy / 2}" r="${m.legacy / 2}" fill="white"/></svg>`
  );
  const squareBuf = await fs.promises.readFile(path.join(dir, 'ic_launcher.png'));
  await sharp(squareBuf)
    .composite([{ input: circleMask, blend: 'dest-in' }])
    .png()
    .toFile(path.join(dir, 'ic_launcher_round.png'));
}

// 2. Splash screens (dark cavern background + centered emblem)
const SPLASHES = [
  { folder: 'drawable', w: 480, h: 320 },
  { folder: 'drawable-port-mdpi', w: 320, h: 480 },
  { folder: 'drawable-port-hdpi', w: 480, h: 800 },
  { folder: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { folder: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { folder: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  { folder: 'drawable-land-mdpi', w: 480, h: 320 },
  { folder: 'drawable-land-hdpi', w: 800, h: 480 },
  { folder: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { folder: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { folder: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
];

for (const s of SPLASHES) {
  const dir = path.join(resDir, s.folder);
  fs.mkdirSync(dir, { recursive: true });
  const isLandscape = s.w > s.h;
  const logoSize = Math.round(Math.min(s.w, s.h) * (isLandscape ? 0.36 : 0.48));
  const emblemBuf = await sharp(emblemPath)
    .resize(logoSize, logoSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  if (fs.existsSync(homepageBgPath)) {
    if (isLandscape) {
      const stageW = Math.min(s.w, Math.round(s.h * (9 / 16)));
      const stageBuf = await sharp(homepageBgPath)
        .resize(stageW, s.h, { fit: 'cover', position: 'center' })
        .png()
        .toBuffer();
      const baseBg = await makeBackgroundCanvas(Math.max(s.w, s.h)).then((b) =>
        sharp(b).resize(s.w, s.h, { fit: 'cover' }).png().toBuffer()
      );
      await sharp(baseBg)
        .composite([
          { input: stageBuf, left: Math.round((s.w - stageW) / 2), top: 0 },
          { input: emblemBuf, left: Math.round((s.w - logoSize) / 2), top: Math.round(s.h * 0.06) },
        ])
        .png()
        .toFile(path.join(dir, 'splash.png'));
    } else {
      const portBg = await sharp(homepageBgPath)
        .resize(s.w, s.h, { fit: 'cover', position: 'center' })
        .png()
        .toBuffer();
      await sharp(portBg)
        .composite([
          { input: emblemBuf, left: Math.round((s.w - logoSize) / 2), top: Math.round(s.h * 0.05) },
        ])
        .png()
        .toFile(path.join(dir, 'splash.png'));
    }
    continue;
  }

  const gradSvg = Buffer.from(
    `<svg width="${s.w}" height="${s.h}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="sg" cx="50%" cy="48%" r="70%">
          <stop offset="0%" stop-color="#291d16"/>
          <stop offset="65%" stop-color="#120d0a"/>
          <stop offset="100%" stop-color="#090d16"/>
        </radialGradient>
      </defs>
      <rect width="${s.w}" height="${s.h}" fill="url(#sg)"/>
    </svg>`
  );

  await sharp(gradSvg)
    .composite([{ input: emblemBuf, gravity: 'center' }])
    .png()
    .toFile(path.join(dir, 'splash.png'));
}

// 3. Google Play Console High-Res Icon (512x512 PNG)
const storeBg = await makeBackgroundCanvas(512);
const storeEmblem = await sharp(emblemPath)
  .resize(420, 420, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();
await sharp(storeBg)
  .composite([{ input: storeEmblem, gravity: 'center' }])
  .png()
  .toFile(path.join(storeDir, 'store_icon_512.png'));

// 4. Google Play Console Feature Graphic (1024x500 PNG)
const featureBgSvg = Buffer.from(
  `<svg width="1024" height="500" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="fgbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1a1310"/>
        <stop offset="50%" stop-color="#2d1f16"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="48%" r="48%">
        <stop offset="0%" stop-color="rgba(251, 191, 36, 0.32)"/>
        <stop offset="100%" stop-color="rgba(251, 191, 36, 0)"/>
      </radialGradient>
    </defs>
    <rect width="1024" height="500" fill="url(#fgbg)"/>
    <rect width="1024" height="500" fill="url(#glow)"/>
  </svg>`
);

const featureComposites = [];
if (fs.existsSync(flankPath)) {
  const flankTile = await sharp(flankPath)
    .resize(340, 500, { fit: 'cover' })
    .modulate({ brightness: 0.65 })
    .png()
    .toBuffer();
  const leftFadeMask = Buffer.from(
    `<svg width="340" height="500"><defs><linearGradient id="m" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="white" stop-opacity="0.95"/><stop offset="65%" stop-color="white" stop-opacity="0.65"/><stop offset="100%" stop-color="white" stop-opacity="0"/></linearGradient></defs><rect width="340" height="500" fill="url(#m)"/></svg>`
  );
  const leftSoft = await sharp(flankTile)
    .composite([{ input: leftFadeMask, blend: 'dest-in' }])
    .png()
    .toBuffer();
  const rightSoft = await sharp(leftSoft).flop().png().toBuffer();
  featureComposites.push({ input: leftSoft, left: 0, top: 0 });
  featureComposites.push({ input: rightSoft, left: 1024 - 340, top: 0 });
}

const featureEmblem = await sharp(emblemPath)
  .resize(460, 460, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();
featureComposites.push({ input: featureEmblem, gravity: 'center' });

await sharp(featureBgSvg)
  .composite(featureComposites)
  .png()
  .toFile(path.join(storeDir, 'feature_graphic_1024x500.png'));

console.log('[PASS] Generated Android mipmaps, splash screens, store_icon_512.png, and feature_graphic_1024x500.png.');
