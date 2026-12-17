import { isAndroidBuild } from './AndroidBridge';

export const SKU_REMOVE_ADS = 'remove_ads';
export const DEFAULT_REMOVE_ADS_PRICE = '$1.99';

export interface RemoveAdsProductInfo {
  available: boolean;
  owned: boolean;
  checked: boolean;
  priceString: string;
}

export interface PurchaseRemoveAdsResult {
  purchased: boolean;
  canceled?: boolean;
  alreadyOwned?: boolean;
  pending?: boolean;
  error?: string;
}

export interface RestoreRemoveAdsResult {
  owned: boolean;
  checked: boolean;
  error?: string;
}

interface PlayBillingNativePlugin {
  getRemoveAdsInfo(): Promise<RemoveAdsProductInfo>;
  purchaseRemoveAds(): Promise<PurchaseRemoveAdsResult>;
  restoreRemoveAds(): Promise<RestoreRemoveAdsResult>;
}

let cachedPlugin: PlayBillingNativePlugin | null = null;
let cachedPriceString = DEFAULT_REMOVE_ADS_PRICE;

async function getNativeBilling(): Promise<PlayBillingNativePlugin | null> {
  if (!isAndroidBuild()) return null;
  if (cachedPlugin) return cachedPlugin;
  try {
    const cap = await import('@capacitor/core');
    if (!cap.Capacitor.isNativePlatform()) return null;
    cachedPlugin = cap.registerPlugin<PlayBillingNativePlugin>('PlayBilling');
    return cachedPlugin;
  } catch {
    return null;
  }
}

export const BillingService = {
  getCachedPriceString(): string {
    return cachedPriceString;
  },

  async getRemoveAdsInfo(): Promise<RemoveAdsProductInfo> {
    const plugin = await getNativeBilling();
    if (!plugin) {
      return {
        available: false,
        owned: false,
        checked: false,
        priceString: cachedPriceString,
      };
    }
    try {
      const res = await plugin.getRemoveAdsInfo();
      if (res?.priceString) cachedPriceString = res.priceString;
      return {
        available: Boolean(res?.available),
        owned: Boolean(res?.owned),
        checked: Boolean(res?.checked),
        priceString: res?.priceString || cachedPriceString,
      };
    } catch {
      return {
        available: false,
        owned: false,
        checked: false,
        priceString: cachedPriceString,
      };
    }
  },

  async purchaseRemoveAds(): Promise<PurchaseRemoveAdsResult> {
    const plugin = await getNativeBilling();
    if (!plugin) {
      return { purchased: false, error: 'Google Play Billing unavailable outside native Android' };
    }
    try {
      return await plugin.purchaseRemoveAds();
    } catch (err) {
      return {
        purchased: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },

  async restoreRemoveAds(): Promise<RestoreRemoveAdsResult> {
    const plugin = await getNativeBilling();
    if (!plugin) {
      return { owned: false, checked: false, error: 'Unavailable outside native Android' };
    }
    try {
      return await plugin.restoreRemoveAds();
    } catch (err) {
      return {
        owned: false,
        checked: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },
};
