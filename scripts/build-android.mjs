import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const action = process.argv[2] || 'sync';

function detectAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null,
    process.env.HOME ? path.join(process.env.HOME, 'Android', 'Sdk') : null,
  ].filter(Boolean);

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'platforms'))) return dir;
  }
  return null;
}

function detectJava17Home() {
  const candidates = [
    process.env.JAVA_HOME_17,
    'C:\\Program Files\\Microsoft\\jdk-17.0.18.8-hotspot',
    process.env.JAVA_HOME,
  ].filter(Boolean);
  for (const dir of candidates) {
    const exe = path.join(dir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    if (fs.existsSync(exe)) return dir;
  }
  return null;
}

function run(cmd, cwd = rootDir, extraEnv = {}) {
  execSync(cmd, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
}

function syncWebAndCapacitor(extraEnv = {}) {
  const resolvedUseTest = extraEnv.VITE_ADMOB_USE_TEST_UNITS ?? process.env.VITE_ADMOB_USE_TEST_UNITS ?? 'false';
  const modeLabel = resolvedUseTest === 'true' ? 'Google TEST Ad Units' : 'PRODUCTION AdMob Units';
  console.log(`\n=== Building Android Web Bundle (${modeLabel}) & Syncing Capacitor ===`);
  run('npx vite build --mode android', rootDir, extraEnv);
  run('npx cap sync android', rootDir, extraEnv);
}

function buildGradle(task) {
  if (!fs.existsSync(androidDir)) {
    throw new Error('android/ project missing. Run `npx cap add android` first.');
  }
  const sdk = detectAndroidSdk();
  const javaHome = detectJava17Home();
  const env = {};
  if (sdk) {
    env.ANDROID_HOME = sdk;
    env.ANDROID_SDK_ROOT = sdk;
    const localPropsPath = path.join(androidDir, 'local.properties');
    if (!fs.existsSync(localPropsPath)) {
      const escaped = sdk.replace(/\\/g, '\\\\');
      fs.writeFileSync(localPropsPath, `sdk.dir=${escaped}\n`);
    }
  }
  if (javaHome) {
    env.JAVA_HOME = javaHome;
  }

  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  console.log(`\n=== Running Gradle ${task} ===`);
  run(`${gradlew} ${task} --no-daemon`, androidDir, env);
}

if (action === 'sync') {
  syncWebAndCapacitor();
} else if (action === 'apk') {
  syncWebAndCapacitor({
    VITE_ADMOB_USE_TEST_UNITS: process.env.VITE_ADMOB_USE_TEST_UNITS ?? 'true',
  });
  buildGradle('assembleDebug');
  const apkPath = path.join(androidDir, 'app/build/outputs/apk/debug/app-debug.apk');
  if (fs.existsSync(apkPath)) {
    const kb = (fs.statSync(apkPath).size / 1024).toFixed(1);
    console.log(`[PASS] Debug APK ready (${kb} KB): ${apkPath}`);
  }
} else if (action === 'aab') {
  syncWebAndCapacitor({
    VITE_ADMOB_USE_TEST_UNITS: process.env.VITE_ADMOB_USE_TEST_UNITS ?? 'false',
  });
  const hasKeystore = fs.existsSync(path.join(androidDir, 'keystore.properties'));
  if (!hasKeystore) {
    console.warn(
      '[WARN] android/keystore.properties not found — building unsigned bundleRelease. Copy android/keystore.properties.example or run `npm run android:keygen` before uploading to Play Console.'
    );
  }
  buildGradle('bundleRelease');
  const aabPath = path.join(androidDir, 'app/build/outputs/bundle/release/app-release.aab');
  if (fs.existsSync(aabPath)) {
    const kb = (fs.statSync(aabPath).size / 1024).toFixed(1);
    console.log(`[PASS] Release AAB ready (${kb} KB): ${aabPath}`);
  }
} else if (action === 'keygen') {
  const jksPath = path.join(androidDir, 'app', 'upload-keystore.jks');
  if (fs.existsSync(jksPath)) {
    console.log(`Keystore already exists at: ${jksPath}`);
    process.exit(0);
  }
  const javaHome = detectJava17Home();
  const keytool = javaHome
    ? `"${path.join(javaHome, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool')}"`
    : 'keytool';
  console.log(`Generating Play Store upload keystore at: ${jksPath}`);
  run(
    `${keytool} -genkey -v -keystore "${jksPath}" -keyalg RSA -keysize 2048 -validity 10000 -alias ricochet-upload`
  );
  console.log('Now copy android/keystore.properties.example to android/keystore.properties with your chosen passwords.');
} else {
  throw new Error(`Unknown build-android action: ${action} (expected sync|apk|aab|keygen)`);
}
