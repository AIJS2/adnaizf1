const UPSTREAM_HOST = 'physics-peter-var-jim.trycloudflare.com';
const UPSTREAM_ORIGIN = `https://${UPSTREAM_HOST}`;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://adnaiz.xyz',
  'https://www.adnaiz.xyz',
  'https://adnaizf1.netlify.app',
];

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const UPSTREAM_TIMEOUT_MS = 25_000;

function getAllowedOrigins(env) {
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  const extra = typeof env?.EXTRA_ALLOWED_ORIGINS === 'string' ? env.EXTRA_ALLOWED_ORIGINS : '';
  for (const item of extra.split(',')) {
    const trimmed = item.trim();
    if (trimmed) allowed.add(trimmed);
  }
  return allowed;
}

function resolveCorsOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  return getAllowedOrigins(env).has(origin) ? origin : null;
}

function applyCorsHeaders(headers, corsOrigin) {
  headers.set('Vary', 'Origin');
  if (corsOrigin) {
    headers.set('Access-Control-Allow-Origin', corsOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Accept, Accept-Language, Content-Type');
    headers.set('Access-Control-Max-Age', '86400');
  } else {
    headers.delete('Access-Control-Allow-Origin');
  }
}

function jsonError(status, message, corsOrigin) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  });
  applyCorsHeaders(headers, corsOrigin);
  return new Response(JSON.stringify({ error: message }), { status, headers });
}

export default {
  async fetch(request, env) {
    const corsOrigin = resolveCorsOrigin(request, env);
    const hasOriginHeader = Boolean(request.headers.get('Origin'));

    if (request.method === 'OPTIONS') {
      if (hasOriginHeader && !corsOrigin) {
        return jsonError(403, 'Origin not allowed', null);
      }
      const headers = new Headers();
      applyCorsHeaders(headers, corsOrigin);
      return new Response(null, { status: 204, headers });
    }

    if (!ALLOWED_METHODS.has(request.method)) {
      return jsonError(405, 'Method not allowed on public edge proxy', corsOrigin);
    }

    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/clear_cache')) {
      return jsonError(403, 'Admin endpoint is not exposed publicly', corsOrigin);
    }

    if (UPSTREAM_HOST.endsWith('.smolmachines.com') && !env?.SMOL_SHARE_TOKEN) {
      return jsonError(503, 'Upstream proxy is not configured', corsOrigin);
    }

    // Strip cache-busting admin query parameter from public traffic
    url.searchParams.delete('refresh');
    const upstreamUrl = `${UPSTREAM_ORIGIN}${url.pathname}${url.search}`;

    const upstreamHeaders = new Headers(request.headers);
    upstreamHeaders.set('Host', UPSTREAM_HOST);
    if (UPSTREAM_HOST.endsWith('.smolmachines.com') && env?.SMOL_SHARE_TOKEN) {
      upstreamHeaders.set('Cookie', `smol_share=${env.SMOL_SHARE_TOKEN}`);
    } else {
      upstreamHeaders.delete('cookie');
    }
    // Strip spoofable forwarding and admin headers
    upstreamHeaders.delete('x-api-key');
    upstreamHeaders.delete('x-real-ip');
    upstreamHeaders.delete('x-forwarded-for');
    upstreamHeaders.delete('x-client-ip');
    upstreamHeaders.delete('x-edge-proxy-secret');

    const cfIp = request.headers.get('CF-Connecting-IP');
    if (cfIp) {
      upstreamHeaders.set('X-Client-IP', cfIp);
    }
    if (env.EDGE_PROXY_SECRET) {
      upstreamHeaders.set('X-Edge-Proxy-Secret', env.EDGE_PROXY_SECRET);
    }

    const isWebSocket = (request.headers.get('Upgrade') || '').toLowerCase() === 'websocket';
    const fetchInit = {
      method: request.method,
      headers: upstreamHeaders,
      redirect: 'manual',
    };
    if (!isWebSocket && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      fetchInit.signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
    }

    let upstreamResp;
    try {
      upstreamResp = await fetch(upstreamUrl, fetchInit);
    } catch (err) {
      const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return jsonError(
        isTimeout ? 504 : 502,
        isTimeout ? 'Upstream API timed out' : 'Upstream API unreachable',
        corsOrigin,
      );
    }

    if (isWebSocket && upstreamResp.status === 101) {
      return upstreamResp;
    }

    const respHeaders = new Headers(upstreamResp.headers);
    respHeaders.delete('via');
    respHeaders.delete('set-cookie');
    applyCorsHeaders(respHeaders, corsOrigin);

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      statusText: upstreamResp.statusText,
      headers: respHeaders,
    });
  },
};
