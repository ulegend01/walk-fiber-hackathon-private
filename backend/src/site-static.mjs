// Serves the approved marketing website (a folder of pre-built static files). Read per request, so a file swap needs no restart.
// Rollback: start the API with WALK_SITE=off (or remove backend/public/site) and the previous single-page site is served again.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const PAGES = new Set(['', 'organize', 'sponsors', 'install', 'space']);
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
// Unlike the legacy page, the new pages use a stylesheet file from this origin. Scripts stay same-origin only, no third-party anything.
const PAGE_CSP = "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

export function createSiteHandler(dir) {
  const root = dir ? resolve(dir) : '';
  const enabled = Boolean(root) && process.env.WALK_SITE !== 'off' && existsSync(resolve(root, 'index.html'));
  const handle = (request, response, pathname) => {
    if (!enabled || !['GET', 'HEAD'].includes(request.method)) return false;
    let file = null; let cache = 'no-cache'; let csp = null;
    const page = pathname.replace(/^\/|\/$/g, '');
    if (PAGES.has(page) && !pathname.endsWith('.html')) { file = resolve(root, page === '' ? 'index.html' : `${page}.html`); csp = PAGE_CSP; }
    else {
      const m = /^\/(?:(img|fonts)\/)?([A-Za-z0-9._-]{1,80})$/.exec(pathname);
      if (!m) return false;
      const ext = (/\.[a-z0-9]+$/.exec(m[2]) ?? [''])[0];
      if (!TYPES[ext]) return false;
      if (m[1] === 'img' && !['.webp', '.jpg'].includes(ext)) return false; // the existing /img/*.png campaign images are served elsewhere
      if (m[1] === 'fonts' && ext !== '.woff2') return false;
      if (!m[1] && !['.css', '.js'].includes(ext)) return false;
      if (!m[1] && ['/app.js', '/assets/walk-web.js'].includes(pathname)) return false;
      file = resolve(root, m[1] ?? '', m[2]); cache = m[1] ? 'public, max-age=86400' : 'public, max-age=300';
    }
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return false;
    const bytes = readFileSync(file);
    const ext = (/\.[a-z0-9]+$/.exec(file) ?? ['.html'])[0];
    response.statusCode = 200;
    response.setHeader('content-type', TYPES[ext] ?? 'text/html; charset=utf-8');
    response.setHeader('content-length', bytes.length);
    response.setHeader('cache-control', cache);
    response.setHeader('x-content-type-options', 'nosniff');
    if (csp) response.setHeader('content-security-policy', csp);
    response.end(request.method === 'HEAD' ? undefined : bytes);
    return true;
  };
  handle.enabled = enabled;
  return handle;
}
