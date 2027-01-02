import { Capacitor } from '@capacitor/core';

let nativeFetchInstalled = false;

export function isCapacitorNativePlatform(): boolean {
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // Fallback to runtime global check below
  }
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  try {
    return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  } catch {
    return false;
  }
}

export function getNativeApiBaseUrl(): string {
  if (!isCapacitorNativePlatform()) return '';
  const raw = String(import.meta.env.VITE_API_BASE_URL || '').trim();
  return raw.replace(/\/+$/, '');
}

/**
 * Resolves relative `/api/...` paths to `VITE_API_BASE_URL` strictly inside
 * Capacitor native platforms. Returns `path` unchanged on Web.
 */
export function resolveApiUrl(path: string): string {
  if (!path.startsWith('/api/')) return path;
  const baseUrl = getNativeApiBaseUrl();
  if (!baseUrl) return path;
  return `${baseUrl}${path}`;
}

/**
 * Native-only fetch interceptor so bundled `dist/` assets in Capacitor Android
 * route relative `/api/...` requests to `VITE_API_BASE_URL` without modifying
 * Web `fetch` behavior or rewriting individual call sites.
 */
export function installNativeApiFetchInterceptor(): void {
  if (nativeFetchInstalled || typeof window === 'undefined') return;
  if (!isCapacitorNativePlatform()) return;

  const baseUrl = getNativeApiBaseUrl();
  if (!baseUrl) return;

  nativeFetchInstalled = true;
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string') {
      return originalFetch(resolveApiUrl(input), init);
    }
    if (input instanceof URL) {
      if (input.origin === window.location.origin && input.pathname.startsWith('/api/')) {
        return originalFetch(`${baseUrl}${input.pathname}${input.search}`, init);
      }
      return originalFetch(input, init);
    }
    if (typeof Request !== 'undefined' && input instanceof Request) {
      try {
        const parsed = new URL(input.url);
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
          const rewritten = `${baseUrl}${parsed.pathname}${parsed.search}`;
          return originalFetch(new Request(rewritten, input), init);
        }
      } catch {
        // Leave Request untouched if URL parsing fails
      }
    }
    return originalFetch(input, init);
  };
}
