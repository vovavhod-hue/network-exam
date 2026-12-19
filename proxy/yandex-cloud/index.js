// Yandex Cloud Function (Node.js 22) — лёгкий reverse-proxy для Supabase без Cloudflare/VPN из РФ.
// ВАЖНО: секретов здесь нет! Авторизация и RLS полностью выполняются на стороне Supabase.

const UPSTREAM_ORIGIN = 'https://tzsombyfgkioybzsdhsc.supabase.co';

const ALLOWED_ORIGINS = new Set([
  'https://vovavhod-hue.github.io',
  'http://127.0.0.1:8769',
  'http://localhost:8769',
  'http://127.0.0.1:5500',
  'http://localhost:5500'
]);

const ALLOWED_PATH_PREFIXES = [
  '/auth/v1/',
  '/rest/v1/',
  '/functions/v1/exam-admin'
];

const FORWARD_REQ_HEADERS = [
  'apikey',
  'authorization',
  'content-type',
  'accept',
  'prefer',
  'range',
  'x-client-info',
  'x-supabase-api-version'
];

const FORWARD_RES_HEADERS = [
  'content-type',
  'content-range',
  'x-sb-error-code',
  'x-total-count'
];

function corsHeaders(reqOrigin) {
  const origin = ALLOWED_ORIGINS.has(reqOrigin)
    ? reqOrigin
    : 'https://vovavhod-hue.github.io';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
    'Access-Control-Allow-Headers': 'apikey, authorization, content-type, accept, prefer, range, x-client-info, x-supabase-api-version',
    'Access-Control-Expose-Headers': 'content-range, x-sb-error-code, x-total-count',
    'Access-Control-Max-Age': '3600',
    'Vary': 'Origin'
  };
}

function getHeader(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return Array.isArray(v) ? v.join(', ') : String(v ?? '');
  }
  return '';
}

function buildQueryString(event) {
  if (event.multiValueQueryStringParameters && Object.keys(event.multiValueQueryStringParameters).length) {
    const sp = new URLSearchParams();
    for (const [k, vals] of Object.entries(event.multiValueQueryStringParameters)) {
      if (Array.isArray(vals)) {
        for (const v of vals) sp.append(k, String(v));
      } else if (vals !== undefined && vals !== null) {
        sp.append(k, String(vals));
      }
    }
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
  }
  if (event.queryStringParameters && Object.keys(event.queryStringParameters).length) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(event.queryStringParameters)) {
      if (v !== undefined && v !== null) sp.append(k, String(v));
    }
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
  }
  return '';
}

function isAllowedPath(pathname) {
  if (!pathname || pathname.includes('..') || pathname.includes('\\')) return false;
  return ALLOWED_PATH_PREFIXES.some(prefix =>
    prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix || pathname.startsWith(prefix + '/')
  );
}

module.exports.handler = async function handler(event) {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  const reqOrigin = getHeader(event.headers, 'origin');
  const cors = corsHeaders(reqOrigin);

  // Instant CORS preflight
  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: cors, body: '' };
  }

  // Build normalized pathname
  const rawPath = String(event.path || '/');
  const pathname = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

  if (pathname === '/health') {
    return {
      statusCode: 200,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ ok: true, proxy: 'yandex-cloud' })
    };
  }

  if (!isAllowedPath(pathname)) {
    return {
      statusCode: 404,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ error: 'Not found' })
    };
  }

  const targetUrl = `${UPSTREAM_ORIGIN}${pathname}${buildQueryString(event)}`;
  const outHeaders = { 'accept-encoding': 'identity' };
  for (const h of FORWARD_REQ_HEADERS) {
    const val = getHeader(event.headers, h);
    if (val) outHeaders[h] = val;
  }

  let body;
  if (method !== 'GET' && method !== 'HEAD' && event.body) {
    body = event.isBase64Encoded ? Buffer.from(event.body, 'base64') : String(event.body);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(targetUrl, {
      method,
      headers: outHeaders,
      body,
      redirect: 'manual',
      signal: ctrl.signal
    });

    const text = method === 'HEAD' ? '' : await res.text();
    const resHeaders = { ...cors, 'Cache-Control': 'no-store' };
    for (const h of FORWARD_RES_HEADERS) {
      const val = res.headers.get(h);
      if (val) resHeaders[h] = val;
    }

    return {
      statusCode: res.status,
      headers: resHeaders,
      body: text
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        ok: false,
        error: err && err.name === 'AbortError' ? 'Upstream timeout' : 'Upstream error'
      })
    };
  } finally {
    clearTimeout(timer);
  }
};
