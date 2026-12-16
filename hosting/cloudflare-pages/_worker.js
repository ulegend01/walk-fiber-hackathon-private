const API = 'https://pc.taildc88c4.ts.net';
const APK = 'https://drive.google.com/file/d/1lzCo9wXKj-QVzCrfwFg6o3P4428fd3pk/view';
const id = '[A-Za-z0-9_-]{1,100}';
const getRoutes = [
  /^\/health$/, /^\/v1\/(public\/campaigns|me|challenges|communities|community-discovery|claims)$/,
  new RegExp(`^/v1/challenges/${id}(?:/(?:participants|eligibility))?$`),
  new RegExp(`^/v1/communities/${id}(?:/members)?$`),
  /^\/c\/chl_[a-z0-9-]{8,80}$/,
];
const postRoutes = [
  /^\/v1\/(?:auth\/(?:register|login)|account\/password|sponsor\/challenges|communities|invitations\/accept)$/,
  new RegExp(`^/v1/challenges/${id}/(?:join|claim|verify-funding)$`),
  new RegExp(`^/v1/communities/${id}/(?:join|invitations)$`),
];
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
const json = (status, error) => new Response(JSON.stringify({ error }), { status, headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });

async function boundedBody(request) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader(); const chunks = []; let length = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    length += value.byteLength;
    if (length > 65536) { await reader.cancel(); throw new RangeError('Request too large'); }
    chunks.push(value);
  }
  const result = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
  return result;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url); const path = url.pathname;
    if (['GET', 'HEAD'].includes(request.method) && ['/go/drive', '/download/android'].includes(path)) {
      return new Response(null, { status: 302, headers: { ...headers, location: APK } });
    }
    const allowed = (request.method === 'GET' && getRoutes.some(r => r.test(path))) ||
      (request.method === 'POST' && postRoutes.some(r => r.test(path)));
    if (!allowed) {
      if (/^\/(?:v1|c)(?:\/|$)/.test(path)) return json(404, 'This route is unavailable.');
      return env.ASSETS.fetch(request);
    }
    const upstreamHeaders = new Headers({ accept: path.startsWith('/c/') ? 'text/html' : 'application/json' });
    const auth = request.headers.get('authorization');
    if (auth) upstreamHeaders.set('authorization', auth);
    let body;
    if (request.method === 'POST') {
      if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json(415, 'JSON is required.');
      try { body = await boundedBody(request); } catch { return json(413, 'Request too large.'); }
      upstreamHeaders.set('content-type', 'application/json');
    }
    try {
      const response = await fetch(API + path + url.search, {
        method: request.method, headers: upstreamHeaders, body, redirect: 'manual', signal: AbortSignal.timeout(12000),
        cf: { cacheTtl: 0, cacheEverything: false },
      });
      if (response.status >= 300 && response.status < 400) return json(502, 'The shared service is unavailable.');
      const resultHeaders = new Headers(headers);
      const isPage = path.startsWith('/c/');
      resultHeaders.set('content-type', isPage ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8');
      if (isPage) {
        resultHeaders.set('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
        resultHeaders.set('x-frame-options', 'DENY');
      }
      return new Response(response.body, { status: response.status, headers: resultHeaders });
    } catch {
      if (path.startsWith('/c/')) return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>Walk</title><h1>Challenge temporarily unavailable</h1><p>Please try again when the shared service is back.</p><a href="/">Walk home</a></html>', { status: 503, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } });
      return json(503, 'Walk could not reach the shared service. Please try again.');
    }
  },
};
