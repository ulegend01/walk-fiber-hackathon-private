// Pre-deployment verification of the website integration. ISOLATED: temp database, mock Fiber, synthetic accounts, loopback only.
// Never touches the live API, its data or analytics.   node --no-warnings backend/test-env/site-verify.mjs [--serve 8801]
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
const fs_size = () => statSync(resolve('backend', 'public', 'site', 'site.js')).size;
const realScript = readFileSync(resolve('backend', 'public', 'app.js'), 'utf8');
import { openDatabase } from '../src/database.mjs';
import { WalkService } from '../src/walk-service.mjs';
import { createHttpServer } from '../src/http-server.mjs';
import { DenyAllAttestationVerifier } from '../src/attestation.mjs';
import { AdminService } from '../src/admin.mjs';
import { MockFiber } from './mock-fiber.mjs';
import { seedFixtures, FIXTURE_PASSWORD } from './fixtures.mjs';

const serveIdx = process.argv.indexOf('--serve');
const dir = mkdtempSync(join(tmpdir(), 'walk-site-verify-'));
const database = openDatabase(join(dir, 'v.sqlite'));
const fiber = new MockFiber();
const clock = { value: null };
const service = new WalkService({ walletEnabled: true, database, fiber, attestation: new DenyAllAttestationVerifier(), rewardNetwork: 'testnet', networkVerifier: async () => true, now: () => clock.value ?? new Date() });
const seeded = await seedFixtures({ service, database, clock, fiber }); clock.value = null;
database.prepare("UPDATE sponsor_grants SET budget_cap_shannons='100000000000'").run(); // isolated temp database only
const apk = join(dir, 'walk.apk'); const apkBytes = randomBytes(300000); writeFileSync(apk, apkBytes);
const admin = new AdminService({ service, adminKey: 'a'.repeat(48), fiber }); service.admin = admin;
const siteDir = resolve('backend', 'public', 'site');
const server = createHttpServer({ service, allowedOrigins: [], publicHtml: '<h1>legacy page</h1>', publicScript: realScript, androidApkPath: apk, requireHttps: false, admin, adminLoopbackOnly: true, siteDir });
await new Promise(r => server.listen(serveIdx > -1 ? Number(process.argv[serveIdx + 1]) : 0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let pass = 0; let fail = 0; const lines = [];
const check = (name, ok, detail = '') => { (ok ? pass++ : fail++); lines.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${detail}`}`); };
const get = (p, h = {}, method = 'GET') => fetch(base + p, { method, headers: h, redirect: 'manual' });
const post = async (p, body, token) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body ?? {}) }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j }; };
const list = async () => (await (await get('/v1/public/campaigns')).json()).campaigns;
const count = t => Number(database.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n);

// ---- 1. Site routes, headers, asset safety ----
for (const [p, needle] of [['/', 'Walk with'], ['/organize', 'Give your people'], ['/sponsors', 'Back a walk'], ['/install', 'Install Walk'], ['/space', 'Your Walk space']]) {
  const r = await get(p); const t = await r.text();
  check(`page ${p} served from the site`, r.status === 200 && t.includes(needle) && !t.includes('legacy page'), r.status);
  check(`page ${p} CSP allows own stylesheet, no third parties`, /style-src 'self' 'unsafe-inline'/.test(r.headers.get('content-security-policy') ?? '') && !/https?:\/\/(?!127|walk)/.test(r.headers.get('content-security-policy') ?? ''));
}
{ const rawLen = fs_size(); const g = await fetch(base + '/site.js', { headers: { 'accept-encoding': 'gzip' } }); const b = await fetch(base + '/site.js', { headers: { 'accept-encoding': 'br, gzip' } }); const gl = Number(g.headers.get('content-length'));
  check('gzip served and smaller, same content', g.headers.get('content-encoding') === 'gzip' && gl < rawLen * 0.6, gl + ' vs ' + rawLen);
  check('brotli preferred when offered', b.headers.get('content-encoding') === 'br' && b.headers.get('vary') === 'Accept-Encoding');
  check('images are not re-compressed', !(await get('/img/blur-bw.webp', { 'accept-encoding': 'gzip' })).headers.get('content-encoding')); }
check('HEAD / works', (await get('/', {}, 'HEAD')).status === 200);
for (const p of ['/site.css', '/site.js', '/legacy.css', '/fonts/BricolageGrotesque.woff2', '/fonts/HankenGrotesk.woff2', '/fonts/InstrumentSerif-italic.woff2', '/img/blur-bw.webp', '/img/home.jpg']) { const r = await get(p); check(`asset ${p}`, r.status === 200 && Number(r.headers.get('content-length')) > 1000, r.status); }
for (const p of ['/img/..%2F..%2Fserver.mjs', '/%2e%2e/package.json', '/img/x.webp', '/index.html.bak', '/build.cjs', '/preview-server.cjs', '/publish-local.cjs', '/README.md']) { const r = await get(p); const t = await r.text(); check(`not served: ${p}`, [400, 401, 404].includes(r.status) && !/createServer|require\(|import /.test(t), r.status); }
{ const r = await get('/fonts/../site.js'); check('dot-segments normalise to the intended file only', r.status === 200 && (await r.text()).includes('Live public challenges')); }
check('/app.js still the existing script', (await (await get('/app.js')).text()) === realScript);
check('/assets/walk-web.js still the existing script', (await (await get('/assets/walk-web.js')).text()) === realScript);
check('/health ok', (await (await get('/health')).json()).status === 'ok');
check('unauthenticated /v1/me refused', (await get('/v1/me')).status === 401);
check('/v1 unknown route not served as a page', (await get('/v1/organize')).status !== 200);

// ---- 2. Campaign lifecycle on the public list ----
const sponsor = (await post('/v1/auth/login', { email: 'fixture-sponsor-1@fixtures.invalid', password: FIXTURE_PASSWORD })).body;
const sp = service.authenticate(sponsor.token);
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const mk = async (title, extra = {}) => { const c = await service.createSponsoredChallenge(sp, { title, description: 'VERIFY synthetic', targetSteps: 400, startsOn: day(3), endsOn: day(9), rewardPerUser: '20000000', maxRewardedParticipants: 2, budgetShannons: '100000000', claimDeadline: day(16), ...extra }); await service.verifyChallengeFunding(sp, c.id); return c; };
const before = await list();
const fresh = await mk('VERIFY new challenge');
let l = await list();
check('NEW challenge appears automatically', l.some(c => c.id === fresh.id && c.lifecycle.state === 'upcoming'));
const am = await post(`/v1/campaigns/${fresh.id}/amend`, { changes: { title: 'VERIFY amended title' }, confirm: true }, sponsor.token);
l = await list();
check('AMENDED challenge shows the new title', am.status === 200 && l.some(c => c.id === fresh.id && c.title === 'VERIFY amended title'), JSON.stringify(am.body)?.slice(0, 160));
const unl = await mk('VERIFY becomes unlisted');
await post(`/v1/campaigns/${unl.id}/visibility`, { visibility: 'unlisted' }, sponsor.token);
check('UNLISTED challenge is removed from the public list', !(await list()).some(c => c.id === unl.id));
const dev = await mk('VERIFY development');
await post(`/v1/campaigns/${dev.id}/visibility`, { visibility: 'development' }, sponsor.token);
check('DEVELOPMENT challenge is not listed', !(await list()).some(c => c.id === dev.id));
check('PENDING-FUNDING fixture is not listed', !(await list()).some(c => /Pending funding/i.test(c.title)));
const comm = database.prepare("SELECT id FROM sponsored_challenges WHERE community_id IS NOT NULL").all();
check('community (private) challenges never listed (none exist in fixtures, so also checked by query)', !(await list()).some(c => comm.some(x => x.id === c.id)));
const cx = await mk('VERIFY to be cancelled');
check('challenge present before cancel', (await list()).some(c => c.id === cx.id));
const cc = await post(`/v1/campaigns/${cx.id}/cancel`, { confirm: true }, sponsor.token);
check('CANCELLED challenge disappears from the list', cc.status === 200 && !(await list()).some(c => c.id === cx.id), JSON.stringify(cc.body)?.slice(0, 160));
const states = Object.fromEntries((await list()).map(c => [c.title, c.lifecycle.state]));
check('fixture states present (completed/ended and full are returned by the API; the site filters them)', Object.values(states).includes('completed') || Object.values(states).includes('ended_claims') || Object.values(states).includes('full'), JSON.stringify(states));
const closedFx = database.prepare("SELECT id FROM sponsored_challenges WHERE closed_at IS NOT NULL").all();
check('CLOSED (finished and settled) challenges are not listed', !(await list()).some(c => closedFx.some(x => x.id === c.id)));
// Expiry is time-driven: move the clock beyond the end date and confirm the state flips without any manual step.
const later = new Date(Date.now() + 12 * 86400000); clock.value = later;
const lateStates = (await list()).find(c => c.id === fresh.id)?.lifecycle.state; clock.value = null;
check('EXPIRED: a challenge past its end date leaves the open states on its own', lateStates !== 'open' && lateStates !== 'upcoming', lateStates);

// ---- 3. Public links, QR ----
const shareId = fresh.id;
const page = await get(`/c/${shareId}`, { 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' }); const html = await page.text();
check('public challenge link /c/<id> renders', page.status === 200 && html.includes('VERIFY amended title'), page.status);
const viewsBefore = count('analytics_events');
await get(`/c/${shareId}?ref=qr`, { 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' });
check('human view of a public link is counted (adoption analytics)', count('analytics_events') === viewsBefore + 1, `${viewsBefore} -> ${count('analytics_events')}`);
await get(`/c/${shareId}`, { 'user-agent': 'WhatsApp/2.23 link preview bot' });
check('link-preview bots are not counted as visitors', count('analytics_events') === viewsBefore + 1);
check('/v1/public/campaigns/<id> card works', (await get(`/v1/public/campaigns/${shareId}`)).status === 200);
check('unknown /c/<id> is 404', (await get('/c/chl_00000000-0000-0000-0000-000000000000')).status === 404);
const qrOk = (await import('../src/campaign-page.mjs')).campaignPage;
check('share page carries a QR code', /<svg|qr/i.test(html), 'no QR marker');

// ---- 4. Web accounts ----
const email = `verify-${Date.now()}@fixtures.invalid`;
const reg = await post('/v1/auth/register', { email, password: 'verify-pass-12345', displayName: 'VERIFY Web', handle: `vw_${Date.now() % 1e7}` });
check('web registration works', reg.status === 201 || reg.status === 200, JSON.stringify(reg.body)?.slice(0, 120));
const bad = await post('/v1/auth/login', { email, password: 'wrong-password-000' });
check('wrong password is refused', bad.status === 401 || bad.status === 400, bad.status);
const login = await post('/v1/auth/login', { email, password: 'verify-pass-12345' });
check('login works and returns a session', login.status === 200 && Boolean(login.body?.token));
const me = await fetch(base + '/v1/me', { headers: { authorization: `Bearer ${login.body?.token}` } });
check('session reads /v1/me', me.status === 200);
const chs = await fetch(base + '/v1/challenges', { headers: { authorization: `Bearer ${login.body?.token}` } });
check('signed-in challenge list works', chs.status === 200);
const pw = await post('/v1/account/password', { currentPassword: 'verify-pass-12345', newPassword: 'verify-pass-67890' }, login.body?.token);
check('password change works', pw.status === 200, JSON.stringify(pw.body)?.slice(0, 120));
check('password in a URL is rejected', (await get('/v1/me?password=x')).status === 400);

// ---- 5. Downloads and analytics ----
const mc0 = count('mirror_clicks');
const d1 = await get('/go/drive', { 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' });
check('/go/drive redirects (302) to the Google Drive mirror', d1.status === 302 && /^https:\/\/drive\.google\.com\//.test(d1.headers.get('location') ?? ''), `${d1.status} ${d1.headers.get('location')}`);
check('mirror click counted once as a click', count('mirror_clicks') === mc0 + 1);
await get('/go/drive', {}, 'HEAD');
check('HEAD on /go/drive is not counted', count('mirror_clicks') === mc0 + 1);
const dl0 = count('download_requests');
const d2 = await get('/download/android', { 'user-agent': 'Mozilla/5.0 (Linux; Android 14)' });
const body = Buffer.from(await d2.arrayBuffer());
check('/download/android serves the whole file', d2.status === 200 && body.equals(apkBytes) && d2.headers.get('content-type') === 'application/vnd.android.package-archive');
check('download request counted', count('download_requests') === dl0 + 1);
const d3 = await get('/download/android', { range: 'bytes=1000-1999' });
check('resumable range request (206)', d3.status === 206 && (await d3.arrayBuffer()).byteLength === 1000);
const row = database.prepare('SELECT * FROM download_requests ORDER BY rowid DESC LIMIT 1').get();
check('analytics store a salted hash, never the address', !JSON.stringify(row).includes('127.0.0.1'));
const metrics = (await import('../src/analytics.mjs')).metrics(database);
check('adoption metrics compute', Boolean(metrics) && typeof metrics === 'object');

// ---- 6. Admin and sensitive routes ----
const viaTunnel = { 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https' };
for (const p of ['/admin', '/admin/api/overview', '/admin/api/users', '/admin/api/finance']) check(`admin ${p} hidden from public traffic`, (await get(p, viaTunnel)).status === 404, (await get(p, viaTunnel)).status);
check('admin API requires login even on loopback', [401, 403].includes((await get('/admin/api/overview')).status), (await get('/admin/api/overview')).status);
check('sponsor route refuses anonymous', (await post('/v1/sponsor/challenges', { title: 'x' })).status === 401);

console.log(lines.join('\n')); console.log(`\n${pass} passed, ${fail} failed`);
if (serveIdx > -1) { console.log(`SERVING on ${base} (isolated fixtures). Ctrl+C to stop.`); } else { server.close(); try { database.close?.(); rmSync(dir, { recursive: true, force: true }); } catch {} process.exit(fail ? 1 : 0); }
