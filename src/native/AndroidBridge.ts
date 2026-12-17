export interface AndroidShellHooks {
  onAppBackground: () => void;
  onAppForeground: () => void;
  onBackButton: () => void;
  onBannerHeightChange?: (heightPx: number) => void;
}

export function isAndroidBuild(): boolean {
  return typeof __PLATFORM__ !== 'undefined' && __PLATFORM__ === 'android';
}

let hapticsModule: typeof import('@capacitor/haptics') | null = null;
let lastHapticMs = 0;
const MIN_HAPTIC_INTERVAL_MS = 48;

export async function setupAndroidShell(
  adapter: { setOnBannerHeightChange?: (cb: (h: number) => void) => void },
  hooks: AndroidShellHooks
): Promise<void> {
  if (!isAndroidBuild()) return;

  try {
    const cap = await import('@capacitor/core');
    if (!cap.Capacitor.isNativePlatform()) return;

    const applyBannerHeight = (heightPx: number) => {
      if (typeof document !== 'undefined') {
        const clean = Math.max(0, Math.round(heightPx));
        document.documentElement.style.setProperty('--rm-ad-banner-h', `${clean}px`);
        document.documentElement.classList.toggle('rm-android-banner', clean > 0);
        window.dispatchEvent(new Event('resize'));
      }
      hooks.onBannerHeightChange?.(heightPx);
    };

    adapter.setOnBannerHeightChange?.(applyBannerHeight);

    // Preload haptics module asynchronously (never blocks boot)
    import('@capacitor/haptics')
      .then((m) => {
        hapticsModule = m;
      })
      .catch(() => {});

    // Immersive dark status bar
    try {
      const { StatusBar, Style } = await import('@capacitor/status-bar');
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#090d16' });
      await StatusBar.hide();
    } catch {
      // StatusBar plugin optional / unavailable
    }

    // Native Android lifecycle & hardware Back button
    try {
      const { App } = await import('@capacitor/app');
      await App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          hooks.onAppBackground();
        } else {
          hooks.onAppForeground();
          import('@capacitor/status-bar')
            .then(({ StatusBar }) => StatusBar.hide().catch(() => {}))
            .catch(() => {});
        }
      });

      await App.addListener('backButton', () => {
        hooks.onBackButton();
      });
    } catch {
      // App plugin unavailable
    }
  } catch {
    // Non-native fallback
  }
}

export async function hideAndroidSplash(): Promise<void> {
  if (!isAndroidBuild()) return;
  try {
    const cap = await import('@capacitor/core');
    if (!cap.Capacitor.isNativePlatform()) return;
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // ignore
  }
}

export function triggerNativeHaptic(
  kind: 'light' | 'medium' | 'heavy' | 'success',
  enabled: boolean
): void {
  if (!enabled || !isAndroidBuild() || !hapticsModule) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - lastHapticMs < MIN_HAPTIC_INTERVAL_MS) return;
  lastHapticMs = now;

  try {
    const { Haptics, ImpactStyle, NotificationType } = hapticsModule;
    if (kind === 'success') {
      void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
      return;
    }
    const style =
      kind === 'heavy'
        ? ImpactStyle.Heavy
        : kind === 'medium'
        ? ImpactStyle.Medium
        : ImpactStyle.Light;
    void Haptics.impact({ style }).catch(() => {});
  } catch {
    // ignore
  }
}

export async function minimizeOrExitAndroidApp(): Promise<void> {
  if (!isAndroidBuild()) return;
  try {
    const { App } = await import('@capacitor/app');
    await App.minimizeApp();
  } catch {
    try {
      const { App } = await import('@capacitor/app');
      await App.exitApp();
    } catch {
      // ignore
    }
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isAndroidBuild()) {
    try {
      const cap = await import('@capacitor/core');
      if (cap.Capacitor.isNativePlatform()) {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url });
        return;
      }
    } catch {
      // Fall back to standard browser window
    }
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function saveNativePreference(key: string, value: string): Promise<void> {
  if (!isAndroidBuild()) return;
  try {
    const cap = await import('@capacitor/core');
    if (!cap.Capacitor.isNativePlatform()) return;
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.set({ key, value });
  } catch {
    // ignore
  }
}

export async function loadNativePreference(key: string): Promise<string | null> {
  if (!isAndroidBuild()) return null;
  try {
    const cap = await import('@capacitor/core');
    if (!cap.Capacitor.isNativePlatform()) return null;
    const { Preferences } = await import('@capacitor/preferences');
    const res = await Preferences.get({ key });
    return typeof res?.value === 'string' ? res.value : null;
  } catch {
    return null;
  }
}
