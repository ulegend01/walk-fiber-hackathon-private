import { createServer, request as httpRequest } from 'node:http';

/** A second, loopback-only door to Walk Admin for private-network access (for example `tailscale serve`, which is tailnet-only, not Funnel).
 *  It forwards ONLY /admin pages and /admin/api calls to the main API as if they were local requests, and nothing else, so the
 *  public tunnel still never reaches the admin. Sign-in (password + authenticator code) is still required; this only decides who can reach the page. */
export function startPrivateAdminListener({ targetPort, port, host = '127.0.0.1' }) {
  const allowed = path => path === '/admin' || path === '/admin.js' || path.startsWith('/admin/api/') || path === '/health';
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (!allowed(path)) { res.statusCode = 404; res.setHeader('content-type', 'application/json'); res.end('{"error":"Not found."}'); return; }
    const headers = {}; for (const name of ['content-type', 'content-length', 'authorization', 'accept']) if (req.headers[name]) headers[name] = req.headers[name];
    // Forwarded-for style headers are dropped on purpose: the main API must see an ordinary local request.
    const upstream = httpRequest({ host: '127.0.0.1', port: targetPort, path: req.url, method: req.method, headers }, r => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
    upstream.on('error', () => { res.statusCode = 502; res.end('{"error":"Walk is not reachable."}'); });
    req.pipe(upstream);
  });
  server.listen(port, host);
  return server;
}
