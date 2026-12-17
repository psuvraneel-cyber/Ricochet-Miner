import { isAndroidBuild } from './AndroidBridge';

export interface PlayGamesStatus {
  available: boolean;
  configured: boolean;
  signedIn: boolean;
  playerName?: string;
}

interface PlayGamesCloudNativePlugin {
  getStatus(): Promise<{ configured: boolean; signedIn: boolean; playerName?: string }>;
  signIn(): Promise<{ configured: boolean; signedIn: boolean; playerName?: string }>;
  saveSnapshot(opts: { data: string; description: string; playedTimeMs: number }): Promise<{ saved: boolean }>;
  loadSnapshot(): Promise<{ data: string | null }>;
}

let cachedPlugin: PlayGamesCloudNativePlugin | null = null;
let lastStatus: PlayGamesStatus = { available: false, configured: false, signedIn: false };

async function getNativePlayGames(): Promise<PlayGamesCloudNativePlugin | null> {
  if (!isAndroidBuild()) return null;
  if (cachedPlugin) return cachedPlugin;
  try {
    const cap = await import('@capacitor/core');
    if (!cap.Capacitor.isNativePlatform()) return null;
    cachedPlugin = cap.registerPlugin<PlayGamesCloudNativePlugin>('PlayGamesCloud');
    return cachedPlugin;
  } catch {
    return null;
  }
}

export const PlayGamesService = {
  getCachedStatus(): PlayGamesStatus {
    return lastStatus;
  },

  async getStatus(): Promise<PlayGamesStatus> {
    const plugin = await getNativePlayGames();
    if (!plugin) {
      lastStatus = { available: false, configured: false, signedIn: false };
      return lastStatus;
    }
    try {
      const res = await plugin.getStatus();
      lastStatus = {
        available: true,
        configured: Boolean(res?.configured),
        signedIn: Boolean(res?.signedIn),
        playerName: res?.playerName,
      };
      return lastStatus;
    } catch {
      lastStatus = { available: false, configured: false, signedIn: false };
      return lastStatus;
    }
  },

  async signIn(): Promise<PlayGamesStatus> {
    const plugin = await getNativePlayGames();
    if (!plugin) {
      lastStatus = { available: false, configured: false, signedIn: false };
      return lastStatus;
    }
    try {
      const res = await plugin.signIn();
      lastStatus = {
        available: true,
        configured: Boolean(res?.configured),
        signedIn: Boolean(res?.signedIn),
        playerName: res?.playerName,
      };
      return lastStatus;
    } catch {
      return this.getStatus();
    }
  },

  async saveSnapshot(json: string, description: string, playedTimeMs: number = 0): Promise<boolean> {
    const plugin = await getNativePlayGames();
    if (!plugin) return false;
    try {
      const res = await plugin.saveSnapshot({
        data: json,
        description,
        playedTimeMs: Math.max(0, Math.round(playedTimeMs)),
      });
      return Boolean(res?.saved);
    } catch {
      return false;
    }
  },

  async loadSnapshot(): Promise<string | null> {
    const plugin = await getNativePlayGames();
    if (!plugin) return null;
    try {
      const res = await plugin.loadSnapshot();
      return typeof res?.data === 'string' && res.data.length > 0 ? res.data : null;
    } catch {
      return null;
    }
  },
};
