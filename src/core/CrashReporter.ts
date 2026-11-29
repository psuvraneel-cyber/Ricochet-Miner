/**
 * Lightweight crash/exception recorder. Keeps the last N errors in localStorage so field
 * failures (mobile OOM precursors, unhandled promise rejections) are inspectable via the
 * debug overlay or devtools, and lets boot failures surface a retry screen instead of a
 * frozen black canvas.
 */
export const CRASH_LOG_KEY = 'ricochet_miner_errlog';
const MAX_ENTRIES = 20;

export interface CrashEntry {
  t: number;
  kind: 'error' | 'rejection' | 'boot';
  msg: string;
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function describeError(err: unknown): string {
  if (err instanceof Error) {
    const stack = err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : '';
    return `${err.name}: ${err.message}${stack ? ` @ ${stack}` : ''}`.slice(0, 400);
  }
  try {
    return String(err).slice(0, 400);
  } catch {
    return 'unknown error';
  }
}

export function readCrashLog(): CrashEntry[] {
  const store = safeStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(CRASH_LOG_KEY);
    const parsed = raw ? (JSON.parse(raw) as CrashEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordCrash(kind: CrashEntry['kind'], err: unknown): void {
  const entry: CrashEntry = { t: Date.now(), kind, msg: describeError(err) };
  try {
    console.warn(`[RicochetMiner] ${kind}: ${entry.msg}`);
  } catch {
    // ignore
  }
  const store = safeStorage();
  if (!store) return;
  try {
    const log = readCrashLog();
    log.push(entry);
    store.setItem(CRASH_LOG_KEY, JSON.stringify(log.slice(-MAX_ENTRIES)));
  } catch {
    // Quota / private mode: telemetry is best-effort
  }
}

let installed = false;

export function installCrashReporter(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e: ErrorEvent) => {
    recordCrash('error', e.error ?? e.message);
  });
  window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    recordCrash('rejection', e.reason);
  });
}

export function showFatalRetryScreen(): void {
  if (typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#090d16;color:#f8fafc;font:700 16px system-ui,sans-serif;text-align:center;padding:24px;';
  const msg = document.createElement('div');
  msg.textContent = 'Something went wrong while loading.';
  const btn = document.createElement('button');
  btn.textContent = 'Tap to retry';
  btn.style.cssText =
    'pointer-events:auto;font:800 16px system-ui,sans-serif;padding:12px 22px;border-radius:12px;border:3px solid #1a1310;background:#22c55e;color:#fff;';
  btn.addEventListener('click', () => {
    window.location.reload();
  });
  el.append(msg, btn);
  document.body.appendChild(el);
}
