import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { AdminViews } from './admin-views.mjs';
import { metrics, recordEvents } from './analytics.mjs';

const PUBLIC = resolve(import.meta.dirname, '..', 'public');
/** Identifies the admin script a page was loaded with. The API repeats it on every response so an open tab running an older script can tell the server has moved on, instead of failing on a changed response shape. */
const adminBuild = () => { try { return createHash('sha256').update(readFileSync(resolve(PUBLIC, 'admin.js'))).digest('hex').slice(0, 12); } catch { return 'unknown'; } };
const PAGES = { '/faucet': ['faucet.html', 'text/html; charset=utf-8'], '/admin': ['admin.html', 'text/html; charset=utf-8'], '/faucet.js': ['faucet.js', 'text/javascript; charset=utf-8'], '/admin.js': ['admin.js', 'text/javascript; charset=utf-8'] };
const CSP = "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const json = (response, status, value) => { response.statusCode = status; response.setHeader('content-type', 'application/json; charset=utf-8'); response.setHeader('cache-control', 'no-store'); response.end(JSON.stringify(value)); return true; };

export function clientKey(request) { return String(request.headers['x-forwarded-for'] ?? request.socket?.remoteAddress ?? 'unknown').split(',')[0].trim(); }
const hashed = (secret, value) => createHash('sha256').update(`${secret}|${value}`).digest('hex').slice(0, 24);
const bearer = request => { const v = String(request.headers.authorization ?? ''); return v.startsWith('Bearer ') ? v.slice(7) : ''; };

/** Returns true when the request was handled. `readBody` parses JSON only for write methods. Errors propagate to the server's common handler. */
export async function handlePlatform({ request, response, url, readBody, service, admin, faucet, secret, adminLoopbackOnly = false }) {
  const method = request.method, path = url.pathname;
  const isLocal = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket?.remoteAddress) && !request.headers['x-forwarded-for'] && !request.headers['x-forwarded-proto'];
  const page = PAGES[path];
  if (page && adminLoopbackOnly && !isLocal && path.startsWith('/admin')) return json(response, 404, { error: 'Not found.' });
  if (page && ['GET', 'HEAD'].includes(method)) {
    const file = resolve(PUBLIC, page[0]);
    if ((path.startsWith('/admin') && !admin) || (path.startsWith('/faucet') && !faucet) || !existsSync(file)) return json(response, 404, { error: 'Not found.' });
    response.statusCode = 200; response.setHeader('content-type', page[1]); response.setHeader('content-security-policy', CSP); response.setHeader('cache-control', 'no-store'); response.setHeader('x-content-type-options', 'nosniff'); response.setHeader('referrer-policy', 'no-referrer');
    if (path === '/admin' && method === 'GET') { const b = adminBuild(); response.end(readFileSync(file, 'utf8').replace('<script src="/admin.js"></script>', `<meta name="walk-admin-build" content="${b}"><script src="/admin.js?v=${b}"></script>`)); return true; }
    response.end(method === 'HEAD' ? undefined : readFileSync(file)); return true;
  }
  const db = service.db; const requester = hashed(secret, clientKey(request));

  // ---- product events (anonymous or signed in; never fails the app)
  if (method === 'POST' && path === '/v1/events') {
    const body = await readBody(); let userId = null;
    try { userId = service.authenticate(bearer(request)).id; } catch { /* anonymous install */ }
    return json(response, 202, recordEvents(db, { userId, installId: body.installId, appVersion: body.appVersion, build: body.build, events: body.events, now: service.now ? service.now() : new Date() }));
  }

  // ---- faucet (public page API: it can only ever pay invoices Walk itself created for an approved account)
  if (path.startsWith('/faucet/api/')) {
    if (!faucet) return json(response, 404, { error: 'The faucet is not available.' });
    if (method === 'GET' && path === '/faucet/api/info') {
      const s = await faucet.snapshot();
      return json(response, 200, { open: s.enabled && !s.paused, paused: s.paused, network: 'CKB testnet (Fiber)', asset: 'CKB (testnet, no real-world value)', remainingBudgetShannons: s.remainingBudgetShannons, perRequestMaxShannons: s.perRequestMaxShannons, requiresWalk: Boolean(faucet.service.admin?.access.settings().faucetRequireTicket) });
    }
    if (method === 'POST' && path === '/faucet/api/decode') { const b = await readBody(); return json(response, 200, faucet.publicDecode(await faucet.decode(b.invoice, { requesterHash: requester, requestedAmount: b.amountShannons ?? null, ticket: b.ticket ?? null }))); }
    if (method === 'POST' && path === '/faucet/api/request') { const b = await readBody(); return json(response, 200, await faucet.request(b.invoice, { requesterHash: requester, requestedAmount: b.amountShannons ?? null, ticket: b.ticket ?? null })); }
    if (method === 'POST' && path === '/faucet/api/status') { const b = await readBody(); return json(response, 200, faucet.status(b.paymentHash)); }
    return json(response, 404, { error: 'Not found.' });
  }

  // ---- Walk Admin API
  if (path.startsWith('/admin/api/')) {
    if (!admin) return json(response, 404, { error: 'Not found.' });
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket?.remoteAddress) && !request.headers['x-forwarded-for'] && !request.headers['x-forwarded-proto'];
    if (adminLoopbackOnly && !local) return json(response, 404, { error: 'Not found.' });
    response.setHeader('x-walk-admin-build', adminBuild());
    if (method === 'POST' && path === '/admin/api/login') return json(response, 200, admin.login(await readBody(), requester));
    const actor = admin.authenticate(bearer(request));
    const q = Object.fromEntries(url.searchParams);
    let m;
    if (method === 'POST' && path === '/admin/api/logout') return json(response, 200, admin.logout(bearer(request)));
    if (method === 'GET' && path === '/admin/api/me') return json(response, 200, { user: admin.profile(actor.id) });
    if (method === 'GET' && path === '/admin/api/overview') return json(response, 200, { ...admin.overview(actor, q), metrics: metrics(db) });
    if (method === 'GET' && path === '/admin/api/users') return json(response, 200, admin.searchUsers(actor, q.q));
    if (method === 'GET' && (m = path.match(/^\/admin\/api\/users\/([^/]+)$/))) return json(response, 200, admin.userDetail(actor, m[1]));
    if (method === 'POST' && (m = path.match(/^\/admin\/api\/users\/([^/]+)\/roles\/([a-z_]+)$/))) return json(response, 200, admin.grantRole(actor, m[1], m[2], await readBody()));
    if (method === 'DELETE' && (m = path.match(/^\/admin\/api\/users\/([^/]+)\/roles\/([a-z_]+)$/))) return json(response, 200, admin.revokeRole(actor, m[1], m[2], await readBody().catch(() => ({}))));
    if (method === 'POST' && (m = path.match(/^\/admin\/api\/users\/([^/]+)\/allowance$/))) return json(response, 200, admin.setAllowance(actor, m[1], await readBody()));
    if (method === 'POST' && (m = path.match(/^\/admin\/api\/users\/([^/]+)\/cohort$/))) { const b = await readBody(); return json(response, 200, admin.setCohort(actor, m[1], b.cohort, b)); }
    if (method === 'POST' && (m = path.match(/^\/admin\/api\/users\/([^/]+)\/reset-authenticator$/))) return json(response, 200, admin.resetAuthenticator(actor, m[1], await readBody()));
    if (method === 'POST' && (m = path.match(/^\/admin\/api\/users\/([^/]+)\/faucet-allowance$/))) {
      admin.requireRole(actor, 'admin'); const b = await readBody(); const reason = admin.reasonOf(b);
      const before = faucet?.userSummary(m[1]); if (!faucet) return json(response, 404, { error: 'The faucet is not available.' });
      const after = faucet.setUserAllowance(actor.id, m[1], b.totalCapShannons, reason); admin.audit(actor, 'faucet_allowance_set', 'user', m[1], 'success', reason, before, after); return json(response, 200, after);
    }
    // ---- v2: product views
    const views = admin.views ?? (admin.views = new AdminViews(admin));
    if (method === 'GET' && path === '/admin/api/v2/adoption') return json(response, 200, views.adoption());
    if (method === 'GET' && path === '/admin/api/v2/payment-reconciliation') return json(response, 200, views.paymentReconciliation());
    if (method === 'GET' && path === '/admin/api/v2/overview') return json(response, 200, views.overview(q.range, q.cohort));
    if (method === 'GET' && path === '/admin/api/v2/users') return json(response, 200, views.users(q));
    if (method === 'GET' && (m = path.match(/^\/admin\/api\/v2\/users\/([^/]+)$/))) return json(response, 200, views.user(m[1]));
    if (method === 'POST' && (m = path.match(/^\/admin\/api\/v2\/users\/([^/]+)\/permissions\/([a-z]+)$/))) { const b = await readBody(); return json(response, 200, admin.setCapability(actor, m[1], m[2], Boolean(b.on), b)); }
    if (method === 'GET' && path === '/admin/api/v2/campaigns') return json(response, 200, views.campaigns(q));
    if (method === 'GET' && (m = path.match(/^\/admin\/api\/v2\/campaigns\/([^/]+)$/))) return json(response, 200, views.campaign(m[1]));
    if (method === 'GET' && path === '/admin/api/v2/money') return json(response, 200, await views.money());
    if (method === 'GET' && path === '/admin/api/v2/payments') return json(response, 200, views.payments(q));
    if (method === 'GET' && (m = path.match(/^\/admin\/api\/v2\/payments\/([^/]+)\/([^/]+)$/))) return json(response, 200, views.payment(decodeURIComponent(m[1]), m[2]));
    if (method === 'GET' && path === '/admin/api/v2/reviews') return json(response, 200, views.reviews(q));
    if (method === 'GET' && path === '/admin/api/v2/analytics') return json(response, 200, views.analytics(q.range, q.cohort));
    if (method === 'GET' && path === '/admin/api/v2/advanced') { admin.requireRole(actor, 'admin'); return json(response, 200, await views.advanced()); }
    if (method === 'GET' && path === '/admin/api/v2/settings') { admin.requireRole(actor, 'admin'); return json(response, 200, { settings: admin.access.settings(), admins: db.prepare("SELECT r.user_id id,u.handle,r.role FROM user_roles r JOIN users u ON u.id=r.user_id WHERE r.role IN ('admin','super_admin') AND r.revoked_at IS NULL").all(), session: { stepUpUntil: actor.stepUpUntil ?? null } }); }
    if (method === 'POST' && path === '/admin/api/v2/settings') { const b = await readBody(); return json(response, 200, admin.updatePolicy(actor, b.patch ?? {}, b)); }
    if (method === 'GET' && path === '/admin/api/finance') return json(response, 200, await admin.finance(actor));
    if (method === 'GET' && path === '/admin/api/communities') return json(response, 200, admin.communities(actor));
    if (method === 'GET' && path === '/admin/api/challenges') return json(response, 200, admin.challenges(actor));
    if (method === 'GET' && path === '/admin/api/feedback') return json(response, 200, admin.feedbackList(actor));
    if (method === 'POST' && (m = path.match(/^\/admin\/api\/feedback\/([^/]+)$/))) return json(response, 200, admin.triageFeedback(actor, m[1], await readBody()));
    if (method === 'GET' && path === '/admin/api/audit') return json(response, 200, admin.auditLog(actor, q));
    if (path.startsWith('/admin/api/faucet')) {
      if (!faucet) return json(response, 404, { error: 'The faucet is not available.' });
      admin.requireRole(actor, 'admin');
      if (method === 'GET' && path === '/admin/api/faucet') return json(response, 200, await faucet.snapshot());
      if (method === 'GET' && path === '/admin/api/faucet/requests') return json(response, 200, { requests: db.prepare('SELECT f.id,f.status,f.amount_shannons a,f.via,f.created_at,f.settled_at,f.attempts,u.handle FROM faucet_requests f JOIN users u ON u.id=f.user_id ORDER BY f.created_at DESC LIMIT 100').all().map(r => ({ id: r.id, status: r.status, amountShannons: String(r.a), via: r.via, createdAt: r.created_at, settledAt: r.settled_at, attempts: r.attempts, who: r.handle })) });
      if (method === 'POST' && path === '/admin/api/faucet/preview') return json(response, 200, await faucet.preview(await readBody()));
      if (method === 'POST' && path === '/admin/api/faucet/pause') { const b = await readBody(); const reason = admin.reasonOf(b); const before = faucet.config(); const after = faucet.pause(actor.id, b.paused !== false); admin.audit(actor, b.paused === false ? 'faucet_resumed' : 'faucet_paused', 'faucet', '1', 'success', reason, { paused: before.paused }, { paused: after.paused }); return json(response, 200, await faucet.snapshot()); }
      if (method === 'POST' && path === '/admin/api/faucet/config') {
        admin.requireRole(actor, 'super_admin'); const b = await readBody(); admin.confirmPassword(actor, b); const reason = admin.reasonOf(b); delete b.confirmPassword;
        const before = JSON.parse(JSON.stringify(faucet.config(), (k, v) => (typeof v === 'bigint' ? v.toString() : v))); faucet.setConfig(actor.id, b);
        admin.audit(actor, 'faucet_config_changed', 'faucet', '1', 'success', reason, before, JSON.parse(JSON.stringify(faucet.config(), (k, v) => (typeof v === 'bigint' ? v.toString() : v)))); return json(response, 200, await faucet.snapshot());
      }
      if (method === 'POST' && path === '/admin/api/faucet/reconcile') { const r = await faucet.reconcile(); admin.audit(actor, 'faucet_reconciled', 'faucet', '1', 'success', null, undefined, r); return json(response, 200, r); }
    }
    return json(response, 404, { error: 'Not found.' });
  }
  return false;
}
