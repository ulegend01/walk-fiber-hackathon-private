import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import worker from './_worker.js';

const root = resolve(import.meta.dirname, 'dist');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const env = { ASSETS: { async fetch(request) {
  const path = new URL(request.url).pathname;
  const file = resolve(root, path === '/' ? 'index.html' : path.slice(1) + (extname(path) ? '' : '.html'));
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile() || !types[extname(file)]) return new Response('Not found', { status: 404 });
  return new Response(readFileSync(file), { headers: { 'content-type': types[extname(file)], 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" } });
} } };
createServer(async (req, res) => {
  try {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const request = new Request('http://127.0.0.1:8898' + req.url, { method: req.method, headers: req.headers, ...(!['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) });
    const response = await worker.fetch(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch { res.writeHead(500); res.end('Preview error'); }
}).listen(8898, '127.0.0.1', () => console.log('Preview listening on http://127.0.0.1:8898'));
