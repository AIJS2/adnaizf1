// src/config.ts
// ---------------------------------------------------------------------------
// Global API & WebSocket endpoint configuration with strict URL normalization.
// In development, localhost is rewritten to 127.0.0.1 to avoid IPv6 ::1
// resolution delays on Windows when uvicorn binds to IPv4.
// ---------------------------------------------------------------------------

const rawApiUrl = import.meta.env.VITE_API_URL as string | undefined;

export function normalizeApiUrl(url: string, fallback = ''): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) return '';

  // Allow relative subpath prefixes (e.g. "/backend"), rejecting protocol-relative "//".
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return fallback;
    return trimmed;
  }

  const rewritten = trimmed.replace(
    /^(https?:\/\/)localhost(?=[:/]|$)/i,
    (_match, scheme: string) => `${scheme}127.0.0.1`,
  );

  try {
    const parsed = new URL(rewritten);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback;
    }
    return rewritten;
  } catch {
    return fallback;
  }
}

const defaultApiUrl = import.meta.env.DEV ? 'http://127.0.0.1:8000' : '';

export const API_URL = normalizeApiUrl(rawApiUrl ?? defaultApiUrl, defaultApiUrl);

/**
 * Build a safe `ws:` / `wss:` URL for `path`, supporting empty (same-origin),
 * relative proxy prefixes (`/backend`), and full origin/subpath `API_URL` values.
 */
export function buildWebSocketUrl(
  path: string,
  apiUrl: string = API_URL,
  origin: string = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8000',
): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const baseOrigin = origin || 'http://127.0.0.1:8000';

  let resolved: URL;
  if (!apiUrl) {
    resolved = new URL(cleanPath, baseOrigin);
  } else if (apiUrl.startsWith('/')) {
    const prefix = apiUrl.replace(/\/+$/, '');
    resolved = new URL(`${prefix}${cleanPath}`, baseOrigin);
  } else {
    const baseUrl = new URL(apiUrl, baseOrigin);
    const basePath = baseUrl.pathname.replace(/\/+$/, '');
    baseUrl.pathname = `${basePath}${cleanPath}`;
    baseUrl.search = '';
    baseUrl.hash = '';
    resolved = baseUrl;
  }

  resolved.protocol = resolved.protocol === 'https:' ? 'wss:' : 'ws:';
  return resolved.toString();
}

export function webSocketUrl(path: string): string {
  return buildWebSocketUrl(path);
}
