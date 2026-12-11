// Walk Admin Overview against an ISOLATED instance running a consistent COPY of the live database.
//   backend/runtime/iso/start-livecopy.sh, then: node tools/admin-e2e/overview-journey.mjs
// Visits Overview for every date range and cohort and fails on any "Something went wrong", console error or 5xx.
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = resolve(import.meta.dirname, '..', '..');
const { totpAt, stepOf } = await import(pathToFileURL(resolve(root, 'backend/src/totp.mjs')).href);
const BASE = 'http://127.0.0.1:8790'; const EMAIL = 'isoadmin@walk.test'; const PASSWORD = 'iso-test-password-1';
const SHOTS = resolve(root, 'artifacts', 'shots'); mkdirSync(SHOTS, { recursive: true });
const secret = readFileSync(resolve(root, 'backend/runtime/iso/secret.txt'), 'utf8').trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 1366, height: 900 });
const problems = [];
page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
page.on('console', m => { if (m.type() === 'error' && !/status of 40[13]/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('response', async r => { if (r.url().includes('/admin/api/') && r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()} ${(await r.text().catch(() => '')).slice(0, 200)}`); });
await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle0' });
await page.type('#e', EMAIL); await page.type('#p', PASSWORD);
for (let i = 0; i < 2; i += 1) { await page.$eval('#c', e => { e.value = ''; }); await page.type('#c', totpAt(secret, stepOf(Date.now()))); await page.click('button[type=submit]'); await sleep(1500); if (await page.$('.shell')) break; if (i === 0) await sleep(31000); }
if (!(await page.$('.shell'))) { console.log('FAIL could not sign in'); process.exit(2); }
let failed = 0; let n = 0;
for (const range of ['today', '7d', '30d', 'all']) for (const cohort of ['', 'independent', 'developer', 'synthetic', 'ordinary_user', 'external_tester', 'unclassified']) {
  const before = problems.length; n += 1;
  await page.evaluate(h => { location.hash = h; }, `#/overview?range=${range}&cohort=${cohort}`); await sleep(200);
  await page.waitForSelector('body[data-ready="1"]', { timeout: 20000 }).catch(() => {}); await sleep(300);
  const text = await page.evaluate(() => document.body.innerText);
  const bad = /Something went wrong/.test(text) || problems.length > before;
  if (bad) { failed += 1; const msg = (text.match(/Something went wrong[\s\S]{0,160}/) ?? [''])[0].replace(/\s+/g, ' '); console.log(`FAIL ${range} ${cohort || '-'}: ${msg} ${problems.slice(before).join(' | ')}`); }
  else if (!/Registered accounts/.test(text)) { failed += 1; console.log(`FAIL ${range} ${cohort || '-'}: Overview did not render its metrics`); }
  else console.log(`ok   ${range} ${cohort || '-'}`);
  if (range === '7d' && cohort === '') await page.screenshot({ path: resolve(SHOTS, 'overview-livecopy.png') });
}

// Root cause of the live "Cannot read properties of undefined (reading 'slice')": an admin tab opened BEFORE an update kept running its old script against the new API.
// A page now carries a build id, every API response repeats the server's id, and a mismatch shows "Please reload" instead of misreading the response.
n += 1;
{
  const cur = await page.evaluate(() => document.querySelector('meta[name=walk-admin-build]')?.content ?? '');
  const header = await page.evaluate(async () => (await fetch('/admin/api/v2/overview?range=7d', { headers: { authorization: 'Bearer ' + sessionStorage.getItem('walk-admin') } })).headers.get('x-walk-admin-build'));
  let ok = Boolean(cur) && cur === header; if (!ok) console.log('FAIL page build and API build differ on a fresh page', cur, header);
  await page.setRequestInterception(true);
  const handler = async r => { if (r.url().includes('/admin/api/v2/overview')) { const res = await fetch(r.url(), { headers: { authorization: r.headers().authorization } }); r.respond({ status: 200, contentType: 'application/json', headers: { 'x-walk-admin-build': 'newer-build' }, body: await res.text() }); } else r.continue(); };
  page.on('request', handler);
  await page.evaluate(() => { location.hash = '#/overview?range=30d&cohort='; }); await sleep(1200);
  const t = await page.evaluate(() => document.body.innerText);
  if (!(/Please reload/.test(t) && /Reload now/.test(t) && !/reading 'slice'/.test(t))) { ok = false; console.log('FAIL a newer server build must ask for a reload, got:', t.replace(/\s+/g, ' ').slice(0, 200)); }
  page.off('request', handler); await page.setRequestInterception(false);
  if (ok) console.log('ok   stale tab: build mismatch asks for a reload'); else failed += 1;
}
await browser.close(); console.log(`\n${n - failed}/${n} overview checks passed`); process.exit(failed ? 1 : 0);
