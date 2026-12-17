declare const __DEV_MODE__: boolean;
declare const __PLATFORM__: string;

interface ImportMetaEnv {
  readonly VITE_ADMOB_APP_ID?: string;
  readonly VITE_ADMOB_BANNER_ID?: string;
  readonly VITE_ADMOB_INTERSTITIAL_ID?: string;
  readonly VITE_ADMOB_REWARDED_ID?: string;
  readonly VITE_ADMOB_REWARDED_INTERSTITIAL_ID?: string;
  readonly VITE_ADMOB_TEST_DEVICES?: string;
  readonly VITE_ADMOB_USE_TEST_UNITS?: string;
}
